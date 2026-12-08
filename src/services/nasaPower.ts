export interface Location {
  lat: number;
  lng: number;
}

export interface ClimateVariableInfo {
  id: string;
  label: string;
  labelFr: string;
  unit: string;
  color: string;
  defaultAgg: 'mean' | 'sum' | 'max' | 'min';
  category: 'thermal' | 'moisture' | 'atmosphere';
}

export const CLIMATE_VARIABLES: ClimateVariableInfo[] = [
  { id: 'T2M', label: 'Temperature at 2m', labelFr: 'Température moyenne (2m)', unit: '°C', color: '#dc2626', defaultAgg: 'mean', category: 'thermal' },
  { id: 'T2M_MAX', label: 'Max Temperature at 2m', labelFr: 'Température maximale (2m)', unit: '°C', color: '#ea580c', defaultAgg: 'max', category: 'thermal' },
  { id: 'T2M_MIN', label: 'Min Temperature at 2m', labelFr: 'Température minimale (2m)', unit: '°C', color: '#0284c7', defaultAgg: 'min', category: 'thermal' },
  { id: 'T2M_RANGE', label: 'Diurnal Temp Range', labelFr: 'Amplitude thermique diurne', unit: '°C', color: '#d97706', defaultAgg: 'mean', category: 'thermal' },
  { id: 'TS', label: 'Earth Skin Temperature', labelFr: 'Température de surface', unit: '°C', color: '#b91c1c', defaultAgg: 'mean', category: 'thermal' },
  { id: 'PRECTOTCORR', label: 'Precipitation', labelFr: 'Précipitations', unit: 'mm/j', color: '#2563eb', defaultAgg: 'sum', category: 'moisture' },
  { id: 'RH2M', label: 'Relative Humidity (2m)', labelFr: 'Humidité relative (2m)', unit: '%', color: '#0891b2', defaultAgg: 'mean', category: 'moisture' },
  { id: 'T2MDEW', label: 'Dew/Frost Point (2m)', labelFr: 'Point de rosée (2m)', unit: '°C', color: '#0369a1', defaultAgg: 'mean', category: 'moisture' },
  { id: 'T2MWET', label: 'Wet Bulb Temperature', labelFr: 'Temp. thermomètre mouillé', unit: '°C', color: '#0e7490', defaultAgg: 'mean', category: 'moisture' },
  { id: 'ALLSKY_SFC_SW_DWN', label: 'Solar Irradiance', labelFr: 'Rayonnement solaire', unit: 'MJ/m²/j', color: '#ca8a04', defaultAgg: 'mean', category: 'atmosphere' },
  { id: 'WS10M', label: 'Wind Speed (10m)', labelFr: 'Vitesse du vent (10m)', unit: 'm/s', color: '#7c3aed', defaultAgg: 'mean', category: 'atmosphere' },
  { id: 'WD10M', label: 'Wind Direction (10m)', labelFr: 'Direction du vent (10m)', unit: '°', color: '#9333ea', defaultAgg: 'mean', category: 'atmosphere' },
  { id: 'PS', label: 'Surface Pressure', labelFr: 'Pression de surface', unit: 'kPa', color: '#475569', defaultAgg: 'mean', category: 'atmosphere' },
];

export const SAMPLE_STATIONS: { name: string; lat: number; lng: number; region: string }[] = [
  { name: 'Dakar', lat: 14.7167, lng: -17.4677, region: 'Sénégal · BSh' },
  { name: 'Paris', lat: 48.8566, lng: 2.3522, region: 'France · Cfb' },
  { name: 'Marrakech', lat: 31.6295, lng: -7.9811, region: 'Maroc · BSh' },
  { name: 'Manaus', lat: -3.119, lng: -60.0217, region: 'Brésil · Am' },
  { name: 'Tokyo', lat: 35.6762, lng: 139.6503, region: 'Japon · Cfa' },
  { name: 'Reykjavik', lat: 64.1466, lng: -21.9426, region: 'Islande · Cfc' },
];

export const DATASET_PALETTE = [
  '#dc2626', // Crimson
  '#2563eb', // Cobalt
  '#059669', // Emerald
  '#d97706', // Amber
  '#7c3aed', // Violet
  '#0891b2', // Cyan
  '#be185d', // Rose
  '#4f46e5', // Indigo
];

export async function fetchClimateData(
  location: Location,
  variables: string[],
  startDate: string,
  endDate: string,
  bbox?: [number, number, number, number] | null
) {
  if (!variables.length) return { time: [], variables: {} };

  const varsToFetch = new Set(variables);
  varsToFetch.add('T2M');
  varsToFetch.add('PRECTOTCORR');

  const paramsStr = Array.from(varsToFetch).join(',');
  const startParam = startDate.replace(/-/g, '');
  const endParam = endDate.replace(/-/g, '');

  let url = '';
  const fallbackPointUrl = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${paramsStr}&community=RE&longitude=${location.lng.toFixed(4)}&latitude=${location.lat.toFixed(4)}&start=${startParam}&end=${endParam}&format=JSON`;
  let isRegionalData = false;

  if (bbox) {
    const [xmin, ymin, xmax, ymax] = bbox;
    // NASA POWER regional endpoint supports up to ~10x10 degrees, minimum ~0.5 deg
    const dx = Math.abs(xmax - xmin);
    const dy = Math.abs(ymax - ymin);
    if (dx > 10 || dy > 10 || dx < 0.05 || dy < 0.05) {
      url = fallbackPointUrl;
    } else {
      isRegionalData = true;
      url = `https://power.larc.nasa.gov/api/temporal/daily/regional?parameters=${paramsStr}&community=RE&bbox=${ymin.toFixed(4)},${xmin.toFixed(4)},${ymax.toFixed(4)},${xmax.toFixed(4)}&start=${startParam}&end=${endParam}&format=JSON`;
    }
  } else {
    url = fallbackPointUrl;
  }

  try {
    const proxyUrl = `/api/nasa-power?url=${encodeURIComponent(url)}`;
    let res = await fetch(proxyUrl);

    if (!res.ok && isRegionalData) {
      url = fallbackPointUrl;
      const pointProxyUrl = `/api/nasa-power?url=${encodeURIComponent(url)}`;
      res = await fetch(pointProxyUrl);
    }

    if (!res.ok) {
      let errorMsg = res.statusText;
      try {
        const errJson = await res.json();
        if (errJson.error) errorMsg = errJson.error;
      } catch {
        // ignore JSON parse errors
      }
      throw new Error(`NASA POWER: ${errorMsg}`);
    }

    const json = await res.json();

    let timeKeys: string[] = [];
    const aggregatedParameters: Record<string, Record<string, number | null>> = {};

    if (bbox && json.type === 'FeatureCollection' && json.features) {
      const features = json.features;
      if (features.length === 0) throw new Error('No data found for this region');

      const baseFeatureParams = features[0].properties.parameter;
      timeKeys = Object.keys(baseFeatureParams[Array.from(varsToFetch)[0]]).sort();

      Array.from(varsToFetch).forEach((v) => {
        aggregatedParameters[v] = {};
        timeKeys.forEach((dateKey) => {
          let validCells = 0;
          let sum = 0;

          features.forEach((feat: any) => {
            const val = feat.properties.parameter[v]?.[dateKey];
            if (val !== -999 && val !== null && val !== undefined) {
              sum += val;
              validCells++;
            }
          });

          aggregatedParameters[v][dateKey] = validCells === 0 ? null : Number((sum / validCells).toFixed(3));
        });
      });
    } else {
      if (!json.properties || !json.properties.parameter) {
        throw new Error('Invalid data format from NASA POWER API');
      }
      const parameters = json.properties.parameter;
      timeKeys = Object.keys(parameters[Array.from(varsToFetch)[0]]).sort();

      Array.from(varsToFetch).forEach((v) => {
        aggregatedParameters[v] = {};
        timeKeys.forEach((dateKey) => {
          const val = parameters[v]?.[dateKey];
          aggregatedParameters[v][dateKey] = val === -999 || val === undefined ? null : val;
        });
      });
    }

    const formattedTime = timeKeys.map((t) => `${t.substring(0, 4)}-${t.substring(4, 6)}-${t.substring(6, 8)}`);
    const resultVariables: Record<string, (number | null)[]> = {};

    Array.from(varsToFetch).forEach((v) => {
      if (aggregatedParameters[v]) {
        resultVariables[v] = timeKeys.map((dateKey) => aggregatedParameters[v][dateKey]);
      }
    });

    return {
      time: formattedTime,
      variables: resultVariables,
    };
  } catch (err) {
    console.error('Error fetching from NASA POWER:', err);
    throw err;
  }
}
