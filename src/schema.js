// Centralized shape for form data
export const initialForm = {
    contact: { subscriberId: '', firstName: '', lastName: '', email: '', organization: '', organization_type: '' },
    project: { name: '', pmName: '', pmEmail: '', owner: '' },
    location: {
        county: { name: '', code: '' },
        municipality: { name: '', code: '' },
        sri: '',
        mpStart: '',
        mpEnd: '',
        geometry: null, // GeoJSON FeatureCollection
    },
    datasets: {
        sld: {
            enabled: false,
            options: {
                functional_class: false,
                jurisdiction: false,
                pavement_width: false,
                lane_count: false,
            },
        },
        iri: {
            enabled: false,
            options: {
                data_2024: false,
            },
        },
        imagery_lidar: {
            enabled: false,
            options: {
                imagery_2024: false,
                imagery_2023: false,
                lidar_2024: false,
                lidar_2023: false,
            },
        },
    },
    comments: '',
    agree: false,
};

const toPlain = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

export function buildPayload(form) {
    const enabledDatasets = Object.fromEntries(
        Object.entries(form.datasets).flatMap(([key, ds]) => {
            if (!ds?.enabled) return []; // omit disabled datasets entirely
            const selected = Object.entries(ds.options || {})
                .filter(([, val]) => Boolean(val))
                .map(([name]) => name);
            return [[key, { enabled: true, options: selected }]];
        })
    );

    return {
        contact: toPlain(form.contact),
        project: toPlain(form.project),
        location: {
            county: form.location.county.code ? form.location.county : '',
            municipality: form.location.municipality.code ? form.location.municipality : '',
            sri: form.location.sri,
            mileposts: { start: form.location.mpStart, end: form.location.mpEnd },
            geometry: toPlain(form.location.geometry), // GeoJSON or null
            selections: toPlain(form.location.sriSelections), // [{ sri, mpStart, mpEnd }] or null
        },
        datasets: enabledDatasets,
        comments: form.comments ?? '',
    };
}
