import Map from '@arcgis/core/Map.js';
import MapView from '@arcgis/core/views/MapView.js';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer.js';
import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import * as intersectionOperator from '@arcgis/core/geometry/operators/intersectionOperator.js';
import * as unionOperator from '@arcgis/core/geometry/operators/unionOperator.js';
import * as projectOperator from '@arcgis/core/geometry/operators/projectOperator.js';
import Query from '@arcgis/core/rest/support/Query.js';
import Graphic from '@arcgis/core/Graphic.js';
import Sketch from '@arcgis/core/widgets/Sketch.js';
import Search from '@arcgis/core/widgets/Search.js';
import SpatialReference from '@arcgis/core/geometry/SpatialReference.js';
import * as jsonUtils from '@arcgis/core/geometry/support/jsonUtils.js'; // map.js

// 1) Module-scoped layers and selection/state
let selectionGraphics, selectedRoadways, highlightLayer, viewRef, featureLayerRef;
let lastSelection = [];
let selectionCallback = null;
const ATTR_SRI = 'SRI';

export async function queryFeatureLayer(sriText) {
    if (!featureLayerRef) throw new Error('Feature layer not initialized');
    const q = new Query({
        where: `${ATTR_SRI} = '${String(sriText).replace(/'/g, "''")}' or ${ATTR_SRI} LIKE '${String(sriText).replace(/'/g, "''")}%' or ${ATTR_SRI} LIKE '%${String(sriText).replace(/'/g, "''")}%'`,
        returnGeometry: true,
        outFields: ['OBJECTID', ATTR_SRI, 'MP_START', 'MP_END'],
        orderByFields: ['ROUTE_SUBTYPE', ATTR_SRI, 'MP_START'],
        returnM: true,
        start: 0,
        num: 10,
    });
    return await featureLayerRef.queryFeatures(q);
}

export async function initMap(containerId = 'map-view', onSelection) {
    // allow wizard to receive updates
    selectionCallback = typeof onSelection === 'function' ? onSelection : null;
    selectionGraphics = new GraphicsLayer();
    selectedRoadways = new GraphicsLayer();
    highlightLayer = new GraphicsLayer({ listMode: 'hide' }); // optional: hide from legend

    const map = new Map({
        basemap: 'streets-navigation-vector',
        layers: [highlightLayer, selectionGraphics, selectedRoadways],
    });

    const view = new MapView({
        map,
        container: containerId,
        center: [-74.4057, 40.0583],
        zoom: 6,
    });
    const lineRenderer = {
        type: 'simple', // SimpleRenderer
        symbol: {
            type: 'simple-line', // Line symbol
            color: '#366dc7',
            width: '2px', // Default width
        },
        visualVariables: [
            {
                type: 'size',
                valueExpression: '$view.scale',
                stops: [
                    {
                        size: 2,
                        value: 72223.819286,
                    },
                    {
                        size: 1,
                        value: 108335.728929,
                    },

                    {
                        size: 0.5,
                        value: 144447.638572,
                    },
                    {
                        size: 0.125,
                        value: 1580608.1166626432,
                    },
                ],
            },
        ],
    };
    const featureLayer = new FeatureLayer({
        url: 'https://services.arcgis.com/HggmsDF7UJsNN1FK/arcgis/rest/services/New_Jersey_DOT_Roadway_Network/FeatureServer/0',
        hasM: true,
        returnM: true,
        renderer: lineRenderer,
    });

    const search = new Search({ view });
    const sketch = new Sketch({
        view,
        layer: selectionGraphics,
        creationMode: 'update',
        visibleElements: {
            createTools: { polyline: false, point: false },
            selectionTools: { 'lasso-selection': false, 'rectangle-selection': false },
            settingsMenu: false,
            selectionCountLabel: false,
            deleteButton: false,
            duplicateButton: false,
            undoRedoMenu: false,
        },
    });
    featureLayerRef = featureLayer;
    viewRef = view;

    async function getSRIMPSelection(graphics) {
        const rows = []; // flattened rows for table
        selectedRoadways.removeAll();

        for (const selectionGraphic of graphics) {
            const query = new Query({
                geometry: selectionGraphic.geometry,
                spatialRelationship: 'intersects',
                returnGeometry: true,
                outFields: ['*'],
                returnM: true,
            });

            const queryResult = await featureLayer.queryFeatures(query);

            for (const feature of queryResult.features) {
                const parts = intersectionOperator.executeMany([feature.geometry], selectionGraphic.geometry);
                for (const geom of parts) {
                    selectedRoadways.add(new Graphic({ geometry: geom, attributes: feature.attributes }));

                    // For each path, emit SRI + MP min/max
                    for (const path of geom.paths ?? []) {
                        if (!path?.length) continue;
                        rows.push({
                            OBJECTID: feature.attributes.OBJECTID,
                            sri: feature.attributes.SRI,
                            mpStart: Math.round(1000 * path[0][2]) / 1000,
                            mpEnd: Math.round(1000 * path[path.length - 1][2]) / 1000,
                        });
                    }
                }
            }
        }
        return rows;
    }

    map.add(featureLayer, 0);
    view.ui.add(search, 'top-right');
    view.ui.add(sketch, 'top-right');

    sketch.on('create', (event) => {
        console.log(view.scale);
        if (event.state === 'start') {
            selectionGraphics.removeAll();
            selectedRoadways.removeAll();
            lastSelection = [];
            if (selectionCallback) selectionCallback(lastSelection);
        }
    });

    sketch.on('update', async (event) => {
        let lastSelection = [];

        if (event.state === 'complete') {
            if (selectionCallback) selectionCallback(lastSelection);
        } else {
            lastSelection = await getSRIMPSelection(event.graphics);

            if (selectionCallback) selectionCallback(lastSelection);
        }
    });

    return view;
}

export function disableMap(disabled) {
    const mapView = document.getElementById('map-view');

    console.log(viewRef);
    if (disabled) {
        mapView.classList.add('disabled');
    } else {
        mapView.classList.remove('disabled');
    }
}

export function removeSelectionGraphic(objectId) {
    const g = selectedRoadways.graphics.items.find((gg) => gg.attributes?.OBJECTID === objectId);
    if (!g) return;

    selectedRoadways.remove(g);
}

export function highlightByObjectId(objectId) {
    highlightLayer.removeAll();

    const g = selectedRoadways.graphics.items.find((gg) => gg.attributes?.OBJECTID === objectId);
    if (!g) return;

    highlightLayer.add(
        new Graphic({
            geometry: g.geometry,
            attributes: { OBJECTID: objectId },
            symbol: {
                type: 'simple-line',
                color: [255, 255, 0, 1], // bright yellow
                width: 6,
                cap: 'round',
                join: 'round',
            },
        })
    );
}

export function clearHighlightLayer() {
    highlightLayer.removeAll();
}

export function zoomByObjectId(objectId) {
    const g = selectedRoadways.graphics.items.find((gg) => gg.attributes?.OBJECTID === objectId);
    if (!g) return;

    viewRef.goTo(g.geometry.extent.expand(1.5));
}

// Clear both layers and notify
export function clearGraphics() {
    selectionGraphics?.removeAll();
    selectedRoadways?.removeAll();
    if (selectionCallback) selectionCallback([]);
}

// Export GeoJSON of selectedRoadways
export async function toGeoJSON() {
    if (!projectOperator.isLoaded()) {
        await projectOperator.load();
    }
    const features =
        selectedRoadways?.graphics?.toArray?.().map((g) => {
            const outSpatialReference = new SpatialReference({
                wkid: 102100, //Sphere_Sinusoidal projection
            });

            // Project a geometry to a different spatial reference
            const geometry = projectOperator.execute(g.geometry, outSpatialReference);
            const esri = geometry?.toJSON();
            const geom = jsonUtils.fromJSON(esri);
            const properties = JSON.parse(JSON.stringify(g.attributes));

            if ('paths' in geom) {
                return { type: 'Feature', properties, geometry: { type: 'LineString', coordinates: geom.paths[0] } };
            }
            if ('rings' in geom) {
                return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: geom.rings } };
            }
            if ('x' in geom && 'y' in geom) {
                return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [geom.x, geom.y] } };
            }
            return { type: 'Feature', properties, geometry: null };
        }) ?? [];
    return { type: 'FeatureCollection', features };
}

export function clipPolylineByM(polyline, mStart, mEnd) {
    if (!polyline?.hasM) throw new Error('Input polyline must have M values.');
    if (mStart === mEnd) return null;

    // Normalize range
    const mMin = Math.min(mStart, mEnd);
    const mMax = Math.max(mStart, mEnd);

    const outPaths = [];

    // Helper: interpolate a point at targetM along segment A->B
    function interpPoint(A, B, targetM) {
        const mA = A[3],
            mB = B[3];
        const span = mB - mA;
        if (!isFinite(span) || span === 0) return null;
        const t = (targetM - mA) / span; // can be 0..1 inside segment
        const x = A[0] + t * (B[0] - A[0]);
        const y = A[1] + t * (B[1] - A[1]);
        // If Zs present (index 2), interpolate; otherwise skip
        if (A.length > 3) {
            // [x,y,z,m] when both have Z
            const hasZ = A.length > 3 && B.length > 3 && Number.isFinite(A[2]) && Number.isFinite(B[2]);
            const z = hasZ ? A[2] + t * (B[2] - A[2]) : undefined;
            return hasZ ? [x, y, z, targetM] : [x, y, targetM];
        }
        // Fallback when input used [x,y,m]
        return [x, y, targetM];
    }

    for (const path of polyline.paths) {
        if (!path || path.length < 2) continue;

        let collecting = false;
        let current = [];

        for (let i = 1; i < path.length; i++) {
            const A = path[i - 1];
            const B = path[i];

            const mA = A[2],
                mB = B[2];
            if (!Number.isFinite(mA) || !Number.isFinite(mB)) continue;

            const segMin = Math.min(mA, mB);
            const segMax = Math.max(mA, mB);

            // Does this segment overlap our [mMin, mMax] window?
            if (segMax < mMin || segMin > mMax) {
                // If we were collecting and we’ve just exited, finalize the current path
                if (collecting) {
                    outPaths.push(current);
                    current = [];
                    collecting = false;
                }
                continue;
            }

            // Determine the entry point on this segment (if entering here)
            let Pstart = null;
            if (!collecting) {
                const startM = Math.max(mMin, segMin);
                if (startM <= segMax) {
                    // If startM is inside this segment, interpolate; else if exactly at A, use A
                    if (startM > Math.min(mA, mB) && startM < Math.max(mA, mB)) {
                        Pstart = interpPoint(A, B, startM);
                    } else {
                        // pick the endpoint whose M equals startM
                        Pstart = mA === startM ? [...A] : mB === startM ? [...B] : null;
                    }
                }
                if (Pstart) {
                    collecting = true;
                    current.push(Pstart);
                }
            }

            if (collecting) {
                // Add interior vertex B if its M is within the window
                const mBIn = mB >= mMin && mB <= mMax;
                if (mBIn) current.push([...B]);

                // Determine if we exit the window inside this segment
                const endM = Math.min(mMax, segMax);
                const startMForThisSeg = Math.max(mMin, segMin);
                // If the window ends within this segment and we haven’t already added an exact endpoint
                if (endM < segMax && endM > startMForThisSeg) {
                    const Pend = interpPoint(A, B, endM);
                    if (Pend) {
                        // If we already added B (rare exact match), replace last; else push Pend
                        const last = current[current.length - 1];
                        if (!last || last[3] !== endM) current.push(Pend);
                    }
                    // Close the current collected piece
                    outPaths.push(current);
                    current = [];
                    collecting = false;
                }
            }
        }

        // If we ended while still collecting, flush what we have
        if (collecting && current.length > 0) {
            outPaths.push(current);
        }
    }

    // Clean: remove degenerate parts (need at least two vertices)
    const cleaned = outPaths.filter((p) => p.length >= 2);
    if (!cleaned.length) return null;

    return new Polyline({
        spatialReference: polyline.spatialReference,
        hasM: true,
        paths: cleaned,
    });
}

export async function applySriExtent(sriOID, mpStart, mpEnd, sriSelections, zoom = false) {
    if (!viewRef || !featureLayerRef) return;

    if (sriSelections && sriSelections.length > 0) {
        viewRef.goTo(selectedRoadways.graphics);
    } else if (sriOID) {
        const q = new Query({
            objectIds: [sriOID],
            // where: `${ATTR_SRI} = '${String(sri).replace(/'/g, "''")}'`,
            returnGeometry: true,
            outFields: ['OBJECTID', ATTR_SRI, 'MP_START', 'MP_END'],
            returnM: true,
        });

        const res = await featureLayerRef.queryFeatures(q);

        selectedRoadways.removeAll();

        if (sriOID && (mpStart || mpEnd)) {
            let clippedFeatures = [];
            res.features.forEach((feature) => {
                const clipped = clipPolylineByM(feature.geometry, mpStart, mpEnd);

                if (clipped) {
                    selectedRoadways.add(new Graphic({ geometry: clipped, attributes: { ...feature.attributes, mpStart, mpEnd } }));
                    clippedFeatures.push(clipped);
                } else {
                    selectedRoadways.add(feature);
                    clippedFeatures.push(feature.geometry);
                }
            });
            if (clippedFeatures.length) {
                const ext = unionOperator.executeMany(clippedFeatures);
                if (ext && zoom) await viewRef.goTo(ext, { animate: false });
            } else {
                return;
            }
        } else {
            if (res.features.length) {
                const ext = unionOperator.executeMany(res.features.filter((feature) => feature.geometry).map((f) => f.geometry));

                res.features.forEach((feature) => {
                    selectedRoadways.add(feature);
                });
                if (ext && zoom) await viewRef.goTo(ext, { animate: false });
            } else {
                return;
            }
        }
    } else {
        return;
    }
}
