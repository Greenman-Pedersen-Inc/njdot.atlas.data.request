import { initialForm, buildPayload } from './schema.js';
import esriRequest from '@arcgis/core/request.js';
import { initMap, clearGraphics, toGeoJSON, applySriExtent, highlightByObjectId, clearHighlightLayer, zoomByObjectId, removeSelectionGraphic, disableMap, queryFeatureLayer } from './map.js';
import { postRequest, getLookupValues } from './api.js';
import Toast from 'bootstrap/js/dist/toast.js';

function qs(sel) {
    return document.querySelector(sel);
}
function qa(sel) {
    return Array.from(document.querySelectorAll(sel));
}
function labelFor(key) {
    return { sld: 'Straight Line Diagram', iri: 'Pavement Data (IRI)', imagery_lidar: 'Digital Imagery & Lidar' }[key] || key;
}

export class Wizard {
    constructor(subscriber) {
        let newForm = JSON.parse(JSON.stringify(initialForm));

        const CRED = 'cred_location_storage';
        this.credentials = JSON.parse(window.localStorage.getItem(CRED));

        newForm.contact = subscriber;

        this.form = newForm;
        this.step = 1;
        this.maxStep = 5; // add confirmation step
    }
    async init() {
        // maybe get these from a query later, made up aliases for the time being
        const sldTables = [
            { name: 'ln_18Kip_Flow', alias: '18 Kip Flow (line)' },
            { name: 'ln_aadt_flow', alias: 'AADT Flow (line)' },
            { name: 'ln_aadt_segmentation', alias: 'AADT Segmentation (line)' },
            { name: 'ln_access_cell', alias: 'Access Cell (line)' },
            { name: 'ln_access_class', alias: 'Access Class (line)' },
            { name: 'ln_access_control', alias: 'Access Control (line)' },
            { name: 'ln_access_dts', alias: 'Access Data Source (line)' },
            { name: 'ln_access_level', alias: 'Access Level (line)' },
            { name: 'ln_access_speed', alias: 'Access Speed (line)' },
            { name: 'ln_access_type', alias: 'Access Type (line)' },
            { name: 'ln_bridge_sidewalk', alias: 'Bridge Sidewalk (line)' },
            { name: 'ln_coincident_rte', alias: 'Coincident Route (line)' },
            { name: 'ln_congressional_dist', alias: 'Congressional District (line)' },
            { name: 'ln_contract', alias: 'Contract (line)' },
            { name: 'ln_control_section', alias: 'Control Section (line)' },
            { name: 'ln_curb', alias: 'Curb (line)' },
            { name: 'ln_delineator', alias: 'Delineator (line)' },
            { name: 'ln_ditch', alias: 'Ditch (line)' },
            { name: 'ln_DOT_Hwy_Type', alias: 'DOT Highway Type (line)' },
            { name: 'ln_enlarged_view', alias: 'Enlarged View (line)' },
            { name: 'ln_excess_parcel', alias: 'Excess Parcel (line)' },
            { name: 'ln_f_system', alias: 'Functional System (line)' },
            { name: 'ln_fa_btdd_nhs_merge', alias: 'Federal-Aid BTDD NHS Merge (line)' },
            { name: 'ln_facility_type', alias: 'Facility Type (line)' },
            { name: 'ln_fed_aid', alias: 'Federal Aid (line)' },
            { name: 'ln_fence', alias: 'Fence (line)' },
            { name: 'ln_fiber_optic', alias: 'Fiber Optic (line)' },
            { name: 'ln_guiderail', alias: 'Guiderail (line)' },
            { name: 'ln_highway_type', alias: 'Highway Type (line)' },
            { name: 'ln_inventory_date', alias: 'Inventory Date (line)' },
            { name: 'ln_island_pave', alias: 'Island Pavement (line)' },
            { name: 'ln_jurisdiction', alias: 'Jurisdiction (line)' },
            { name: 'ln_jurisdiction_baseline', alias: 'Jurisdiction Baseline (line)' },
            { name: 'ln_jurisdiction_ramps', alias: 'Jurisdiction Ramps (line)' },
            { name: 'ln_landscape_bed', alias: 'Landscape Bed (line)' },
            { name: 'ln_lane_count', alias: 'Lane Count (line)' },
            { name: 'ln_large_truck_access', alias: 'Large Truck Access (line)' },
            { name: 'ln_leg_district', alias: 'Legislative District (line)' },
            { name: 'ln_median_type', alias: 'Median Type (line)' },
            { name: 'ln_median_width', alias: 'Median Width (line)' },
            { name: 'ln_mowable_area', alias: 'Mowable Area (line)' },
            { name: 'ln_mowable_area_total', alias: 'Total Mowable Area (line)' },
            { name: 'ln_munic', alias: 'Municipality (line)' },
            { name: 'ln_nhs_btdd', alias: 'NHS BTDD (line)' },
            { name: 'ln_noise_barrier', alias: 'Noise Barrier (line)' },
            { name: 'ln_noise_wall', alias: 'Noise Wall (line)' },
            { name: 'ln_org_unit', alias: 'Organizational Unit (line)' },
            { name: 'ln_passing_zone', alias: 'Passing Zone (line)' },
            { name: 'ln_pave', alias: 'Pavement (line)' },
            { name: 'ln_pave_width', alias: 'Pavement Width (line)' },
            { name: 'ln_pipe', alias: 'Pipe (line)' },
            { name: 'ln_rpm', alias: 'Raised Pavement Marker (line)' },
            { name: 'ln_rumble_strip', alias: 'Rumble Strip (line)' },
            { name: 'ln_sheet_layout', alias: 'Sheet Layout (line)' },
            { name: 'ln_sheet_layout_jmw20211027', alias: 'Sheet Layout (JMW 2021-10-27) (line)' },
            { name: 'ln_sheet_layoutMD20230915', alias: 'Sheet Layout (MD 2023-09-15) (line)' },
            { name: 'ln_shou_in_width', alias: 'Shoulder Inside Width (line)' },
            { name: 'ln_shou_width', alias: 'Shoulder Width (line)' },
            { name: 'ln_shoulder_type', alias: 'Shoulder Type (line)' },
            { name: 'ln_sidewalk', alias: 'Sidewalk (line)' },
            { name: 'ln_sld_secondary_mp', alias: 'SLD Secondary Milepoint (line)' },
            { name: 'ln_special_light', alias: 'Special Lighting (line)' },
            { name: 'ln_speed', alias: 'Speed (line)' },
            { name: 'ln_street_name', alias: 'Street Name (line)' },
            { name: 'ln_surface_type', alias: 'Surface Type (line)' },
            { name: 'ln_terrain', alias: 'Terrain (line)' },
            { name: 'ln_tunnel', alias: 'Tunnel (line)' },
            { name: 'ln_urban_code', alias: 'Urban Code (line)' },
            { name: 'ln_web_sheet_layout', alias: 'Web Sheet Layout (line)' },
            { name: 'pt_aadt_5year', alias: 'AADT 5-Year (point)' },
            { name: 'pt_attenuator', alias: 'Attenuator (point)' },
            { name: 'pt_bridge', alias: 'Bridge (point)' },
            { name: 'pt_bridge_deck', alias: 'Bridge Deck (point)' },
            { name: 'pt_bridge_fixed', alias: 'Bridge Fixed (point)' },
            { name: 'pt_bridge_moveable', alias: 'Bridge Movable (point)' },
            { name: 'pt_bridge_ped', alias: 'Pedestrian Bridge (point)' },
            { name: 'pt_call_box', alias: 'Call Box (point)' },
            { name: 'pt_camera', alias: 'Camera (point)' },
            { name: 'pt_cross_drain', alias: 'Cross Drain (point)' },
            { name: 'pt_curb_ramp', alias: 'Curb Ramp (point)' },
            { name: 'pt_curb_ramp_intersection', alias: 'Curb Ramp Intersection (point)' },
            { name: 'pt_dam', alias: 'Dam (point)' },
            { name: 'pt_dms', alias: 'Dynamic Message Sign (point)' },
            { name: 'pt_elec_warn_device', alias: 'Electrical Warning Device (point)' },
            { name: 'pt_environmental', alias: 'Environmental Feature (point)' },
            { name: 'pt_headwall', alias: 'Headwall (point)' },
            { name: 'pt_highway_lighting', alias: 'Highway Lighting (point)' },
            { name: 'pt_image_point', alias: 'Image Point (point)' },
            { name: 'pt_inlet', alias: 'Inlet (point)' },
            { name: 'pt_int_approach', alias: 'Intersection Approach (point)' },
            { name: 'pt_int_approach_2014', alias: 'Intersection Approach (2014) (point)' },
            { name: 'pt_int_approach_2018', alias: 'Intersection Approach (2018) (point)' },
            { name: 'pt_int_junction', alias: 'Intersection Junction (point)' },
            { name: 'pt_interchange', alias: 'Interchange (point)' },
            { name: 'pt_interchange_approach', alias: 'Interchange Approach (point)' },
            { name: 'pt_interchange_junction', alias: 'Interchange Junction (point)' },
            { name: 'pt_intersection', alias: 'Intersection (point)' },
            { name: 'pt_load_center', alias: 'Load Center (point)' },
            { name: 'pt_manhole', alias: 'Manhole (point)' },
            { name: 'pt_median_for_safe_refuge', alias: 'Median for Safe Refuge (point)' },
            { name: 'pt_milemarker', alias: 'Mile Marker (point)' },
            { name: 'pt_outfall', alias: 'Outfall (point)' },
            { name: 'pt_Police', alias: 'Police (point)' },
            { name: 'pt_rest_area', alias: 'Rest Area (point)' },
            { name: 'pt_route_flags', alias: 'Route Flags (point)' },
            { name: 'pt_sign', alias: 'Sign (point)' },
            { name: 'pt_sign_mount', alias: 'Sign Mount (point)' },
            { name: 'pt_signal', alias: 'Signal (point)' },
            { name: 'pt_tcd_head', alias: 'Traffic Control Device Head (point)' },
            { name: 'pt_tms', alias: 'Traffic Management System (point)' },
            { name: 'pt_toll', alias: 'Toll (point)' },
            { name: 'pt_weather_sensor', alias: 'Weather Sensor (point)' },
            { name: 'pt_weather_system', alias: 'Weather System (point)' },
            { name: 'pt_weather_tower', alias: 'Weather Tower (point)' },
            { name: 'pt_weigh_station', alias: 'Weigh Station (point)' },
            { name: 'pt_weight', alias: 'Weight Station Element (point)' },
            { name: 'pt_wim', alias: 'Weigh-in-Motion (point)' },
            { name: 'pt_yard', alias: 'Yard (point)' },
        ];
        const iriTables = [
            { name: '2020_pavement_data', alias: '2020 pavement data' },
            { name: '2021_pavement_data', alias: '2021 pavement data' },
            { name: '2022_pavement_data', alias: '2022 pavement data' },
            { name: '2023_pavement_data', alias: '2023 pavement data' },
            { name: '2024_pavement_data', alias: '2024 pavement data' },
        ];
        const lidarImageryTables = [
            { name: '2020_imagery', alias: '2020 imagery' },
            { name: '2020_lidar', alias: '2020 Lidar' },
            { name: '2021_imagery', alias: '2021 imagery' },
            { name: '2021_lidar', alias: '2021 Lidar' },
            { name: '2022_imagery', alias: '2022 imagery' },
            { name: '2022_lidar', alias: '2022 Lidar' },
            { name: '2023_imagery', alias: '2023 imagery' },
            { name: '2023_lidar', alias: '2023 Lidar' },
            { name: '2024_imagery', alias: '2024 imagery' },
            { name: '2024_lidar', alias: '2024 Lidar' },
        ];

        this.populateDataTableOptions(sldTables, 'ds_sld_opts');
        this.populateDataTableOptions(iriTables, 'ds_iri_opts');
        this.populateDataTableOptions(lidarImageryTables, 'ds_imagery_lidar_opts');

        this.populateDropdown(await getLookupValues(this.credentials, 'county'), 'loc_county', 'Select County', 'loc_county_clear');
        this.populateDropdown(await getLookupValues(this.credentials, 'municipality'), 'loc_muni', 'Select Municipality', 'loc_muni_clear');

        qs('#sri-selector-clear').addEventListener('click', (e) => {
            let button = qs('#sri-selector-clear');

            clearHighlightLayer();
            clearGraphics();

            qs('#loc_sri').value = '';
            qs('#loc_mpStart').value = '';
            qs('#loc_mpEnd').value = '';

            button.classList.replace('btn-outline-danger', 'btn-outline-secondary');
            button.disabled = true;

            disableMap(false);

            this.setDisabled(false);
        });

        this.bindNav();
        this.bindDatasets();
        this.bindReview();

        // NEW: hook selection callback
        await initMap('map-view', (rows) => this.updateSelection(rows));
        this.populateFields(this.form);
        this.bindMapButtons();
        this.updateNav();
    }
    updateSelection(rows = []) {
        clearHighlightLayer();
        this.sriSelections = rows; // [{sri, mpStart, mpEnd}, ...]
        // 1) Render table
        const host = qs('#loc_selectionTable');
        if (host) {
            host.innerHTML = rows.length
                ? `
                    <div class="table-responsive">
                    <table class="table table-sm align-middle mb-2">
                        <thead><tr><th></th><th>SRI</th><th class="text-center">Milepost Start</th><th class="text-center">Milepost End</th></tr></thead>
                        <tbody>
                            ${rows
                                .map(
                                    (r) => `<tr class="row-selection" data-id="${r.OBJECTID}">
                                        <td>
                                            <button class="rounded-circle bi bi-x-circle remove-selection" data-id="${r.OBJECTID}"></button>
                                        </td>
                                        <td>${r.sri}</td>
                                        <td class="text-center">${r.mpStart.toFixed(3)}</td>
                                        <td class="text-center">${r.mpEnd.toFixed(3)}</td>
                                    </tr>`
                                )
                                .join('')}
                        </tbody>
                    </table>
                    <div class="text-muted small">Selection captured from map. Manual fields are disabled.</div>
                    </div>`
                : `<div class="text-muted small">No selection yet. Draw on the map or enter fields manually.</div>`;
        }

        // 2) Disable/enable manual fields
        const ids = ['#loc_county', '#loc_muni', '#loc_sri', '#loc_mpStart', '#loc_mpEnd'];
        ids.forEach((sel) => {
            const el = qs(sel);
            if (el) {
                el.disabled = rows.length > 0;
                // el.value = '';
            }
        });

        document.querySelectorAll('.remove-selection').forEach((element) => {
            element.addEventListener('click', async (e) => {
                const target = e.currentTarget; // always the .row-selection element
                const id = parseInt(target.dataset.id);

                e.stopPropagation();
                removeSelectionGraphic(id);

                this.updateSelection(rows.filter((row) => row.OBJECTID !== id));
            });
        });
        document.querySelectorAll('.row-selection').forEach((element) => {
            element.addEventListener('mouseover', async (e) => {
                const target = e.currentTarget; // always the .row-selection element
                highlightByObjectId(parseInt(target.dataset.id));
            });

            element.addEventListener('click', async (e) => {
                const target = e.currentTarget; // always the .row-selection element
                zoomByObjectId(parseInt(target.dataset.id));
            });

            element.addEventListener('mouseout', async (e) => {
                clearHighlightLayer();
            });
        });
    }
    populateDataTableOptions(options, tableID) {
        let html = '';

        options.forEach((option) => {
            html += `<label class="form-check"><input class="form-check-input" type="checkbox" data-subkey="${option.name}" />${option.alias}</label>`;
        });

        document.getElementById(tableID).innerHTML = html;
    }
    populateDropdown(values, dropdownID, defaultValue, clearButtonID) {
        let html = `<option selected value="">${defaultValue}</option>`;

        values.forEach((option, index) => {
            html += `<option value="${option.code}">${option.name}</option>`;
        });

        document.getElementById(dropdownID).addEventListener('change', (e) => {
            let value = e.target.value;

            if (value === defaultValue) {
                disableMap(false);
                qs('#loc_sri').disabled = false;
                qs('#loc_mpStart').disabled = false;
                qs('#loc_mpEnd').disabled = false;
            } else {
                disableMap(true);
                qs('#loc_sri').disabled = true;
                qs('#loc_mpStart').disabled = true;
                qs('#loc_mpEnd').disabled = true;

                let url = `https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/NJ_Counties_3857/FeatureServer/0`;

                esriRequest(url, {
                    responseType: 'json',
                    query: {
                        COUNTY_CODE: value,
                        outFields: '*',
                        returnGeometry: true,
                    },
                }).then((response) => {
                    let geoJson = response.data;
                    console.log(geoJson);
                });
            }

            if (clearButtonID) {
                let clearButton = document.getElementById(clearButtonID);

                if (value === defaultValue) {
                    clearButton.disabled = true;
                    clearButton.classList.replace('btn-outline-danger', 'btn-outline-secondary');
                } else {
                    clearButton.disabled = false;
                    clearButton.classList.replace('btn-outline-secondary', 'btn-outline-danger');
                }
            }
        });

        if (clearButtonID) {
            document.getElementById(clearButtonID).addEventListener('click', (e) => {
                let button = e.target.type === 'button' ? e.target : e.target.closest('button');
                let dropdown = document.getElementById(dropdownID);

                dropdown.value = '';
                dropdown.dispatchEvent(new Event('change'));

                button.disabled = true;
                button.classList.replace('btn-outline-danger', 'btn-outline-secondary');

                disableMap(false);
                qs('#loc_sri').disabled = false;
                qs('#loc_mpStart').disabled = false;
                qs('#loc_mpEnd').disabled = false;
            });
        }

        document.getElementById(dropdownID).innerHTML = html;
    }
    populateFields(form) {
        if (!form) return;
        // Contact
        qs('#contact_firstName').value = form.contact.firstName || '';
        qs('#contact_lastName').value = form.contact.lastName || '';
        qs('#contact_email').value = form.contact.email || '';
        qs('#contact_organization').value = form.contact.data.organization || '';
        qs('#contact_organization_type').value = form.contact.data.organization_type || 'Other';
    }
    bindNav() {
        qs('#btnPrev').addEventListener('click', () => this.prev());
        qs('#btnNext').addEventListener('click', () => this.next());
        qs('#btnSubmit').addEventListener('click', () => this.submit());
    }
    setDisabled(disabled) {
        ['#loc_county', '#loc_muni'].forEach((sel) => {
            const el = qs(sel);

            if (el) {
                el.disabled = disabled;
            }
        });
    }
    bindMapButtons() {
        const zoomCheckbox = qs('#chkZoomSelection');
        const zoomIcon = qs('#chkZoomIcon');

        const suggestionBox = document.getElementById('sri-suggestions');

        qs('#btnClearGraphics').addEventListener('click', () => {
            qs('#loc_sri').value = '';
            qs('#loc_mpStart').value = '';
            qs('#loc_mpEnd').value = '';
            qs('#sri-selector-clear').classList.replace('btn-outline-danger', 'btn-outline-secondary');
            qs('#sri-selector-clear').disabled = true;

            clearGraphics();
        }); // selection callback will reset UI

        function debounce(fn, delay = 300) {
            let timeout;
            const debounced = function (...args) {
                clearTimeout(timeout);
                timeout = setTimeout(() => fn.apply(this, args), delay);
            };
            debounced.cancel = () => clearTimeout(timeout);
            return debounced;
        }

        // 2) One shared debounced handler for all .sri-control inputs
        const debouncedApplySri = debounce(async () => {
            const sri = qs('#loc_sri')?.value ?? '';
            const a = qs('#loc_mpStart')?.value ?? '';
            const b = qs('#loc_mpEnd')?.value ?? '';

            if (sri.length > 1) {
                queryFeatureLayer(sri).then((response) => {
                    suggestionBox.innerHTML = '';
                    response.features.map((feature) => {
                        let listElement = document.createElement('li');
                        listElement.className = 'list-group-item list-group-item-action suggestion';
                        listElement.innerHTML = `${feature.attributes['SRI']} -
                             [${Math.round(1000 * parseFloat(feature.attributes['MP_START'])) / 1000} - ${Math.round(1000 * parseFloat(feature.attributes['MP_END'])) / 1000}]`;

                        listElement.onclick = async () => {
                            let sri = feature.attributes['SRI'];
                            let mpStart = Math.round(1000 * parseFloat(feature.attributes['MP_START'])) / 1000;
                            let mpEnd = Math.round(1000 * parseFloat(feature.attributes['MP_END'])) / 1000;
                            qs('#loc_sri').value = sri;
                            qs('#loc_sri').dataset.objectid = feature.attributes['OBJECTID'];
                            qs('#loc_mpStart').value = mpStart;
                            qs('#loc_mpEnd').value = mpEnd;
                            qs('#loc_mpStart').min = mpStart;
                            qs('#loc_mpStart').max = mpEnd;
                            qs('#loc_mpEnd').min = mpStart;
                            qs('#loc_mpEnd').max = mpEnd;

                            suggestionBox.style.display = 'none';

                            await applySriExtent(feature.attributes['OBJECTID'], mpStart, mpEnd, this.sriSelections, zoomCheckbox.checked);
                        };
                        suggestionBox.appendChild(listElement);
                    });

                    suggestionBox.style.display = 'block';
                });
            }
        }, 1000);

        // 3) Wire up input listeners
        qa('.sri-control').forEach((element) => {
            element.addEventListener('input', (event) => {
                const hasValue = (event.target.value || '').length > 0;

                if (hasValue) {
                    disableMap(true);
                    this.setDisabled(true);
                    qs('#sri-selector-clear').disabled = false;
                    qs('#sri-selector-clear').classList.replace('btn-outline-secondary', 'btn-outline-danger');
                    // call the debounced function (this schedules the apply)
                    debouncedApplySri();
                } else {
                    // if cleared, enable things and cancel any pending run
                    debouncedApplySri.cancel();
                    qs('#sri-selector-clear').disabled = true;
                    qs('#sri-selector-clear').classList.replace('btn-outline-danger', 'btn-outline-secondary');

                    disableMap(false);
                    this.setDisabled(false);
                }
            });
        });
        qa('.mp-control').forEach((element) => {
            element.addEventListener('input', (event) => {
                const hasValue = (qs('#loc_sri').dataset.objectid || '').length > 0;

                let sriOID = qs('#loc_sri').dataset.objectid;
                let mpStart = qs('#loc_mpStart').value;
                let mpEnd = qs('#loc_mpEnd').value;

                if (hasValue) {
                    disableMap(true);
                    this.setDisabled(true);
                    qs('#sri-selector-clear').disabled = false;
                    qs('#sri-selector-clear').classList.replace('btn-outline-secondary', 'btn-outline-danger');

                    // call the debounced function (this schedules the apply)
                    applySriExtent(sriOID, mpStart, mpEnd, this.sriSelections, zoomCheckbox.checked);
                } else {
                    // if cleared, enable things and cancel any pending run
                    qs('#sri-selector-clear').disabled = true;
                    qs('#sri-selector-clear').classList.replace('btn-outline-danger', 'btn-outline-secondary');
                    disableMap(false);
                    this.setDisabled(false);
                }
            });
        });

        zoomCheckbox.addEventListener('change', async () => {
            const sri = qs('#loc_sri').value;
            const a = qs('#loc_mpStart').value;
            const b = qs('#loc_mpEnd').value;

            if (zoomCheckbox.checked) {
                zoomIcon.classList.replace('bi-square', 'bi-check-square-fill');
            } else {
                zoomIcon.classList.replace('bi-check-square-fill', 'bi-square');
            }

            await applySriExtent(sri, a, b, this.sriSelections, zoomCheckbox.checked);
        });
    }
    bindDatasets() {
        qa('.dataset').forEach((input) => {
            input.addEventListener('change', (e) => {
                const key = e.target.dataset.key;
                const checked = e.target.checked;
                this.form.datasets[key].enabled = checked;
                const opts = qs(`#ds_${key}_opts`);
                if (opts) opts.classList.toggle('d-none', !checked);
            });
        });

        // Delegate sub-options
        qa('[id$="_opts"]').forEach((container) => {
            container.addEventListener('change', (e) => {
                if (e.target.matches('input[type="checkbox"][data-subkey]')) {
                    const subkey = e.target.getAttribute('data-subkey');
                    const dsKey = container.id.replace('ds_', '').replace('_opts', '');
                    this.form.datasets[dsKey].options[subkey] = e.target.checked;
                }
            });
        });
    }
    bindReview() {
        // Nothing at init; summary is built on step enter
    }
    prev() {
        if (this.step > 1) {
            this.step--;
            this.showStep(this.step);
        }
    }
    next() {
        if (!this.persistStep(this.step)) return;
        if (this.step < this.maxStep) {
            this.step++;
            this.showStep(this.step);
        }
    }
    updateProgressBar(step) {
        qs('#progressBar').style.width = `${(100 * (step / 5)).toString()}%`;
        qa('.step-item').forEach((element) => {
            let elementStep = parseInt(element.dataset.step);

            if (elementStep === step) {
                element.classList.add('active');
            } else {
                element.classList.remove('active');
            }
        });
    }
    showStep(step) {
        // Panels
        qa('#stepPanels .step').forEach((sec) => sec.classList.toggle('d-none', sec.dataset.step !== String(step)));
        // Stepper visual
        qa('#wizardSteps .nav-link').forEach((btn) => btn.classList.toggle('active', btn.dataset.step === String(step)));
        // Buttons
        qs('#btnPrev').disabled = step === 1;
        qs('#btnNext').classList.toggle('d-none', step === this.maxStep);
        qs('#btnSubmit').classList.toggle('d-none', step !== this.maxStep);

        this.updateProgressBar(step);

        if (step === 5) this.renderReview();
    }
    async persistStep(step) {
        try {
            switch (step) {
                case 1:
                    this.form.contact.first_name = qs('#contact_firstName')?.value.trim() || '';
                    this.form.contact.last_name = qs('#contact_lastName')?.value.trim() || '';
                    this.form.contact.email = qs('#contact_email')?.value.trim() || '';
                    this.form.contact.organization = qs('#contact_organization')?.value.trim() || '';
                    this.form.contact.organization_type = qs('#contact_organization_type')?.value || '';
                    break;
                case 2:
                    this.form.project.name = qs('#project_name').value.trim();
                    this.form.project.pmName = qs('#project_pmName').value.trim();
                    this.form.project.pmEmail = qs('#project_pmEmail').value.trim();
                    this.form.project.owner = qs('#project_owner').value.trim();
                    if (!this.form.project.name) {
                        this.toast('Please provide a project name.');
                        return false;
                    }
                    break;
                case 3:
                    this.form.location.county.code = qs('#loc_county').value.trim();
                    this.form.location.county.name = qs('#loc_county').options[qs('#loc_county').selectedIndex].text.trim();
                    this.form.location.municipality.code = qs('#loc_muni').value.trim();
                    this.form.location.municipality.name = qs('#loc_muni').options[qs('#loc_muni').selectedIndex].text.trim();
                    this.form.location.sri = qs('#loc_sri').value.trim();
                    this.form.location.mpStart = qs('#loc_mpStart').value.trim();
                    this.form.location.mpEnd = qs('#loc_mpEnd').value.trim();
                    this.form.location.geometry = await toGeoJSON();

                    // NEW: persist SRI/MP selection for payload
                    this.form.location.sriSelections = Array.isArray(this.sriSelections) ? this.sriSelections : [];
                    this.form.location.source = Array.isArray(this.sriSelections) && this.sriSelections.length > 0 ? 'geometric' : 'manual';
                    if (this.form.location.source === 'geometric' && this.sriSelections.length === 0) {
                        throw new Error('Geometry selection source set but no segments found.');
                    }
                    break;
                case 4:
                    // options already tracked in listeners
                    break;
                case 5: // Review
                    this.form.comments = qs('#review_comments')?.value.trim() || '';
                    this.form.agree = !!qs('#agree_terms')?.checked;
                    if (!this.form.agree) {
                        this.toast('Please agree to the Terms of Use and Data Request Disclaimer.');
                        return false;
                    }
                    break;
                default:
                    break;
            }
            return true;
        } catch (err) {
            console.error(err);
            this.toast('An error occurred saving your inputs.');
            return false;
        }
    }
    renderReview() {
        this.form.comments = qs('#review_comments').value.trim();

        const payload = buildPayload(this.form);

        let locationHTML = '';
        if (payload.location.selections && payload.location.selections.length > 0) {
            locationHTML = `<div>${payload.location.selections.map((s) => `SRI ${s.sri} | MP ${s.mpStart} – ${s.mpEnd}`).join('<br/>')}</div>`;
        } else if (payload.location.sri) {
            locationHTML = `<div>SRI ${payload.location.sri} | MP ${payload.location.mileposts.start || '—'} – ${payload.location.mileposts.end || '—'}</div>`;
        } else if (payload.location.geometry.features && payload.location.geometry.features.length > 0) {
            locationHTML = `<div>Project area defined by custom geometry</div>`;
        } else if (payload.location.county.code) {
            locationHTML = `<div>Project area defined by ${
                payload.location.county.name ? `County: ${payload.location.county.name} (${payload.location.municipality.code})` : `County: ${payload.location.municipality.code}`
            }</div>`;
        } else if (payload.location.municipality.code) {
            locationHTML = `<div>Project area defined by ${
                payload.location.municipality.name
                    ? `Municipality: ${payload.location.municipality.name} (${payload.location.municipality.code})`
                    : `Municipality: ${payload.location.municipality.code}`
            }</div>`;
        } else {
            locationHTML = `<div><b>No project area defined</b></div>`;
        }

        const html = `
            <div class="row">
                <div class="col-md-6">
                <h6>Contact</h6>
                <div>${payload.contact.lastName}, ${payload.contact.firstName} – ${payload.contact.email}</div>
                <div>${payload.contact.data.organization} (${payload.contact.data.organization_type})</div>
                </div>
                <div class="col-md-6">
                <h6>Project</h6>
                <div>${payload.project.name}</div>
                <div>PM: ${payload.project.pmName || '—'} (${payload.project.pmEmail || '—'})</div>
                <div>Owner: ${payload.project.owner || '—'}</div>
                </div>
                <div class="col-12 mt-2">
                <h6>Project Location</h6>
                ${locationHTML}
                </div>
                <div class="col-12 mt-2">
                <h6>Datasets Requested</h6>
                <ul class="mb-0">
                    ${
                        Object.entries(payload.datasets)
                            .filter(([, v]) => v.enabled)
                            .map(([k, v]) => `<li><strong>${labelFor(k)}</strong>: ${v.options.join(', ') || 'All default layers'}</li>`)
                            .join('') || '<li>None selected</li>'
                    }
                </ul>
                </div>
            </div>`;
        qs('#reviewSummary').innerHTML = html;
    }
    async submit() {
        const agree = qs('#agree_terms').checked;
        this.form.agree = agree;

        if (!this.persistStep(5)) return;
        if (!this.form.agree) {
            this.toast('Please agree to the Terms of Use and Disclaimer.');
            return;
        }

        const payload = buildPayload(this.form);
        try {
            const resp = await postRequest(this.credentials, payload);
            this.toast('Your data request was successfully submitted.');
            // Soft reset (keep contact info)
            // this.step = 1;
            // this.showStep(1);
            setTimeout(() => {
                window.location = '../dashboard'; // redirect to dashboard
            }, 1000);
        } catch (err) {
            console.error(err);
            this.toast('Submission failed. Please try again or contact support.');
        }
    }
    updateNav() {
        this.showStep(this.step);
    }
    toast(msg) {
        const toastEl = document.getElementById('noticeToast');
        toastEl.querySelector('.toast-body').textContent = msg;
        // Bootstrap toast
        const toast = Toast.getOrCreateInstance(toastEl);
        toast.show();
    }
}
