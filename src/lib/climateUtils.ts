export type AggregationUnit = 'daily' | 'monthly' | 'yearly';
export type AggregationType = 'mean' | 'median' | 'sum' | 'max' | 'min';

// Simple helper to calculate aggregation
export function aggregateData(
  dates: string[], 
  values: (number | null)[], 
  unit: AggregationUnit, 
  aggType: AggregationType
): { date: string, value: number | null }[] {
  
  if (unit === 'daily') {
    return dates.map((d, i) => ({ date: d, value: values[i] }));
  }

  const grouped: Record<string, number[]> = {};

  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    const val = values[i];
    if (val === null) continue;

    let groupKey = '';
    if (unit === 'monthly') groupKey = d.substring(0, 7); // YYYY-MM
    else if (unit === 'yearly') groupKey = d.substring(0, 4); // YYYY

    if (!grouped[groupKey]) grouped[groupKey] = [];
    grouped[groupKey].push(val);
  }

  const result = Object.keys(grouped).sort().map(key => {
    let arr = grouped[key];
    if (arr.length === 0) return { date: key, value: null };

    let value: number = 0;
    switch (aggType) {
      case 'sum':
        value = arr.reduce((a, b) => a + b, 0);
        break;
      case 'mean':
        value = arr.reduce((a, b) => a + b, 0) / arr.length;
        break;
      case 'max':
        value = Math.max(...arr);
        break;
      case 'min':
        value = Math.min(...arr);
        break;
      case 'median':
        arr.sort((a, b) => a - b);
        const mid = Math.floor(arr.length / 2);
        value = arr.length % 2 !== 0 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
        break;
    }
    return { date: key, value };
  });

  return result;
}

// Koppen-Geiger calculation (simplified for app purposes)
// Requires monthly averages of Temperature (C) and Precipitation (mm)
export function determineKoppen(temperatures: number[], precipitations: number[]): string {
  if (temperatures.length !== 12 || precipitations.length !== 12) {
    return "Insufficient data for 12 months";
  }

  // Calculate annual values
  const map = (temperatures as number[]).map((t, i) => ({ t, p: precipitations[i] }));
  const ann_t = map.reduce((sum, item) => sum + item.t, 0) / 12;
  const ann_p = map.reduce((sum, item) => sum + item.p, 0);

  const p_min = Math.min(...precipitations);
  // Find driest month of summer and driest month of winter. Assuming Northern Hemisphere for season boundaries for simplicity.
  // Real implementaton might check lat for hemisphere, but let's do a basic check.
  
  // Summer half-year: Apr-Sep (N), Oct-Mar (S). Winter half-year is opposite.
  // We'll just define summer as the 6 hottest months here, winter as 6 coldest for a generic approach
  const sortedByTemp = [...map].map((m, i) => ({...m, idx: i})).sort((a, b) => b.t - a.t);
  const summerMonths = sortedByTemp.slice(0, 6);
  const winterMonths = sortedByTemp.slice(6, 12);

  const p_wmin = Math.min(...winterMonths.map(m => m.p));
  const p_smin = Math.min(...summerMonths.map(m => m.p));
  const p_wmax = Math.max(...winterMonths.map(m => m.p));
  const p_smax = Math.max(...summerMonths.map(m => m.p));
  
  const th = (summerMonths.reduce((sum, m) => sum + m.p, 0) / ann_p) > 0.7 ? 2 * ann_t + 28 :
             (winterMonths.reduce((sum, m) => sum + m.p, 0) / ann_p) > 0.7 ? 2 * ann_t :
             2 * ann_t + 14;

  let k_type = '';

  const t_hot = Math.max(...temperatures);
  const t_cold = Math.min(...temperatures);

  // Group A
  if (t_cold >= 18) {
    if (p_min >= 60) k_type = 'Af'; // Tropical rainforest
    else if (p_min >= 100 - ann_p / 25) k_type = 'Am'; // Tropical monsoon
    else k_type = 'Aw'; // Tropical savanna
  }
  // Group B
  else if (ann_p < 10 * th) {
    let b_type = ann_p < 5 * th ? 'BW' : 'BS'; // Desert or Steppe
    b_type += ann_t >= 18 ? 'h' : 'k'; // Hot or Cold
    k_type = b_type;
  }
  // Group C
  else if (t_cold > -3 && t_cold < 18) {
    k_type = 'C';
    if (p_smin < p_wmin && p_wmax > p_smin * 3 && p_smin < 40) k_type += 's'; // Dry summer
    else if (p_wmin < p_smin && p_smax > p_wmin * 10) k_type += 'w'; // Dry winter
    else k_type += 'f'; // Without dry season
    
    if (t_hot >= 22) k_type += 'a'; // Hot summer
    else if (t_hot >= 10) {
      if (map.filter(m => m.t >= 10).length >= 4) k_type += 'b'; // Warm summer
      else k_type += 'c'; // Cold summer
    }
  }
  // Group D
  else if (t_cold <= -3) {
    k_type = 'D';
    if (p_smin < p_wmin && p_wmax > p_smin * 3 && p_smin < 40) k_type += 's';
    else if (p_wmin < p_smin && p_smax > p_wmin * 10) k_type += 'w';
    else k_type += 'f';

    if (t_hot >= 22) k_type += 'a';
    else {
      let over10 = map.filter(m => m.t >= 10).length;
      if (over10 >= 4) k_type += 'b';
      else if (t_cold < -38) k_type += 'd';
      else k_type += 'c';
    }
  }
  // Group E
  else {
    if (t_hot >= 0 && t_hot < 10) k_type = 'ET'; // Tundra
    else k_type = 'EF'; // Frost
  }

  return k_type;
}
