import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import ExcelJS from 'exceljs';
import fetch from 'node-fetch';

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  // Excel sheet names: max 31 chars, cannot contain \ / ? * [ ] :
  let clean = (raw || 'Position')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) clean = 'Position';
  clean = clean.slice(0, 28);

  let candidate = clean;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function getColumnLetter(colNum: number): string {
  let letter = '';
  let n = colNum;
  while (n > 0) {
    const mod = (n - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '60mb' }));

  // 1. NASA POWER API Proxy
  app.get('/api/nasa-power', async (req, res) => {
    try {
      const targetUrl = req.query.url as string;
      if (!targetUrl || !targetUrl.startsWith('https://power.larc.nasa.gov/api')) {
        return res.status(400).json({ error: 'Invalid NASA POWER target URL' });
      }

      const response = await fetch(targetUrl);
      if (!response.ok) {
        return res.status(response.status).json({ error: `NASA POWER API error (${response.status}): ${response.statusText}` });
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await response.json();
        return res.json(json);
      }
      const text = await response.text();
      return res.send(text);
    } catch (e: any) {
      console.error('NASA Proxy Error:', e);
      res.status(500).json({ error: e.message || 'Failed to fetch from NASA POWER' });
    }
  });

  // 2. Geocoding Proxy (OpenStreetMap Nominatim)
  app.get('/api/geocode', async (req, res) => {
    try {
      const q = (req.query.q as string || '').trim();
      if (!q || q.length < 2) {
        return res.json([]);
      }
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'OCAT-OpenClimateAnalysisToolkit/1.0',
          Accept: 'application/json',
        },
      });
      if (!response.ok) {
        return res.status(response.status).json({ error: 'Geocoding search failed' });
      }
      const data = await response.json();
      return res.json(data);
    } catch (e: any) {
      console.error('Geocode Error:', e);
      res.status(500).json({ error: 'Geocoding error' });
    }
  });

  // 3. Multi-Sheet Excel (.xlsx) Export with Embedded Ombrothermic Diagrams
  app.post('/api/export-excel', async (req, res) => {
    try {
      const { lang = 'fr', options = {}, datasets = [] } = req.body;
      if (!Array.isArray(datasets) || datasets.length === 0) {
        return res.status(400).json({ error: 'No datasets provided for Excel export' });
      }

      const isFr = lang === 'fr';
      const months = isFr
        ? ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
        : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

      const wb = new ExcelJS.Workbook();
      wb.creator = 'OCAT — Open Climate Analysis Toolkit';
      wb.created = new Date();

      const usedSheetNames = new Set<string>();

      const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      const subHeaderFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      const accentHeaderFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB91C1C' } };
      const zebraFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      const dryFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      const summaryFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };

      const thinBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      // --- SHEET 1: SYNTHÈSE / SUMMARY ---
      if (options.includeSummary !== false) {
        const summaryName = sanitizeSheetName(isFr ? 'Synthèse' : 'Summary', usedSheetNames);
        const ws = wb.addWorksheet(summaryName, { views: [{ state: 'frozen', ySplit: 4 }] });

        // Collect all unique variables across all datasets
        const allVarMetaMap = new Map<string, { id: string; label: string; unit: string }>();
        datasets.forEach((ds: any) => {
          (ds.variableMeta || []).forEach((vm: any) => {
            if (!allVarMetaMap.has(vm.id)) allVarMetaMap.set(vm.id, vm);
          });
        });
        const extraVars = Array.from(allVarMetaMap.values()).filter((v) => v.id !== 'T2M' && v.id !== 'PRECTOTCORR');

        const baseHeaders = isFr
          ? [
              'Position',
              'Type',
              'Latitude',
              'Longitude',
              'Hémisphère',
              'Période',
              'Code Köppen',
              'Climat Köppen',
              'Tann (°C)',
              'Tmin (°C)',
              'Tmax (°C)',
              'Amplitude (°C)',
              'Pann (mm)',
              'P Été (mm)',
              'P Hiver (mm)',
              'Seuil Pth (mm)',
              'De Martonne',
              'Aridité',
              'Mois secs (P<2T)',
              'ETP annuelle (mm)',
              'Bilan hydrique (mm)',
              'GDD 10°C',
              'Tendance T (°C/déc.)',
              'Tendance P (mm/déc.)',
            ]
          : [
              'Position',
              'Type',
              'Latitude',
              'Longitude',
              'Hemisphere',
              'Period',
              'Köppen Code',
              'Köppen Climate',
              'Tann (°C)',
              'Tmin (°C)',
              'Tmax (°C)',
              'Range (°C)',
              'Pann (mm)',
              'Summer P (mm)',
              'Winter P (mm)',
              'Threshold Pth (mm)',
              'De Martonne',
              'Aridity',
              'Dry Months (P<2T)',
              'Annual PET (mm)',
              'Water Balance (mm)',
              'Annual GDD10',
              'Temp Trend (°C/dec)',
              'Precip Trend (mm/dec)',
            ];

        const allHeaders = [
          ...baseHeaders,
          ...extraVars.map((v) => `${v.id} (${isFr ? 'moy.' : 'avg'} ${v.unit})`),
        ];

        // Title Banner
        ws.mergeCells(1, 1, 1, allHeaders.length);
        const titleCell = ws.getCell(1, 1);
        titleCell.value = isFr
          ? 'OCAT — Synthèse Climatologique Comparative (Données NASA POWER)'
          : 'OCAT — Comparative Climatological Summary (NASA POWER Data)';
        titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
        titleCell.fill = headerFill;
        titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(1).height = 30;

        ws.mergeCells(2, 1, 2, allHeaders.length);
        const subCell = ws.getCell(2, 1);
        subCell.value = isFr
          ? `Généré le ${new Date().toLocaleDateString('fr-FR')} · ${datasets.length} position(s) · Granularité des tableaux : ${options.granularity || 'daily'}`
          : `Generated on ${new Date().toLocaleDateString('en-US')} · ${datasets.length} position(s) · Table granularity: ${options.granularity || 'daily'}`;
        subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
        subCell.fill = summaryFill;
        ws.getRow(2).height = 20;

        // Header Row (Row 4)
        const hRow = ws.getRow(4);
        allHeaders.forEach((h, i) => {
          const cell = hRow.getCell(i + 1);
          cell.value = h;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = subHeaderFill;
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          cell.border = thinBorder;
        });
        hRow.height = 28;

        // Data Rows
        datasets.forEach((ds: any, idx: number) => {
          const d = ds.diagnostics || {};
          const rowVals = [
            ds.name,
            ds.isPolygon ? (isFr ? 'Polygone (Régional)' : 'Polygon (Regional)') : 'Point',
            Number(ds.lat?.toFixed(4) ?? 0),
            Number(ds.lng?.toFixed(4) ?? 0),
            d.hemisphere || (ds.lat >= 0 ? 'N' : 'S'),
            `${ds.startDate} → ${ds.endDate}`,
            d.koppenCode || 'N/A',
            d.koppenName || '—',
            d.tAnn ?? null,
            d.tMin ?? null,
            d.tMax ?? null,
            d.tempRange ?? null,
            d.pAnn ?? null,
            d.pSummer ?? null,
            d.pWinter ?? null,
            d.pThreshold ?? null,
            d.deMartonneIndex ?? null,
            d.deMartonneLabel || '—',
            d.dryMonthsCount ?? null,
            d.annualEtp ?? null,
            d.annualWaterBalance ?? null,
            d.gdd10Annual ?? null,
            d.tempSlopeDecade ?? null,
            d.precSlopeDecade ?? null,
            ...extraVars.map((v) => d.variableSummaries?.[v.id]?.mean ?? null),
          ];

          const r = ws.getRow(5 + idx);
          rowVals.forEach((val, colIdx) => {
            const cell = r.getCell(colIdx + 1);
            cell.value = val;
            cell.font = { name: 'Calibri', size: 10, bold: colIdx === 0 || colIdx === 6 };
            cell.border = thinBorder;
            if (idx % 2 === 1) cell.fill = zebraFill;
            if (typeof val === 'number') {
              cell.alignment = { horizontal: 'right', vertical: 'middle' };
              cell.numFmt = colIdx === 2 || colIdx === 3 ? '0.0000' : '0.00';
            } else {
              cell.alignment = { horizontal: colIdx === 6 || colIdx === 4 ? 'center' : 'left', vertical: 'middle' };
            }
          });
          r.height = 22;
        });

        ws.autoFilter = {
          from: { row: 4, column: 1 },
          to: { row: 4 + datasets.length, column: allHeaders.length },
        };

        ws.columns.forEach((col, i) => {
          col.width = i === 0 ? 24 : i === 5 ? 24 : i === 7 ? 28 : 15;
        });
      }

      // --- SHEETS 2..N: ONE DEDICATED SHEET PER POSITION ---
      datasets.forEach((ds: any) => {
        const sheetName = sanitizeSheetName(ds.name, usedSheetNames);
        const ws = wb.addWorksheet(sheetName);
        const d = ds.diagnostics;
        const varMeta: { id: string; label: string; unit: string; defaultAgg: string }[] = ds.variableMeta || [];

        const totalCols = Math.max(12, varMeta.length + 2);

        // Title Row
        ws.mergeCells(1, 1, 1, totalCols);
        const tCell = ws.getCell(1, 1);
        tCell.value = `${ds.name} — ${isFr ? 'Fiche Climatologique & Données NASA POWER' : 'Climatological Sheet & NASA POWER Data'}`;
        tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
        tCell.fill = headerFill;
        tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(1).height = 28;

        // Metadata strip
        ws.mergeCells(2, 1, 2, totalCols);
        const mCell = ws.getCell(2, 1);
        mCell.value = `${isFr ? 'Coordonnées' : 'Coordinates'}: ${Number(ds.lat).toFixed(4)}°, ${Number(ds.lng).toFixed(4)}°  ·  ${
          ds.isPolygon ? (isFr ? 'Agrégation régionale (polygone)' : 'Regional polygon') : 'Point'
        }  ·  ${isFr ? 'Période' : 'Period'}: ${ds.startDate} → ${ds.endDate}${
          d ? `  ·  Köppen-Geiger: ${d.koppenCode} (${d.koppenName})` : ''
        }`;
        mCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
        mCell.fill = summaryFill;
        mCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(2).height = 22;

        let nextRow = 4;

        // --- SECTION A: DIAGNOSTICS (Left: Cols A-D) + EMBEDDED OMBROTHERMIC DIAGRAM (Right: Cols F-N) ---
        const diagStartRow = nextRow;

        if (options.includeDiagnostics !== false && d) {
          ws.mergeCells(diagStartRow, 1, diagStartRow, 4);
          const secA = ws.getCell(diagStartRow, 1);
          secA.value = isFr ? '1. Diagnostics Climatiques & Indicateurs Calculés' : '1. Climate Diagnostics & Computed Indices';
          secA.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
          secA.fill = accentHeaderFill;
          secA.alignment = { vertical: 'middle', indent: 1 };
          ws.getRow(diagStartRow).height = 24;

          const diagHeaders = isFr ? ['Indicateur', 'Valeur', 'Unité', 'Interprétation / Détail'] : ['Indicator', 'Value', 'Unit', 'Interpretation / Detail'];
          const dhRow = ws.getRow(diagStartRow + 1);
          diagHeaders.forEach((h, i) => {
            const c = dhRow.getCell(i + 1);
            c.value = h;
            c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            c.fill = subHeaderFill;
            c.border = thinBorder;
            c.alignment = { horizontal: i === 1 ? 'right' : 'left', vertical: 'middle' };
          });
          dhRow.height = 22;

          const diagRows: [string, string | number, string, string][] = isFr
            ? [
                ['Classification Köppen-Geiger', d.koppenCode, 'Code', `${d.koppenName} — ${d.koppenDesc}`],
                ['Température moyenne annuelle (Tann)', d.tAnn, '°C', `Min: ${d.tMin}°C · Max: ${d.tMax}°C · Ampl.: ${d.tempRange}°C`],
                ['Précipitations annuelles (Pann)', d.pAnn, 'mm/an', `Été: ${d.pSummer} mm · Hiver: ${d.pWinter} mm`],
                ['Seuil d’aridité Köppen (Pth)', d.pThreshold, 'mm', `Hémisphère ${d.hemisphere}`],
                ['Indice d’aridité De Martonne', d.deMartonneIndex, 'I = P/(T+10)', d.deMartonneLabel],
                ['Mois secs Gaussen (P < 2T)', d.dryMonthsCount, 'mois/an', d.dryMonthNames],
                ['Évapotranspiration (ETP Thornthwaite)', d.annualEtp, 'mm/an', `Bilan hydrique (P - ETP): ${d.annualWaterBalance} mm`],
                ['Degrés-Jours de Croissance (GDD10)', d.gdd10Annual, '°C·j/an', `Jours pluvieux ≥1mm: ${d.rainyDaysPerYear}/an`],
                ['Jours extrêmes (≥35°C / ≤0°C)', `${d.hotDaysPerYear} / ${d.frostDaysPerYear}`, 'j/an', 'Moyenne annuelle sur la période'],
                ['Tendance Température (OLS)', d.tempSlopeDecade !== null ? d.tempSlopeDecade : 'N/A', '°C/déc.', d.tempR2 !== null ? `R² = ${d.tempR2}` : 'Série < 2 ans'],
                ['Tendance Précipitations (OLS)', d.precSlopeDecade !== null ? d.precSlopeDecade : 'N/A', 'mm/déc.', 'Régression linéaire annuelle'],
              ]
            : [
                ['Köppen-Geiger Classification', d.koppenCode, 'Code', `${d.koppenName} — ${d.koppenDesc}`],
                ['Annual Mean Temperature (Tann)', d.tAnn, '°C', `Min: ${d.tMin}°C · Max: ${d.tMax}°C · Range: ${d.tempRange}°C`],
                ['Annual Precipitation (Pann)', d.pAnn, 'mm/yr', `Summer: ${d.pSummer} mm · Winter: ${d.pWinter} mm`],
                ['Köppen Aridity Threshold (Pth)', d.pThreshold, 'mm', `${d.hemisphere} Hemisphere`],
                ['De Martonne Aridity Index', d.deMartonneIndex, 'I = P/(T+10)', d.deMartonneLabel],
                ['Gaussen Dry Months (P < 2T)', d.dryMonthsCount, 'mos/yr', d.dryMonthNames],
                ['Thornthwaite PET', d.annualEtp, 'mm/yr', `Water balance (P - PET): ${d.annualWaterBalance} mm`],
                ['Growing Degree Days (GDD10)', d.gdd10Annual, '°C·d/yr', `Rainy days ≥1mm: ${d.rainyDaysPerYear}/yr`],
                ['Extreme Days (≥35°C / ≤0°C)', `${d.hotDaysPerYear} / ${d.frostDaysPerYear}`, 'd/yr', 'Annual average over period'],
                ['Temperature Trend (OLS)', d.tempSlopeDecade !== null ? d.tempSlopeDecade : 'N/A', '°C/dec', d.tempR2 !== null ? `R² = ${d.tempR2}` : 'Series < 2 yrs'],
                ['Precipitation Trend (OLS)', d.precSlopeDecade !== null ? d.precSlopeDecade : 'N/A', 'mm/dec', 'Annual linear regression'],
              ];

          diagRows.forEach((item, rIdx) => {
            const row = ws.getRow(diagStartRow + 2 + rIdx);
            item.forEach((v, cIdx) => {
              const cell = row.getCell(cIdx + 1);
              cell.value = v;
              cell.font = { name: 'Calibri', size: 10, bold: cIdx === 0 || (rIdx === 0 && cIdx === 1) };
              cell.border = thinBorder;
              if (rIdx % 2 === 1) cell.fill = zebraFill;
              if (typeof v === 'number') {
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
                cell.numFmt = '0.00';
              } else {
                cell.alignment = { horizontal: cIdx === 2 ? 'center' : 'left', vertical: 'middle' };
              }
            });
            row.height = 20;
          });

          nextRow = diagStartRow + 2 + diagRows.length + 2;
        }

        // Embed high-DPI Ombrothermic Diagram on the right side of Diagnostics (or top if diagnostics off)
        if (options.includeOmbroChart !== false && ds.ombroImageBase64) {
          const base64Clean = ds.ombroImageBase64.replace(/^data:image\/png;base64,/, '');
          const imgId = wb.addImage({
            base64: base64Clean,
            extension: 'png',
          });

          const chartStartCol = options.includeDiagnostics !== false && d ? 5 : 0; // Col F (0-indexed 5)
          ws.addImage(imgId, {
            tl: { col: chartStartCol, row: diagStartRow - 1 },
            ext: { width: 650, height: 348 },
          });

          // Ensure enough vertical rows so the next table never overlaps the diagram
          const chartBottomRow = diagStartRow + 19;
          if (nextRow < chartBottomRow) nextRow = chartBottomRow;
        }

        // --- SECTION B: MONTHLY NORMALS (Jan–Dec) WITH ALL PARAMETERS IN COLUMNS ---
        if (options.includeNormals !== false && d && Array.isArray(d.monthlyNormals)) {
          const extraNormalVars = varMeta.filter((v) => v.id !== 'T2M' && v.id !== 'PRECTOTCORR');
          const normalHeaders = [
            isFr ? 'Mois' : 'Month',
            'T2M (°C)',
            'PRECTOTCORR (mm)',
            '2×T (Gaussen)',
            isFr ? 'Régime' : 'Regime',
            'ETP (mm)',
            isFr ? 'Bilan P−ETP (mm)' : 'Balance P−PET (mm)',
            ...extraNormalVars.map((v) => `${v.id} (${v.unit})`),
          ];

          ws.mergeCells(nextRow, 1, nextRow, normalHeaders.length);
          const secB = ws.getCell(nextRow, 1);
          secB.value = isFr ? '2. Normales Climatiques Mensuelles (Janvier – Décembre)' : '2. Monthly Climate Normals (January – December)';
          secB.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
          secB.fill = headerFill;
          secB.alignment = { vertical: 'middle', indent: 1 };
          ws.getRow(nextRow).height = 24;

          const nhRow = ws.getRow(nextRow + 1);
          normalHeaders.forEach((h, i) => {
            const c = nhRow.getCell(i + 1);
            c.value = h;
            c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            c.fill = subHeaderFill;
            c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            c.border = thinBorder;
          });
          nhRow.height = 24;

          const firstNormalRow = nextRow + 2;
          d.monthlyNormals.forEach((m: any, mIdx: number) => {
            const r = ws.getRow(firstNormalRow + mIdx);
            const vals = [
              months[mIdx],
              m.temp,
              m.prec,
              m.twoT,
              m.isDry ? (isFr ? 'Sec (P<2T)' : 'Dry (P<2T)') : (isFr ? 'Humide' : 'Humid'),
              m.etp,
              m.waterBalance,
              ...extraNormalVars.map((v) => m.variables?.[v.id] ?? null),
            ];
            vals.forEach((v, cIdx) => {
              const cell = r.getCell(cIdx + 1);
              cell.value = v;
              cell.font = { name: 'Calibri', size: 10, bold: cIdx === 0 };
              cell.border = thinBorder;
              if (m.isDry && cIdx === 4) {
                cell.fill = dryFill;
                cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
              } else if (mIdx % 2 === 1) {
                cell.fill = zebraFill;
              }
              if (typeof v === 'number') {
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
                cell.numFmt = '0.00';
              } else {
                cell.alignment = { horizontal: cIdx === 4 ? 'center' : 'left', vertical: 'middle' };
              }
            });
            r.height = 20;
          });

          // Excel formula summary row for normals
          const lastNormalRow = firstNormalRow + 11;
          const sumRow = ws.getRow(lastNormalRow + 1);
          sumRow.getCell(1).value = isFr ? 'Annuel (Moy. / Somme)' : 'Annual (Avg / Sum)';
          sumRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true };
          sumRow.getCell(1).fill = summaryFill;
          sumRow.getCell(1).border = thinBorder;

          normalHeaders.forEach((_, cIdx) => {
            if (cIdx === 0) return;
            const cell = sumRow.getCell(cIdx + 1);
            cell.fill = summaryFill;
            cell.font = { name: 'Calibri', size: 10, bold: true };
            cell.border = thinBorder;
            const colL = getColumnLetter(cIdx + 1);
            if (cIdx === 4) {
              cell.value = `${d.dryMonthsCount} ${isFr ? 'mois secs' : 'dry mos'}`;
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (cIdx === 2 || cIdx === 5 || cIdx === 6) {
              cell.value = { formula: `SUM(${colL}${firstNormalRow}:${colL}${lastNormalRow})` };
              cell.numFmt = '0.0';
              cell.alignment = { horizontal: 'right', vertical: 'middle' };
            } else {
              cell.value = { formula: `AVERAGE(${colL}${firstNormalRow}:${colL}${lastNormalRow})` };
              cell.numFmt = '0.00';
              cell.alignment = { horizontal: 'right', vertical: 'middle' };
            }
          });
          sumRow.height = 22;

          nextRow = lastNormalRow + 3;
        }

        // --- SECTION C: FULL EXTRACTED DATA TABLE (DATE + EVERY CHOSEN PARAMETER IN COLUMNS) ---
        const granLabel =
          options.granularity === 'monthly'
            ? isFr ? 'Mensuelles' : 'Monthly'
            : options.granularity === 'yearly'
            ? isFr ? 'Annuelles' : 'Yearly'
            : isFr ? 'Journalières' : 'Daily';

        const dataHeaders = [
          'Date',
          ...varMeta.map((v) => `${v.id} — ${v.label} (${v.unit})`),
        ];

        ws.mergeCells(nextRow, 1, nextRow, dataHeaders.length);
        const secC = ws.getCell(nextRow, 1);
        secC.value = isFr
          ? `3. Tableau des Données ${granLabel} — Tous les Paramètres Choisis`
          : `3. ${granLabel} Data Table — All Selected Parameters`;
        secC.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        secC.fill = headerFill;
        secC.alignment = { vertical: 'middle', indent: 1 };
        ws.getRow(nextRow).height = 24;

        const dataHeaderRowIdx = nextRow + 1;
        const dh = ws.getRow(dataHeaderRowIdx);
        dataHeaders.forEach((h, i) => {
          const cell = dh.getCell(i + 1);
          cell.value = h;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = subHeaderFill;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.border = thinBorder;
        });
        dh.height = 28;

        const tableDates: string[] = ds.tableDates || [];
        const seriesByVar: Record<string, (number | null)[]> = ds.seriesByVar || {};
        const dataFirstRow = dataHeaderRowIdx + 1;

        tableDates.forEach((dt, rIdx) => {
          const row = ws.getRow(dataFirstRow + rIdx);
          const dateCell = row.getCell(1);
          dateCell.value = dt;
          dateCell.font = { name: 'Calibri', size: 10 };
          dateCell.alignment = { horizontal: 'center', vertical: 'middle' };
          dateCell.border = thinBorder;
          if (rIdx % 2 === 1) dateCell.fill = zebraFill;

          varMeta.forEach((vm, vIdx) => {
            const val = seriesByVar[vm.id]?.[rIdx] ?? null;
            const cell = row.getCell(vIdx + 2);
            cell.value = val;
            cell.font = { name: 'Calibri', size: 10 };
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = '0.00';
            cell.border = thinBorder;
            if (rIdx % 2 === 1) cell.fill = zebraFill;
          });
        });

        // Summary Formula Rows at the bottom of data table (Average, Min, Max, Sum)
        if (tableDates.length > 0) {
          const dataLastRow = dataFirstRow + tableDates.length - 1;
          const formulaSpecs: { label: string; fn: string }[] = [
            { label: isFr ? 'Moyenne' : 'Average', fn: 'AVERAGE' },
            { label: 'Min', fn: 'MIN' },
            { label: 'Max', fn: 'MAX' },
            { label: isFr ? 'Somme' : 'Sum', fn: 'SUM' },
          ];

          formulaSpecs.forEach((spec, fIdx) => {
            const fRow = ws.getRow(dataLastRow + 1 + fIdx);
            const lblCell = fRow.getCell(1);
            lblCell.value = spec.label;
            lblCell.font = { name: 'Calibri', size: 10, bold: true };
            lblCell.fill = summaryFill;
            lblCell.border = thinBorder;

            varMeta.forEach((_, vIdx) => {
              const colL = getColumnLetter(vIdx + 2);
              const cell = fRow.getCell(vIdx + 2);
              cell.value = { formula: `${spec.fn}(${colL}${dataFirstRow}:${colL}${dataLastRow})` };
              cell.font = { name: 'Calibri', size: 10, bold: true };
              cell.fill = summaryFill;
              cell.numFmt = '0.00';
              cell.alignment = { horizontal: 'right', vertical: 'middle' };
              cell.border = thinBorder;
            });
            fRow.height = 20;
          });
        }

        // Column widths
        ws.getColumn(1).width = 34;
        ws.getColumn(2).width = 18;
        ws.getColumn(3).width = 18;
        ws.getColumn(4).width = 38;
        for (let c = 5; c <= Math.max(totalCols, dataHeaders.length); c++) {
          ws.getColumn(c).width = 20;
        }
      });

      const buffer = await wb.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="OCAT_Climat.xlsx"');
      res.send(Buffer.from(buffer));
    } catch (e: any) {
      console.error('Excel Export Error:', e);
      res.status(500).json({ error: e.message || 'Failed to generate Excel workbook' });
    }
  });

  // 4. Gemini AI Report Generation (using latest @google/genai guidelines)
  app.post('/api/generate-report', async (req, res) => {
    try {
      const { climaticData, prompt, lang = 'fr', template = 'general' } = req.body;

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'API_KEY_INVALID: GEMINI_API_KEY is not configured.' });
      }

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const templateGuidance: Record<string, string> = {
        general:
          lang === 'fr'
            ? 'Rédige une synthèse climatologique scientifique complète : résumé exécutif, classification Köppen-Geiger détaillée, régime thermique et pluviométrique, saisonnalité (saison sèche Gaussen), bilan hydrique (ETP Thornthwaite), tendances linéaires et recommandations.'
            : 'Write a comprehensive climatological synthesis: executive summary, Köppen-Geiger classification, thermal and rainfall regimes, seasonality (Gaussen dry season), water balance (Thornthwaite PET), linear trends, and recommendations.',
        agro:
          lang === 'fr'
            ? 'Concentre l’analyse sur l’agroclimatologie : degrés-jours de croissance (GDD10), besoins en irrigation (bilan P − ETP), durée et intensité de la saison sèche, risques thermiques (jours ≥35°C ou gel), et cultures adaptées.'
            : 'Focus on agroclimatology: Growing Degree Days (GDD10), irrigation needs (P − PET balance), dry season length, thermal stress (days ≥35°C or frost), and suitable crops.',
        water:
          lang === 'fr'
            ? 'Concentre l’analyse sur les ressources en eau et la sécheresse : indice d’aridité De Martonne, seuil Pth, déficit hydrique mensuel, variabilité interannuelle des pluies et stratégies de gestion de l’eau.'
            : 'Focus on water resources and drought: De Martonne aridity index, Pth threshold, monthly water deficit, rainfall variability, and water management strategies.',
        change:
          lang === 'fr'
            ? 'Concentre l’analyse sur l’évolution climatique et les tendances : pentes de réchauffement (°C/décennie), évolution pluviométrique (mm/décennie), qualité statistique (R²), extrêmes observés et trajectoires futures.'
            : 'Focus on climate change and trends: warming slopes (°C/decade), precipitation shifts (mm/decade), statistical fit (R²), observed extremes, and future trajectories.',
      };

      const systemInstruction =
        lang === 'fr'
          ? `Tu es un climatologue chercheur rédigeant un rapport scientifique rigoureux à partir de données satellitaires NASA POWER.
Réponds EXCLUSIVEMENT en français, en Markdown structuré avec des titres hiérarchiques (##, ###), des tableaux Markdown synthétiques si utile, et des valeurs chiffrées exactes tirées des données fournies.
Ne fabrique aucune donnée absente du JSON fourni.`
          : `You are a senior climatologist writing a rigorous scientific report based on NASA POWER satellite meteorological data.
Respond EXCLUSIVELY in English, using structured Markdown with clean headings (##, ###), concise Markdown tables where helpful, and exact quantitative values from the provided data.
Never invent figures not present in the provided JSON.`;

      const userText = `Analysis Focus: ${templateGuidance[template] || templateGuidance.general}
${prompt ? `\nSpecific User Request: ${prompt}` : ''}

Computed Climatological Data & Diagnostics (NASA POWER):
${JSON.stringify(climaticData, null, 2)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userText,
        config: {
          systemInstruction,
        },
      });

      res.json({ result: response.text });
    } catch (e: any) {
      console.error('Gemini Report Error:', e);
      res.status(500).json({ error: e.message || 'Failed to generate report' });
    }
  });

  // Vite middleware for development / static serving for production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
