import { Dataset } from '../store/useAppStore';
import { CLIMATE_VARIABLES } from '../services/nasaPower';
import { aggregateData, computeClimateDiagnostics, ClimateDiagnostics } from './climateUtils';
import { Lang, MONTHS_SHORT } from './i18n';

export interface ExcelExportOptions {
  granularity: 'daily' | 'monthly' | 'yearly';
  includeSummary: boolean;
  includeOmbroChart: boolean;
  includeNormals: boolean;
  includeDiagnostics: boolean;
}

/**
 * Renders a crisp, publication-grade Bagnouls-Gaussen Ombrothermic Diagram (P = 2T)
 * onto an offscreen high-DPI canvas and returns a PNG data URL.
 */
export function renderOmbrothermicCanvasPng(
  title: string,
  period: string,
  diagnostics: ClimateDiagnostics,
  lang: Lang
): string {
  const width = 1120;
  const height = 600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle outer frame
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Header bar accent strip
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 6);

  const months = MONTHS_SHORT[lang];
  const normals = diagnostics.monthlyNormals;
  const koppenLabel = lang === 'fr' ? diagnostics.koppen.nameFr : diagnostics.koppen.nameEn;

  // Title & subtitle
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  const mainTitle =
    lang === 'fr'
      ? `Diagramme Ombrothermique — ${title}`
      : `Ombrothermic Diagram — ${title}`;
  ctx.fillText(mainTitle, 44, 48);

  ctx.fillStyle = '#475569';
  ctx.font = '500 15px "IBM Plex Sans", system-ui, sans-serif';
  const subTitle = `${period}  ·  Köppen: ${diagnostics.koppen.code} (${koppenLabel})  ·  Tann: ${diagnostics.tAnn.toFixed(1)} °C  ·  Pann: ${diagnostics.pAnn.toFixed(0)} mm`;
  ctx.fillText(subTitle, 44, 74);

  // Chart plotting bounds
  const padLeft = 86;
  const padRight = 92;
  const padTop = 108;
  const padBottom = 92;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  // Dynamic Gaussen scale synchronization (1°C = 2mm) so neither bars nor line ever clip
  const rawMaxT = Math.max(...normals.map((n) => n.temp), 30);
  const rawMinT = Math.min(...normals.map((n) => n.temp), 0);
  const rawMaxP = Math.max(...normals.map((n) => n.prec), 60);

  const minT = rawMinT < 0 ? Math.floor(rawMinT / 10) * 10 : 0;
  const maxT = Math.max(40, Math.ceil(Math.max(rawMaxT + 4, rawMaxP / 2 + 4) / 10) * 10);
  const minP = minT * 2;
  const maxP = maxT * 2;

  const yFromTemp = (t: number) => padTop + plotH - ((t - minT) / (maxT - minT)) * plotH;
  const yFromPrec = (p: number) => padTop + plotH - ((p - minP) / (maxP - minP)) * plotH;
  const zeroY = yFromTemp(0);

  // Dry month vertical background shading (P < 2T)
  const slotW = plotW / 12;
  normals.forEach((n, i) => {
    if (n.isDry) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.13)';
      ctx.fillRect(padLeft + i * slotW + 2, padTop, slotW - 4, plotH);
    }
  });

  // Horizontal gridlines & dual Y-axis ticks
  const stepT = maxT - minT > 80 ? 20 : 10;
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  for (let t = minT; t <= maxT; t += stepT) {
    const y = yFromTemp(t);
    ctx.beginPath();
    ctx.strokeStyle = t === 0 ? '#64748b' : '#e2e8f0';
    ctx.lineWidth = t === 0 ? 1.5 : 1;
    if (t !== 0) ctx.setLineDash([5, 5]);
    else ctx.setLineDash([]);
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Left tick (Temp °C)
    ctx.fillStyle = '#dc2626';
    ctx.textAlign = 'right';
    ctx.fillText(`${t}°`, padLeft - 12, y + 4);

    // Right tick (Precip mm)
    ctx.fillStyle = '#2563eb';
    ctx.textAlign = 'left';
    ctx.fillText(`${t * 2}`, padLeft + plotW + 12, y + 4);
  }

  // Left & Right Axis lines
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padLeft, padTop);
  ctx.lineTo(padLeft, padTop + plotH);
  ctx.stroke();

  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padLeft + plotW, padTop);
  ctx.lineTo(padLeft + plotW, padTop + plotH);
  ctx.stroke();

  // Bottom X axis
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padLeft, padTop + plotH);
  ctx.lineTo(padLeft + plotW, padTop + plotH);
  ctx.stroke();

  // Axis labels
  ctx.save();
  ctx.translate(26, padTop + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#dc2626';
  ctx.font = '600 14px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(lang === 'fr' ? 'Température (°C)' : 'Temperature (°C)', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(width - 24, padTop + plotH / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#2563eb';
  ctx.font = '600 14px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(lang === 'fr' ? 'Précipitations (mm)' : 'Precipitation (mm)', 0, 0);
  ctx.restore();

  // Precipitation bars
  const barW = slotW * 0.54;
  normals.forEach((n, i) => {
    const cx = padLeft + i * slotW + slotW / 2;
    const barTop = yFromPrec(Math.max(0, n.prec));
    const barH = Math.max(0, zeroY - barTop);

    ctx.fillStyle = 'rgba(37, 99, 235, 0.72)';
    ctx.fillRect(cx - barW / 2, barTop, barW, barH);
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - barW / 2, barTop, barW, barH);

    // Value label above bar
    if (n.prec >= 1) {
      ctx.fillStyle = '#1e40af';
      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(n.prec)}`, cx, barTop - 6);
    }

    // X-axis month label
    ctx.fillStyle = n.isDry ? '#b45309' : '#334155';
    ctx.font = n.isDry ? '700 13px "IBM Plex Sans", sans-serif' : '500 13px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(months[i], cx, padTop + plotH + 24);
  });

  // Temperature curve
  ctx.beginPath();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  normals.forEach((n, i) => {
    const cx = padLeft + i * slotW + slotW / 2;
    const cy = yFromTemp(n.temp);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.stroke();

  // Temperature nodes & labels
  normals.forEach((n, i) => {
    const cx = padLeft + i * slotW + slotW / 2;
    const cy = yFromTemp(n.temp);
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.fillStyle = '#991b1b';
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${n.temp.toFixed(1)}°`, cx, cy - 11);
  });

  // Legend footer
  const legY = height - 28;
  ctx.font = '500 13px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'left';

  // Blue bar legend
  ctx.fillStyle = 'rgba(37, 99, 235, 0.75)';
  ctx.fillRect(padLeft, legY - 11, 16, 12);
  ctx.fillStyle = '#334155';
  ctx.fillText(lang === 'fr' ? 'Précipitations (mm)' : 'Precipitation (mm)', padLeft + 24, legY);

  // Red line legend
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(padLeft + 185, legY - 5);
  ctx.lineTo(padLeft + 207, legY - 5);
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.fillText(lang === 'fr' ? 'Température (°C)' : 'Temperature (°C)', padLeft + 215, legY);

  // Dry season legend
  ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.fillRect(padLeft + 365, legY - 11, 16, 12);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1;
  ctx.strokeRect(padLeft + 365, legY - 11, 16, 12);
  ctx.fillStyle = '#334155';
  const dryText =
    lang === 'fr'
      ? `Période sèche Gaussen P < 2T (${diagnostics.dryMonthsCount} mois)`
      : `Gaussen Dry Period P < 2T (${diagnostics.dryMonthsCount} mos)`;
  ctx.fillText(dryText, padLeft + 389, legY);

  // Credit
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '400 12px "IBM Plex Mono", monospace';
  ctx.fillText('OCAT · NASA POWER · Échelle P = 2T', width - 44, legY);

  return canvas.toDataURL('image/png');
}

/**
 * Generates a full multi-sheet Excel (.xlsx) workbook on the server via ExcelJS
 * with one dedicated sheet per position, all chosen parameters in columns,
 * monthly normals, Köppen diagnostics, and embedded ombrothermic diagrams.
 */
export async function exportWorkbookToExcel(
  datasets: Dataset[],
  options: ExcelExportOptions,
  lang: Lang
): Promise<void> {
  const readyDatasets = datasets.filter((ds) => ds.fetchedData && !ds.isLoading);
  if (readyDatasets.length === 0) {
    throw new Error(lang === 'fr' ? 'Aucune donnée prête à exporter.' : 'No loaded datasets ready to export.');
  }

  const varLookup = Object.fromEntries(CLIMATE_VARIABLES.map((v) => [v.id, v]));

  const payloadDatasets = readyDatasets.map((ds) => {
    const fd = ds.fetchedData!;
    const diag = computeClimateDiagnostics(fd.time, fd.variables, ds.location.lat);
    const variableIds = Object.keys(fd.variables);

    // Build time-series table rows according to chosen granularity
    let tableDates: string[] = [];
    const seriesByVar: Record<string, (number | null)[]> = {};

    if (options.granularity === 'daily') {
      tableDates = fd.time;
      variableIds.forEach((vId) => {
        seriesByVar[vId] = fd.variables[vId];
      });
    } else {
      const dateSet = new Set<string>();
      const mapsByVar: Record<string, Record<string, number | null>> = {};

      variableIds.forEach((vId) => {
        const info = varLookup[vId];
        const aggType = info?.defaultAgg || 'mean';
        const agg = aggregateData(fd.time, fd.variables[vId], options.granularity, aggType);
        mapsByVar[vId] = {};
        agg.forEach((pt) => {
          dateSet.add(pt.date);
          mapsByVar[vId][pt.date] = pt.value !== null ? Number(pt.value.toFixed(2)) : null;
        });
      });

      tableDates = Array.from(dateSet).sort();
      variableIds.forEach((vId) => {
        seriesByVar[vId] = tableDates.map((d) => mapsByVar[vId][d] ?? null);
      });
    }

    const ombroImageBase64 =
      options.includeOmbroChart && diag
        ? renderOmbrothermicCanvasPng(ds.name, `${ds.startDate} → ${ds.endDate}`, diag, lang)
        : null;

    return {
      name: ds.name,
      lat: ds.location.lat,
      lng: ds.location.lng,
      isPolygon: Boolean(ds.isPolygon),
      startDate: ds.startDate,
      endDate: ds.endDate,
      variableIds,
      variableMeta: variableIds.map((id) => ({
        id,
        label: lang === 'fr' ? varLookup[id]?.labelFr || id : varLookup[id]?.label || id,
        unit: varLookup[id]?.unit || '',
        defaultAgg: varLookup[id]?.defaultAgg || 'mean',
      })),
      diagnostics: diag
        ? {
            hemisphere: diag.hemisphere,
            koppenCode: diag.koppen.code,
            koppenName: lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn,
            koppenDesc: lang === 'fr' ? diag.koppen.descriptionFr : diag.koppen.descriptionEn,
            tAnn: diag.tAnn,
            tMin: diag.tMin,
            tMax: diag.tMax,
            tempRange: diag.tempRange,
            pAnn: diag.pAnn,
            pMin: diag.pMin,
            pMax: diag.pMax,
            pSummer: diag.pSummer,
            pWinter: diag.pWinter,
            pThreshold: diag.pThreshold,
            deMartonneIndex: diag.deMartonneIndex,
            deMartonneLabel: lang === 'fr' ? diag.deMartonneLabelFr : diag.deMartonneLabelEn,
            dryMonthsCount: diag.dryMonthsCount,
            dryMonthNames: diag.dryMonthIndices.map((idx) => MONTHS_SHORT[lang][idx]).join(', ') || '—',
            annualEtp: diag.annualEtp,
            annualWaterBalance: diag.annualWaterBalance,
            gdd10Annual: diag.gdd10Annual,
            rainyDaysPerYear: diag.rainyDaysPerYear,
            hotDaysPerYear: diag.hotDaysPerYear,
            frostDaysPerYear: diag.frostDaysPerYear,
            tempSlopeDecade: diag.tempTrend?.slopePerDecade ?? null,
            tempR2: diag.tempTrend?.r2 ?? null,
            precSlopeDecade: diag.precTrend?.slopePerDecade ?? null,
            monthlyNormals: diag.monthlyNormals,
            variableSummaries: diag.variableSummaries,
          }
        : null,
      tableDates,
      seriesByVar,
      ombroImageBase64,
    };
  });

  const response = await fetch('/api/export-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang,
      options,
      datasets: payloadDatasets,
    }),
  });

  if (!response.ok) {
    let errText = 'Excel export failed';
    try {
      const errJson = await response.json();
      if (errJson.error) errText = errJson.error;
    } catch {
      // fallback
    }
    throw new Error(errText);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `OCAT_Climat_${stamp}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports all loaded datasets and ALL selected variables in columns as a UTF-8 BOM CSV.
 */
export function exportMultiVariableCSV(
  datasets: Dataset[],
  granularity: 'daily' | 'monthly' | 'yearly',
  lang: Lang
): void {
  const ready = datasets.filter((ds) => ds.fetchedData && !ds.isLoading);
  if (ready.length === 0) return;

  const allVarIds = Array.from(new Set(ready.flatMap((ds) => Object.keys(ds.fetchedData!.variables))));
  const varLookup = Object.fromEntries(CLIMATE_VARIABLES.map((v) => [v.id, v]));

  const headers = [
    'Position',
    'Latitude',
    'Longitude',
    'Date',
    ...allVarIds.map((vId) => {
      const info = varLookup[vId];
      const lbl = lang === 'fr' ? info?.labelFr || vId : info?.label || vId;
      return `"${vId} - ${lbl} (${info?.unit || ''})"`;
    }),
  ];

  const rows: string[] = [headers.join(',')];

  ready.forEach((ds) => {
    const fd = ds.fetchedData!;
    let dates: string[] = [];
    const varMaps: Record<string, Record<string, number | null>> = {};

    if (granularity === 'daily') {
      dates = fd.time;
      allVarIds.forEach((vId) => {
        const arr = fd.variables[vId];
        varMaps[vId] = {};
        if (arr) {
          dates.forEach((d, idx) => {
            varMaps[vId][d] = arr[idx];
          });
        }
      });
    } else {
      const dateSet = new Set<string>();
      allVarIds.forEach((vId) => {
        const arr = fd.variables[vId];
        varMaps[vId] = {};
        if (arr) {
          const aggType = varLookup[vId]?.defaultAgg || 'mean';
          const agg = aggregateData(fd.time, arr, granularity, aggType);
          agg.forEach((pt) => {
            dateSet.add(pt.date);
            varMaps[vId][pt.date] = pt.value !== null ? Number(pt.value.toFixed(2)) : null;
          });
        }
      });
      dates = Array.from(dateSet).sort();
    }

    const escapedName = `"${ds.name.replace(/"/g, '""')}"`;
    dates.forEach((d) => {
      const line = [
        escapedName,
        ds.location.lat.toFixed(4),
        ds.location.lng.toFixed(4),
        d,
        ...allVarIds.map((vId) => {
          const v = varMaps[vId]?.[d];
          return v !== null && v !== undefined ? String(v) : '';
        }),
      ];
      rows.push(line.join(','));
    });
  });

  // Add UTF-8 BOM so Microsoft Excel preserves French accents seamlessly
  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OCAT_Donnees_${granularity}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports all analyzed positions as an enriched GIS-ready GeoJSON FeatureCollection
 * with Köppen class, normals, water balance, and trends attached to feature properties.
 */
export function exportEnrichedGeoJSON(datasets: Dataset[], lang: Lang): void {
  const ready = datasets.filter((ds) => ds.fetchedData && !ds.isLoading);
  if (ready.length === 0) return;

  const features = ready.map((ds) => {
    const diag = computeClimateDiagnostics(ds.fetchedData!.time, ds.fetchedData!.variables, ds.location.lat);
    const geometry =
      ds.isPolygon && ds.bbox
        ? {
            type: 'Polygon',
            coordinates: [
              [
                [ds.bbox[0], ds.bbox[1]],
                [ds.bbox[2], ds.bbox[1]],
                [ds.bbox[2], ds.bbox[3]],
                [ds.bbox[0], ds.bbox[3]],
                [ds.bbox[0], ds.bbox[1]],
              ],
            ],
          }
        : {
            type: 'Point',
            coordinates: [ds.location.lng, ds.location.lat],
          };

    return {
      type: 'Feature',
      geometry,
      properties: {
        name: ds.name,
        start_date: ds.startDate,
        end_date: ds.endDate,
        latitude: Number(ds.location.lat.toFixed(5)),
        longitude: Number(ds.location.lng.toFixed(5)),
        geometry_mode: ds.isPolygon ? 'regional_polygon' : 'point',
        koppen_code: diag?.koppen.code ?? 'N/A',
        koppen_name: diag ? (lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn) : 'N/A',
        t_ann_c: diag?.tAnn ?? null,
        t_min_c: diag?.tMin ?? null,
        t_max_c: diag?.tMax ?? null,
        p_ann_mm: diag?.pAnn ?? null,
        p_threshold_mm: diag?.pThreshold ?? null,
        de_martonne_index: diag?.deMartonneIndex ?? null,
        dry_months_gaussen: diag?.dryMonthsCount ?? null,
        etp_annual_mm: diag?.annualEtp ?? null,
        water_balance_mm: diag?.annualWaterBalance ?? null,
        gdd10_annual: diag?.gdd10Annual ?? null,
        temp_trend_c_per_decade: diag?.tempTrend?.slopePerDecade ?? null,
        prec_trend_mm_per_decade: diag?.precTrend?.slopePerDecade ?? null,
      },
    };
  });

  const fc = {
    type: 'FeatureCollection',
    name: 'OCAT_Climate_Diagnostics',
    features,
  };

  const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OCAT_GIS_Diagnostics_${new Date().toISOString().slice(0, 10)}.geojson`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
