import { linearRegression, linearRegressionLine, rSquared } from 'simple-statistics';

export type AggregationUnit = 'daily' | 'monthly' | 'yearly' | 'month-of-year';
export type AggregationType = 'mean' | 'median' | 'sum' | 'max' | 'min';

export interface KoppenInfo {
  code: string;
  group: 'A' | 'B' | 'C' | 'D' | 'E' | 'N/A';
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
}

export interface MonthlyNormalRow {
  monthIndex: number; // 0..11
  temp: number; // T2M mean °C
  prec: number; // PRECTOTCORR monthly sum mean mm
  twoT: number; // 2 * temp (Gaussen line)
  isDry: boolean; // prec < 2 * temp
  etp: number; // Thornthwaite PET mm
  waterBalance: number; // prec - etp mm
  variables: Record<string, number | null>; // all other variable monthly averages/sums
}

export interface YearlyPoint {
  year: number;
  temp: number | null;
  prec: number | null;
  tempAnomaly: number | null;
  precAnomaly: number | null;
}

export interface LinearTrendStats {
  slopePerYear: number;
  slopePerDecade: number;
  intercept: number;
  r2: number;
  rmse: number;
  nYears: number;
  predict: (year: number) => number;
}

export interface ClimateDiagnostics {
  hemisphere: 'N' | 'S';
  koppen: KoppenInfo;
  tAnn: number;
  tMin: number;
  tMax: number;
  tempRange: number;
  pAnn: number;
  pMin: number;
  pMax: number;
  pSummer: number;
  pWinter: number;
  pThreshold: number;
  deMartonneIndex: number;
  deMartonneLabelFr: string;
  deMartonneLabelEn: string;
  dryMonthsCount: number;
  dryMonthIndices: number[];
  annualEtp: number;
  annualWaterBalance: number;
  gdd10Annual: number;
  rainyDaysPerYear: number;
  hotDaysPerYear: number;
  frostDaysPerYear: number;
  hottestDay: { date: string; value: number } | null;
  coldestDay: { date: string; value: number } | null;
  wettestDay: { date: string; value: number } | null;
  monthlyNormals: MonthlyNormalRow[];
  yearlySeries: YearlyPoint[];
  tempTrend: LinearTrendStats | null;
  precTrend: LinearTrendStats | null;
  variableSummaries: Record<string, { mean: number | null; min: number | null; max: number | null; sum: number | null }>;
}

const KOPPEN_CATALOG: Record<string, { nameFr: string; nameEn: string; descFr: string; descEn: string }> = {
  Af: { nameFr: 'Équatorial humide', nameEn: 'Tropical rainforest', descFr: 'Chaud et humide toute l’année sans saison sèche marquée (Pmin ≥ 60 mm).', descEn: 'Hot and humid year-round with no distinct dry season (Pmin ≥ 60 mm).' },
  Am: { nameFr: 'Tropical de mousson', nameEn: 'Tropical monsoon', descFr: 'Températures élevées toute l’année avec une brève saison sèche compensée par de fortes moussons.', descEn: 'High temperatures year-round with a brief dry season offset by intense monsoon rains.' },
  Aw: { nameFr: 'Tropical de savane (hiver sec)', nameEn: 'Tropical savanna (dry winter)', descFr: 'Alternance nette entre saison humide estivale et saison sèche hivernale.', descEn: 'Distinct wet summer season alternating with a pronounced dry winter.' },
  As: { nameFr: 'Tropical de savane (été sec)', nameEn: 'Tropical savanna (dry summer)', descFr: 'Climat tropical caractérisé par une saison sèche centrée sur les mois d’été.', descEn: 'Tropical climate featuring a dry season centered on summer months.' },
  BWh: { nameFr: 'Désertique chaud', nameEn: 'Hot desert', descFr: 'Aridité extrême avec des précipitations très faibles et une forte évaporation annuelle.', descEn: 'Extreme aridity with minimal precipitation and high annual thermal energy.' },
  BWk: { nameFr: 'Désertique froid', nameEn: 'Cold desert', descFr: 'Climat aride à forte amplitude thermique annuelle et hivers rigoureux.', descEn: 'Arid climate with strong seasonal thermal amplitude and cold winters.' },
  BSh: { nameFr: 'Semi-aride chaud (Steppe)', nameEn: 'Hot semi-arid (Steppe)', descFr: 'Zone de transition sahélienne ou steppique avec pluies irrégulières et déficit hydrique.', descEn: 'Steppe/Sahelian transition zone with irregular rainfall and chronic water deficit.' },
  BSk: { nameFr: 'Semi-aride froid (Steppe)', nameEn: 'Cold semi-arid (Steppe)', descFr: 'Climat steppique continental aux hivers froids et précipitations limitées.', descEn: 'Continental steppe climate with cold winters and limited rainfall.' },
  Csa: { nameFr: 'Méditerranéen à été chaud', nameEn: 'Hot-summer Mediterranean', descFr: 'Hivers doux et pluvieux suivis d’étés chauds et secs.', descEn: 'Mild, wet winters followed by hot, dry summers.' },
  Csb: { nameFr: 'Méditerranéen à été tempéré', nameEn: 'Warm-summer Mediterranean', descFr: 'Saison sèche estivale avec températures modérées par l’influence océanique ou l’altitude.', descEn: 'Dry summers tempered by coastal or elevation moderation.' },
  Csc: { nameFr: 'Méditerranéen à été frais', nameEn: 'Cold-summer Mediterranean', descFr: 'Rare climat sec en été à températures estivales fraîches.', descEn: 'Rare dry-summer climate with cool summers.' },
  Cwa: { nameFr: 'Subtropical à hiver sec', nameEn: 'Monsoon-influenced humid subtropical', descFr: 'Étés chauds et humides contrastant avec des hivers secs.', descEn: 'Hot, humid summers contrasting with dry winters.' },
  Cwb: { nameFr: 'Subtropical d’altitude à hiver sec', nameEn: 'Subtropical highland (dry winter)', descFr: 'Températures modérées toute l’année avec saison sèche hivernale.', descEn: 'Mild temperatures year-round with a dry winter season.' },
  Cwc: { nameFr: 'Subpolaire d’altitude à hiver sec', nameEn: 'Cold subtropical highland', descFr: 'Climat frais de haute altitude à hiver sec.', descEn: 'Cool high-altitude climate with dry winters.' },
  Cfa: { nameFr: 'Subtropical humide', nameEn: 'Humid subtropical', descFr: 'Précipitations régulières toute l’année avec étés chauds et hivers doux.', descEn: 'Year-round precipitation with hot summers and mild winters.' },
  Cfb: { nameFr: 'Océanique tempéré', nameEn: 'Temperate oceanic', descFr: 'Amplitude thermique modérée et précipitations bien réparties toute l’année.', descEn: 'Moderate thermal range with evenly distributed precipitation year-round.' },
  Cfc: { nameFr: 'Subpolaire océanique', nameEn: 'Subpolar oceanic', descFr: 'Étés courts et frais, hivers doux pour la latitude, pluies fréquentes.', descEn: 'Short, cool summers, relatively mild winters, frequent rain.' },
  Dsa: { nameFr: 'Continental à été chaud et sec', nameEn: 'Mediterranean-influenced hot-summer continental', descFr: 'Hivers froids et humides, étés chauds et secs.', descEn: 'Cold, wet winters with hot, dry summers.' },
  Dsb: { nameFr: 'Continental à été tempéré et sec', nameEn: 'Mediterranean-influenced warm-summer continental', descFr: 'Hivers neigeux suivis d’étés secs et modérés.', descEn: 'Snowy winters followed by warm, dry summers.' },
  Dsc: { nameFr: 'Subarctique à été sec', nameEn: 'Dry-summer subarctic', descFr: 'Hivers longs et rigoureux avec étés courts et secs.', descEn: 'Long, harsh winters with short, dry summers.' },
  Dsd: { nameFr: 'Subarctique extrême à été sec', nameEn: 'Extremely cold dry-summer subarctic', descFr: 'Hivers extrêmement froids (< -38°C) et étés secs.', descEn: 'Extremely cold winters (< -38°C) with dry summers.' },
  Dwa: { nameFr: 'Continental à hiver sec et été chaud', nameEn: 'Monsoon-influenced hot-summer continental', descFr: 'Étés chauds et pluvieux de mousson, hivers froids et secs.', descEn: 'Hot, rainy monsoon summers and cold, dry winters.' },
  Dwb: { nameFr: 'Continental à hiver sec et été tempéré', nameEn: 'Monsoon-influenced warm-summer continental', descFr: 'Étés humides et modérés, hivers froids et secs.', descEn: 'Warm, wet summers and cold, dry winters.' },
  Dwc: { nameFr: 'Subarctique à hiver sec', nameEn: 'Monsoon-influenced subarctic', descFr: 'Hivers très froids et secs, étés courts.', descEn: 'Very cold, dry winters and short summers.' },
  Dwd: { nameFr: 'Subarctique extrême à hiver sec', nameEn: 'Extremely cold dry-winter subarctic', descFr: 'Hivers sibériens extrêmes et secs.', descEn: 'Extreme Siberian dry winters.' },
  Dfa: { nameFr: 'Continental humide à été chaud', nameEn: 'Hot-summer humid continental', descFr: 'Forte amplitude thermique, étés chauds et précipitations régulières.', descEn: 'Wide seasonal temperature swings with hot summers and year-round precipitation.' },
  Dfb: { nameFr: 'Continental humide à été tempéré', nameEn: 'Warm-summer humid continental', descFr: 'Hivers neigeux, étés agréables et humidité constante.', descEn: 'Snowy winters, comfortable summers, and steady moisture.' },
  Dfc: { nameFr: 'Subarctique humide', nameEn: 'Subarctic', descFr: 'Longs hivers froids, étés courts et frais sans saison sèche.', descEn: 'Long cold winters, brief cool summers, no dry season.' },
  Dfd: { nameFr: 'Subarctique extrême', nameEn: 'Extremely cold subarctic', descFr: 'Hivers extrêmes (< -38°C) et précipitations réparties.', descEn: 'Extreme winters (< -38°C) with evenly distributed precipitation.' },
  ET: { nameFr: 'Polaire de toundra', nameEn: 'Tundra', descFr: 'Aucun mois ne dépasse 10°C ; saison végétative très brève.', descEn: 'No month averages above 10°C; very short growing season.' },
  EF: { nameFr: 'Polaire glaciaire (Inlandsis)', nameEn: 'Ice cap', descFr: 'Températures moyennes négatives toute l’année (Tmax < 0°C).', descEn: 'All months average below freezing (Tmax < 0°C).' },
};

export function getKoppenDetails(code: string): KoppenInfo {
  const entry = KOPPEN_CATALOG[code];
  const groupChar = code[0] as 'A' | 'B' | 'C' | 'D' | 'E';
  const group = ['A', 'B', 'C', 'D', 'E'].includes(groupChar) ? groupChar : 'N/A';
  if (entry) {
    return {
      code,
      group,
      nameFr: entry.nameFr,
      nameEn: entry.nameEn,
      descriptionFr: entry.descFr,
      descriptionEn: entry.descEn,
    };
  }
  return {
    code,
    group,
    nameFr: 'Non classifié',
    nameEn: 'Unclassified',
    descriptionFr: 'Données insuffisantes pour établir les 12 normales mensuelles.',
    descriptionEn: 'Insufficient data to compute all 12 monthly normals.',
  };
}

export function aggregateData(
  dates: string[],
  values: (number | null)[],
  unit: AggregationUnit,
  aggType: AggregationType,
  filterMonth?: string
): { date: string; value: number | null }[] {
  let validDates = dates;
  let validValues = values;

  if (filterMonth && filterMonth !== 'all') {
    validDates = [];
    validValues = [];
    for (let i = 0; i < dates.length; i++) {
      if (dates[i].substring(5, 7) === filterMonth) {
        validDates.push(dates[i]);
        validValues.push(values[i]);
      }
    }
  }

  if (unit === 'daily') {
    return validDates.map((d, i) => ({
      date: d,
      value: validValues[i] !== null && validValues[i] !== -999 ? validValues[i] : null,
    }));
  }

  const grouped: Record<string, number[]> = {};

  for (let i = 0; i < validDates.length; i++) {
    const d = validDates[i];
    const val = validValues[i];
    if (val === null || val === undefined || val === -999 || Number.isNaN(val)) continue;

    let groupKey = '';
    if (unit === 'monthly') groupKey = d.substring(0, 7); // YYYY-MM
    else if (unit === 'yearly') groupKey = d.substring(0, 4); // YYYY
    else if (unit === 'month-of-year') {
      const m = d.substring(5, 7);
      const mNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
      groupKey = `${m} - ${mNames[parseInt(m, 10) - 1] || m}`;
    }

    if (!grouped[groupKey]) grouped[groupKey] = [];
    grouped[groupKey].push(val);
  }

  return Object.keys(grouped)
    .sort()
    .map((key) => {
      const arr = grouped[key];
      if (arr.length === 0) return { date: key, value: null };

      let value = 0;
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
        case 'median': {
          const sorted = [...arr].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          value = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
          break;
        }
      }
      return { date: key, value };
    });
}

// Accurate daylight correction factor for Thornthwaite PET based on latitude & month
function getDaylightCorrection(lat: number, monthIndex: number): number {
  const daysInMonth = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const dayOfYearMid = [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];
  const clampedLat = Math.max(-65, Math.min(65, lat));
  const phi = (clampedLat * Math.PI) / 180;
  const delta = 0.409 * Math.sin((2 * Math.PI * dayOfYearMid[monthIndex]) / 365 - 1.39);
  const cosWs = Math.max(-0.99, Math.min(0.99, -Math.tan(phi) * Math.tan(delta)));
  const ws = Math.acos(cosWs);
  const daylightHours = (24 / Math.PI) * ws;
  return (daylightHours / 12) * (daysInMonth[monthIndex] / 30);
}

// Thornthwaite monthly Potential Evapotranspiration (mm/month)
function computeThornthwaitePET(monthlyTemps: number[], lat: number): number[] {
  const heatIndexI = monthlyTemps.reduce((acc, t) => {
    if (t <= 0) return acc;
    return acc + Math.pow(t / 5, 1.514);
  }, 0);

  if (heatIndexI <= 0) return Array(12).fill(0);

  const a =
    6.75e-7 * Math.pow(heatIndexI, 3) -
    7.71e-5 * Math.pow(heatIndexI, 2) +
    1.792e-2 * heatIndexI +
    0.49239;

  return monthlyTemps.map((t, idx) => {
    if (t <= 0) return 0;
    const unadjusted = 16 * Math.pow((10 * t) / heatIndexI, a);
    const k = getDaylightCorrection(lat, idx);
    return Number((unadjusted * k).toFixed(1));
  });
}

export function determineKoppen(temperatures: number[], precipitations: number[], lat = 20): string {
  if (temperatures.length !== 12 || precipitations.length !== 12) {
    return 'N/A';
  }

  const tAnn = temperatures.reduce((a, b) => a + b, 0) / 12;
  const pAnn = precipitations.reduce((a, b) => a + b, 0);
  const tMax = Math.max(...temperatures);
  const tMin = Math.min(...temperatures);
  const pMin = Math.min(...precipitations);

  // True hemisphere season boundaries: Northern = Apr-Sep (3..8), Southern = Oct-Mar (9..11, 0..2)
  const summerIdx = lat >= 0 ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winterIdx = lat >= 0 ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8];

  const pSummerArr = summerIdx.map((i) => precipitations[i]);
  const pWinterArr = winterIdx.map((i) => precipitations[i]);

  const pSummer = pSummerArr.reduce((a, b) => a + b, 0);
  const pWinter = pWinterArr.reduce((a, b) => a + b, 0);
  const pSmin = Math.min(...pSummerArr);
  const pSmax = Math.max(...pSummerArr);
  const pWmin = Math.min(...pWinterArr);
  const pWmax = Math.max(...pWinterArr);

  // Köppen aridity threshold Pth
  const pTh =
    pAnn > 0 && pSummer / pAnn >= 0.7
      ? 2 * tAnn + 28
      : pAnn > 0 && pWinter / pAnn >= 0.7
      ? 2 * tAnn
      : 2 * tAnn + 14;

  // 1. Group E (Polar) — checked FIRST in strict Köppen-Geiger
  if (tMax < 10) {
    return tMax < 0 ? 'EF' : 'ET';
  }

  // 2. Group B (Arid / Dry) — checked SECOND before A/C/D!
  if (pAnn < 10 * Math.max(0, pTh)) {
    const bPrefix = pAnn < 5 * Math.max(0, pTh) ? 'BW' : 'BS';
    return `${bPrefix}${tAnn >= 18 ? 'h' : 'k'}`;
  }

  // 3. Group A (Tropical)
  if (tMin >= 18) {
    if (pMin >= 60) return 'Af';
    if (pMin >= 100 - pAnn / 25) return 'Am';
    if (pSmin < pWmin) return 'As';
    return 'Aw';
  }

  // 4. Group C (Temperate) & Group D (Continental)
  const prefix = tMin > -3 ? 'C' : 'D';
  let second = 'f';
  if (pSmin < pWmin && pWmax > pSmin * 3 && pSmin < 40) {
    second = 's';
  } else if (pWmin < pSmin && pSmax > pWmin * 10) {
    second = 'w';
  }

  const monthsOver10 = temperatures.filter((t) => t >= 10).length;
  let third = 'c';
  if (tMax >= 22) {
    third = 'a';
  } else if (monthsOver10 >= 4) {
    third = 'b';
  } else if (prefix === 'D' && tMin < -38) {
    third = 'd';
  }

  return `${prefix}${second}${third}`;
}

function getDeMartonneCategory(index: number): { fr: string; en: string } {
  if (index < 5) return { fr: 'Hyper-aride', en: 'Hyper-arid' };
  if (index < 10) return { fr: 'Aride', en: 'Arid' };
  if (index < 20) return { fr: 'Semi-aride', en: 'Semi-arid' };
  if (index < 30) return { fr: 'Sub-humide', en: 'Sub-humid' };
  if (index < 60) return { fr: 'Humide', en: 'Humid' };
  return { fr: 'Perhumide', en: 'Perhumid' };
}

function fitLinearTrend(pairs: [number, number][]): LinearTrendStats | null {
  if (pairs.length < 2) return null;
  const lr = linearRegression(pairs);
  const fn = linearRegressionLine(lr);
  const r2Val = rSquared(pairs, fn);
  const mse = pairs.reduce((acc, [x, y]) => acc + Math.pow(y - fn(x), 2), 0) / pairs.length;
  const rmse = Math.sqrt(mse);

  return {
    slopePerYear: Number(lr.m.toFixed(4)),
    slopePerDecade: Number((lr.m * 10).toFixed(3)),
    intercept: Number(lr.b.toFixed(3)),
    r2: Number((Number.isFinite(r2Val) ? Math.max(0, r2Val) : 0).toFixed(3)),
    rmse: Number(rmse.toFixed(2)),
    nYears: pairs.length,
    predict: (year: number) => Number(fn(year).toFixed(2)),
  };
}

export function computeClimateDiagnostics(
  dates: string[],
  variables: Record<string, (number | null)[]>,
  lat: number
): ClimateDiagnostics | null {
  const t2m = variables['T2M'];
  const prec = variables['PRECTOTCORR'];
  if (!dates.length || !t2m || !prec) return null;

  // Monthly aggregates first (YYYY-MM) so precipitation is properly summed per month then averaged across years
  const monT2M = aggregateData(dates, t2m, 'monthly', 'mean');
  const monPrec = aggregateData(dates, prec, 'monthly', 'sum');

  const tempSums = Array(12).fill(0);
  const tempCounts = Array(12).fill(0);
  monT2M.forEach((item) => {
    if (item.value !== null) {
      const mIdx = parseInt(item.date.split('-')[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        tempSums[mIdx] += item.value;
        tempCounts[mIdx] += 1;
      }
    }
  });

  const precSums = Array(12).fill(0);
  const precCounts = Array(12).fill(0);
  monPrec.forEach((item) => {
    if (item.value !== null) {
      const mIdx = parseInt(item.date.split('-')[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        precSums[mIdx] += item.value;
        precCounts[mIdx] += 1;
      }
    }
  });

  const avg12T = tempSums.map((s, i) => (tempCounts[i] > 0 ? Number((s / tempCounts[i]).toFixed(2)) : 0));
  const avg12P = precSums.map((s, i) => (precCounts[i] > 0 ? Number((s / precCounts[i]).toFixed(2)) : 0));

  // Monthly averages for every variable
  const varMonthlyMaps: Record<string, (number | null)[]> = {};
  const variableSummaries: Record<string, { mean: number | null; min: number | null; max: number | null; sum: number | null }> = {};

  Object.keys(variables).forEach((vKey) => {
    const arr = variables[vKey];
    const valid = arr.filter((x): x is number => x !== null && x !== undefined && x !== -999 && !Number.isNaN(x));
    if (valid.length > 0) {
      const sum = valid.reduce((a, b) => a + b, 0);
      variableSummaries[vKey] = {
        mean: Number((sum / valid.length).toFixed(2)),
        min: Number(Math.min(...valid).toFixed(2)),
        max: Number(Math.max(...valid).toFixed(2)),
        sum: Number(sum.toFixed(2)),
      };
    } else {
      variableSummaries[vKey] = { mean: null, min: null, max: null, sum: null };
    }

    const isPrecip = vKey === 'PRECTOTCORR';
    const monSeries = aggregateData(dates, arr, 'monthly', isPrecip ? 'sum' : 'mean');
    const sums = Array(12).fill(0);
    const counts = Array(12).fill(0);
    monSeries.forEach((item) => {
      if (item.value !== null) {
        const mIdx = parseInt(item.date.split('-')[1], 10) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          sums[mIdx] += item.value;
          counts[mIdx] += 1;
        }
      }
    });
    varMonthlyMaps[vKey] = sums.map((s, i) => (counts[i] > 0 ? Number((s / counts[i]).toFixed(2)) : null));
  });

  const etp12 = computeThornthwaitePET(avg12T, lat);
  const monthlyNormals: MonthlyNormalRow[] = Array.from({ length: 12 }, (_, idx) => {
    const t = avg12T[idx];
    const p = avg12P[idx];
    const etp = etp12[idx];
    const rowVars: Record<string, number | null> = {};
    Object.keys(varMonthlyMaps).forEach((k) => {
      rowVars[k] = varMonthlyMaps[k][idx];
    });
    return {
      monthIndex: idx,
      temp: t,
      prec: p,
      twoT: Number((2 * t).toFixed(2)),
      isDry: p < 2 * t,
      etp,
      waterBalance: Number((p - etp).toFixed(1)),
      variables: rowVars,
    };
  });

  const tAnn = Number((avg12T.reduce((a, b) => a + b, 0) / 12).toFixed(2));
  const tMin = Number(Math.min(...avg12T).toFixed(2));
  const tMax = Number(Math.max(...avg12T).toFixed(2));
  const tempRange = Number((tMax - tMin).toFixed(2));
  const pAnn = Number(avg12P.reduce((a, b) => a + b, 0).toFixed(1));
  const pMin = Number(Math.min(...avg12P).toFixed(1));
  const pMax = Number(Math.max(...avg12P).toFixed(1));

  const hemisphere: 'N' | 'S' = lat >= 0 ? 'N' : 'S';
  const summerIdx = hemisphere === 'N' ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winterIdx = hemisphere === 'N' ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8];

  const pSummer = Number(summerIdx.reduce((acc, i) => acc + avg12P[i], 0).toFixed(1));
  const pWinter = Number(winterIdx.reduce((acc, i) => acc + avg12P[i], 0).toFixed(1));
  const pThreshold = Number(
    (
      pAnn > 0 && pSummer / pAnn >= 0.7
        ? 2 * tAnn + 28
        : pAnn > 0 && pWinter / pAnn >= 0.7
        ? 2 * tAnn
        : 2 * tAnn + 14
    ).toFixed(1)
  );

  const hasAllMonths = tempCounts.every((c) => c > 0) && precCounts.every((c) => c > 0);
  const koppenCode = hasAllMonths ? determineKoppen(avg12T, avg12P, lat) : 'N/A';
  const koppen = getKoppenDetails(koppenCode);

  const deMartonneIndex = Number((pAnn / Math.max(0.5, tAnn + 10)).toFixed(1));
  const dmCat = getDeMartonneCategory(deMartonneIndex);

  const dryMonthIndices = monthlyNormals.filter((m) => m.isDry).map((m) => m.monthIndex);
  const annualEtp = Number(etp12.reduce((a, b) => a + b, 0).toFixed(1));
  const annualWaterBalance = Number((pAnn - annualEtp).toFixed(1));

  // Daily extremes & agro-climatic counts
  const tMaxSeries = variables['T2M_MAX'] || t2m;
  const tMinSeries = variables['T2M_MIN'] || t2m;
  let hottestDay: { date: string; value: number } | null = null;
  let coldestDay: { date: string; value: number } | null = null;
  let wettestDay: { date: string; value: number } | null = null;
  let gddTotal = 0;
  let rainyCount = 0;
  let hotCount = 0;
  let frostCount = 0;
  const yearSet = new Set<string>();

  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    yearSet.add(d.substring(0, 4));
    const tVal = t2m[i];
    const tHi = tMaxSeries[i];
    const tLo = tMinSeries[i];
    const pVal = prec[i];

    if (tVal !== null && tVal !== -999 && !Number.isNaN(tVal)) {
      if (tVal > 10) gddTotal += tVal - 10;
    }
    if (tHi !== null && tHi !== -999 && !Number.isNaN(tHi)) {
      if (!hottestDay || tHi > hottestDay.value) hottestDay = { date: d, value: Number(tHi.toFixed(1)) };
      if (tHi >= 35) hotCount++;
    }
    if (tLo !== null && tLo !== -999 && !Number.isNaN(tLo)) {
      if (!coldestDay || tLo < coldestDay.value) coldestDay = { date: d, value: Number(tLo.toFixed(1)) };
      if (tLo <= 0) frostCount++;
    }
    if (pVal !== null && pVal !== -999 && !Number.isNaN(pVal)) {
      if (!wettestDay || pVal > wettestDay.value) wettestDay = { date: d, value: Number(pVal.toFixed(1)) };
      if (pVal >= 1) rainyCount++;
    }
  }

  const effectiveYears = Math.max(1, dates.length / 365.25);

  // Yearly series (only include years with >= 300 valid days if multi-year, so partial end years don't distort precipitation trends)
  const yearBuckets: Record<string, { tSum: number; tCnt: number; pSum: number; pCnt: number }> = {};
  for (let i = 0; i < dates.length; i++) {
    const y = dates[i].substring(0, 4);
    if (!yearBuckets[y]) yearBuckets[y] = { tSum: 0, tCnt: 0, pSum: 0, pCnt: 0 };
    const tv = t2m[i];
    const pv = prec[i];
    if (tv !== null && tv !== -999 && !Number.isNaN(tv)) {
      yearBuckets[y].tSum += tv;
      yearBuckets[y].tCnt += 1;
    }
    if (pv !== null && pv !== -999 && !Number.isNaN(pv)) {
      yearBuckets[y].pSum += pv;
      yearBuckets[y].pCnt += 1;
    }
  }

  const sortedYears = Object.keys(yearBuckets).sort();
  const fullYears = sortedYears.filter((y) => yearBuckets[y].tCnt >= 300);
  const yearsToUse = fullYears.length >= 2 ? fullYears : sortedYears;

  const rawYearly = yearsToUse.map((y) => {
    const b = yearBuckets[y];
    return {
      year: parseInt(y, 10),
      temp: b.tCnt > 0 ? Number((b.tSum / b.tCnt).toFixed(2)) : null,
      prec: b.pCnt > 0 ? Number(b.pSum.toFixed(1)) : null,
    };
  });

  const validYTemps = rawYearly.filter((r) => r.temp !== null).map((r) => r.temp as number);
  const validYPrecs = rawYearly.filter((r) => r.prec !== null).map((r) => r.prec as number);
  const meanYTemp = validYTemps.length ? validYTemps.reduce((a, b) => a + b, 0) / validYTemps.length : tAnn;
  const meanYPrec = validYPrecs.length ? validYPrecs.reduce((a, b) => a + b, 0) / validYPrecs.length : pAnn;

  const yearlySeries: YearlyPoint[] = rawYearly.map((r) => ({
    ...r,
    tempAnomaly: r.temp !== null ? Number((r.temp - meanYTemp).toFixed(2)) : null,
    precAnomaly: r.prec !== null ? Number((r.prec - meanYPrec).toFixed(1)) : null,
  }));

  const tempPairs: [number, number][] = yearlySeries
    .filter((r) => r.temp !== null)
    .map((r) => [r.year, r.temp as number]);
  const precPairs: [number, number][] = yearlySeries
    .filter((r) => r.prec !== null)
    .map((r) => [r.year, r.prec as number]);

  return {
    hemisphere,
    koppen,
    tAnn,
    tMin,
    tMax,
    tempRange,
    pAnn,
    pMin,
    pMax,
    pSummer,
    pWinter,
    pThreshold,
    deMartonneIndex,
    deMartonneLabelFr: dmCat.fr,
    deMartonneLabelEn: dmCat.en,
    dryMonthsCount: dryMonthIndices.length,
    dryMonthIndices,
    annualEtp,
    annualWaterBalance,
    gdd10Annual: Math.round(gddTotal / effectiveYears),
    rainyDaysPerYear: Math.round(rainyCount / effectiveYears),
    hotDaysPerYear: Math.round(hotCount / effectiveYears),
    frostDaysPerYear: Math.round(frostCount / effectiveYears),
    hottestDay,
    coldestDay,
    wettestDay,
    monthlyNormals,
    yearlySeries,
    tempTrend: fitLinearTrend(tempPairs),
    precTrend: fitLinearTrend(precPairs),
    variableSummaries,
  };
}
