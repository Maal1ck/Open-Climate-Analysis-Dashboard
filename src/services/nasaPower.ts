export interface Location {
  lat: number;
  lng: number;
}

export const CLIMATE_VARIABLES = [
  { id: 'T2M', label: 'Temperature at 2m', unit: '°C', color: '#ff4e00', defaultAgg: 'mean' },
  { id: 'T2M_MAX', label: 'Max Temperature at 2m', unit: '°C', color: '#ff0000', defaultAgg: 'max' },
  { id: 'T2M_MIN', label: 'Min Temperature at 2m', unit: '°C', color: '#00b4d8', defaultAgg: 'min' },
  { id: 'T2M_RANGE', label: 'Temperature Range', unit: '°C', color: '#ff9100', defaultAgg: 'mean' },
  { id: 'T2MDEW', label: 'Dew/Frost Point at 2m', unit: '°C', color: '#0077b6', defaultAgg: 'mean' },
  { id: 'T2MWET', label: 'Wet Bulb Temperature at 2m', unit: '°C', color: '#0096c7', defaultAgg: 'mean' },
  { id: 'TS', label: 'Earth Skin Temperature', unit: '°C', color: '#e85d04', defaultAgg: 'mean' },
  { id: 'PRECTOTCORR', label: 'Precipitation', unit: 'mm/day', color: '#03045e', defaultAgg: 'sum' },
  { id: 'RH2M', label: 'Relative Humidity at 2m', unit: '%', color: '#48cae4', defaultAgg: 'mean' },
  { id: 'PS', label: 'Surface Pressure', unit: 'kPa', color: '#6c757d', defaultAgg: 'mean' },
  { id: 'WS10M', label: 'Wind Speed at 10m', unit: 'm/s', color: '#9d4edd', defaultAgg: 'mean' },
  { id: 'WD10M', label: 'Wind Direction at 10m', unit: 'Degrees', color: '#c77dff', defaultAgg: 'mean' },
  { id: 'ALLSKY_SFC_SW_DWN', label: 'Solar Irradiance', unit: 'MJ/m^2/day', color: '#ffb703', defaultAgg: 'mean' },
];

export async function fetchClimateData(location: Location, variables: string[], startDate: string, endDate: string, bbox?: [number, number, number, number] | null) {
  if (!variables.length) return { time: [], variables: {} };

  const varsToFetch = new Set(variables);
  varsToFetch.add('T2M');
  varsToFetch.add('PRECTOTCORR');

  const paramsStr = Array.from(varsToFetch).join(',');
  const startParam = startDate.replace(/-/g, '');
  const endParam = endDate.replace(/-/g, '');
  
  let url = '';
  if (bbox) {
    // bbox order in NASA POWER: ymin,xmin,ymax,xmax (Lat min, Lon min, Lat max, Lon max)
    const [xmin, ymin, xmax, ymax] = bbox;
    url = `https://power.larc.nasa.gov/api/temporal/daily/regional?parameters=${paramsStr}&community=RE&bbox=${ymin},${xmin},${ymax},${xmax}&start=${startParam}&end=${endParam}&format=JSON`;
  } else {
    url = `https://power.larc.nasa.gov/api/temporal/daily/point?parameters=${paramsStr}&community=RE&longitude=${location.lng}&latitude=${location.lat}&start=${startParam}&end=${endParam}&format=JSON`;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch NASA POWER data: ${res.statusText}`);
    }
    const json = await res.json();
    
    // Check if it's regional (FeatureCollection) or point
    let timeKeys: string[] = [];
    const aggregatedParameters: Record<string, Record<string, number | null>> = {};
    const varInfos = CLIMATE_VARIABLES.reduce((acc, v) => ({ ...acc, [v.id]: v }), {} as any);

    if (bbox && json.type === 'FeatureCollection' && json.features) {
       const features = json.features;
       if (features.length === 0) throw new Error('No data found for this region');
       
       const baseFeatureParams = features[0].properties.parameter;
       timeKeys = Object.keys(baseFeatureParams[Array.from(varsToFetch)[0]]).sort();

       Array.from(varsToFetch).forEach(v => {
           aggregatedParameters[v] = {};
           timeKeys.forEach(dateKey => {
               let validCells = 0;
               let sum = 0;
               
               features.forEach((feat: any) => {
                   const val = feat.properties.parameter[v][dateKey];
                   if (val !== -999 && val !== null && val !== undefined) {
                       sum += val;
                       validCells++;
                   }
               });
               
               if (validCells === 0) {
                   aggregatedParameters[v][dateKey] = null;
               } else {
                   const aggType = varInfos[v]?.defaultAgg || 'mean';
                   if (aggType === 'sum') {
                       aggregatedParameters[v][dateKey] = sum;
                   } else {
                       aggregatedParameters[v][dateKey] = sum / validCells;
                   }
               }
           });
       });
    } else {
      if (!json.properties || !json.properties.parameter) {
        throw new Error('Invalid data format from NASA POWER API');
      }
      const parameters = json.properties.parameter;
      timeKeys = Object.keys(parameters[Array.from(varsToFetch)[0]]).sort();
      
      Array.from(varsToFetch).forEach(v => {
        aggregatedParameters[v] = {};
        timeKeys.forEach(dateKey => {
            const val = parameters[v][dateKey];
            aggregatedParameters[v][dateKey] = val === -999 ? null : val;
        });
      });
    }

    const formattedTime = timeKeys.map(t => `${t.substring(0,4)}-${t.substring(4,6)}-${t.substring(6,8)}`);
    const resultVariables: Record<string, number[]> = {};
    
    Array.from(varsToFetch).forEach(v => {
      if (aggregatedParameters[v]) {
        resultVariables[v] = timeKeys.map(dateKey => aggregatedParameters[v][dateKey] as any);
      }
    });

    return {
      time: formattedTime,
      variables: resultVariables,
    };
  } catch (err) {
    console.error("Error fetching from NASA POWER:", err);
    throw err;
  }
}
