import React, { useMemo, useRef, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { CLIMATE_VARIABLES } from '../services/nasaPower';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Brush,
  ReferenceLine,
  Cell,
} from 'recharts';
import {
  AggregationUnit,
  AggregationType,
  aggregateData,
  computeClimateDiagnostics,
  ClimateDiagnostics,
} from '../lib/climateUtils';
import { MONTHS_SHORT, UI_TEXT } from '../lib/i18n';
import { renderOmbrothermicCanvasPng, exportMultiVariableCSV } from '../lib/exportUtils';
import * as htmlToImage from 'html-to-image';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Trash2,
  MapPin,
  Droplets,
  Thermometer,
  BarChart3,
  Table2,
  Activity,
} from 'lucide-react';

interface ChartViewerProps {
  onGoToMap?: () => void;
  compactForPrint?: boolean;
}

export function ChartViewer({ onGoToMap, compactForPrint = false }: ChartViewerProps) {
  const datasets = useAppStore((s) => s.datasets);
  const removeDataset = useAppStore((s) => s.removeDataset);
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const pushToast = useAppStore((s) => s.pushToast);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const t = UI_TEXT[lang];

  const [activeVar, setActiveVar] = useState<string>('T2M');
  const [aggUnit, setAggUnit] = useState<AggregationUnit>('monthly');
  const [aggType, setAggType] = useState<AggregationType>('mean');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [chartType, setChartType] = useState<'line' | 'bar' | 'area'>('line');
  const [viewMode, setViewMode] = useState<'standard' | 'ombro' | 'water' | 'matrix'>(
    compactForPrint ? 'ombro' : 'standard'
  );

  const chartContainerRef = useRef<HTMLDivElement>(null);

  const diagnosticsById = useMemo(() => {
    const map: Record<string, ClimateDiagnostics | null> = {};
    datasets.forEach((ds) => {
      if (ds.fetchedData && !ds.isLoading) {
        map[ds.id] = computeClimateDiagnostics(ds.fetchedData.time, ds.fetchedData.variables, ds.location.lat);
      } else {
        map[ds.id] = null;
      }
    });
    return map;
  }, [datasets]);

  const availableVars = useMemo(() => {
    const ids = new Set<string>();
    datasets.forEach((ds) => {
      if (ds.fetchedData) {
        Object.keys(ds.fetchedData.variables).forEach((k) => ids.add(k));
      } else {
        ds.variables.forEach((k) => ids.add(k));
      }
    });
    if (ids.size === 0) return CLIMATE_VARIABLES;
    return CLIMATE_VARIABLES.filter((v) => ids.has(v.id));
  }, [datasets]);

  const chartData = useMemo(() => {
    const merged: Record<string, any> = {};
    datasets.forEach((ds) => {
      if (!ds.fetchedData || ds.isLoading) return;
      const dataVar = ds.fetchedData.variables[activeVar];
      if (!dataVar) return;

      const aggregated = aggregateData(ds.fetchedData.time, dataVar, aggUnit, aggType, filterMonth);
      aggregated.forEach((item) => {
        if (!merged[item.date]) merged[item.date] = { date: item.date };
        merged[item.date][ds.id] = item.value !== null ? Number(item.value.toFixed(2)) : null;
      });
    });

    return Object.values(merged).sort((a, b) => a.date.localeCompare(b.date));
  }, [datasets, activeVar, aggUnit, aggType, filterMonth]);

  const handleExportChartPng = async () => {
    if (!chartContainerRef.current) return;
    try {
      const dataUrl = await htmlToImage.toPng(chartContainerRef.current, {
        backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
        pixelRatio: 2,
      });
      const link = document.createElement('a');
      link.download = `OCAT_Graphique_${activeVar}_${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
      pushToast('success', lang === 'fr' ? 'Graphique exporté en PNG HD.' : 'Chart exported as HD PNG.');
    } catch (err) {
      console.error(err);
      pushToast('error', lang === 'fr' ? 'Impossible d’exporter le graphique.' : 'Failed to export chart.');
    }
  };

  const handleDownloadOmbroPng = (dsName: string, period: string, diag: ClimateDiagnostics) => {
    const dataUrl = renderOmbrothermicCanvasPng(dsName, period, diag, lang);
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `Ombrothermique_${dsName.replace(/[^a-z0-9]/gi, '_')}.png`;
    a.click();
    pushToast('success', lang === 'fr' ? `Diagramme de ${dsName} téléchargé (PNG HD).` : `Downloaded ${dsName} diagram (HD PNG).`);
  };

  if (datasets.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center max-w-xl mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
          <MapPin className="w-6 h-6 text-slate-400" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.noDatasets}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{t.noDatasetsDesc}</p>
        {onGoToMap && (
          <button
            type="button"
            onClick={onGoToMap}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-md transition-colors"
          >
            {t.goToMap}
          </button>
        )}
      </div>
    );
  }

  const variableInfo = CLIMATE_VARIABLES.find((v) => v.id === activeVar);
  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '6px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const readyDatasets = datasets.filter((ds) => diagnosticsById[ds.id]);

  // Global KPI summary across loaded positions
  const avgTann =
    readyDatasets.length > 0
      ? readyDatasets.reduce((acc, ds) => acc + (diagnosticsById[ds.id]?.tAnn || 0), 0) / readyDatasets.length
      : null;
  const avgPann =
    readyDatasets.length > 0
      ? readyDatasets.reduce((acc, ds) => acc + (diagnosticsById[ds.id]?.pAnn || 0), 0) / readyDatasets.length
      : null;
  const avgDry =
    readyDatasets.length > 0
      ? readyDatasets.reduce((acc, ds) => acc + (diagnosticsById[ds.id]?.dryMonthsCount || 0), 0) / readyDatasets.length
      : null;
  const avgWb =
    readyDatasets.length > 0
      ? readyDatasets.reduce((acc, ds) => acc + (diagnosticsById[ds.id]?.annualWaterBalance || 0), 0) / readyDatasets.length
      : null;

  return (
    <div className="space-y-6">
      {/* Top 4-column KPI summary strip */}
      {!compactForPrint && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Température moyenne (Tann)' : 'Mean Annual Temp (Tann)'}
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {avgTann !== null ? avgTann.toFixed(1) : '—'}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">°C</span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {readyDatasets.length}/{datasets.length} {lang === 'fr' ? 'position(s)' : 'position(s)'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Précipitations annuelles (Pann)' : 'Annual Precipitation (Pann)'}
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {avgPann !== null ? Math.round(avgPann) : '—'}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">mm/an</span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Cumul moyen interannuel' : 'Interannual mean total'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Bilan hydrique (P − ETP)' : 'Water Balance (P − PET)'}
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span
                className={`text-2xl font-mono font-semibold tabular-nums ${
                  avgWb !== null && avgWb < 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {avgWb !== null ? `${avgWb >= 0 ? '+' : ''}${Math.round(avgWb)}` : '—'}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">mm/an</span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Modèle Thornthwaite' : 'Thornthwaite PET model'}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Saison sèche Gaussen (P < 2T)' : 'Gaussen Dry Season (P < 2T)'}
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {avgDry !== null ? avgDry.toFixed(1) : '—'}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">/ 12 {lang === 'fr' ? 'mois' : 'mos'}</span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {lang === 'fr' ? 'Moyenne des positions' : 'Across loaded positions'}
            </div>
          </div>
        </div>
      )}

      {/* Main Analysis Workspace Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {/* Toolbar */}
        {!compactForPrint && (
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-md overflow-x-auto">
              {[
                { id: 'standard', label: t.viewStandard, icon: Activity },
                { id: 'ombro', label: t.viewOmbro, icon: Thermometer },
                { id: 'water', label: t.viewWater, icon: Droplets },
                { id: 'matrix', label: t.viewMatrix, icon: Table2 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = viewMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewMode(tab.id as any)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {viewMode !== 'matrix' && (
                <button
                  type="button"
                  onClick={handleExportChartPng}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  PNG
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  exportMultiVariableCSV(datasets, aggUnit === 'daily' ? 'daily' : aggUnit === 'yearly' ? 'yearly' : 'monthly', lang);
                  pushToast('success', lang === 'fr' ? 'Export CSV multi-variables téléchargé.' : 'Multi-variable CSV exported.');
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-700 hover:bg-emerald-800 text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
            </div>
          </div>
        )}

        {/* View Content */}
        <div className="p-5" ref={chartContainerRef}>
          {/* 1. STANDARD TIME SERIES */}
          {viewMode === 'standard' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    value={activeVar}
                    onChange={(e) => {
                      setActiveVar(e.target.value);
                      const vari = CLIMATE_VARIABLES.find((v) => v.id === e.target.value);
                      if (vari?.defaultAgg) setAggType(vari.defaultAgg);
                    }}
                  >
                    {availableVars.map((v) => (
                      <option key={v.id} value={v.id}>
                        {lang === 'fr' ? v.labelFr : v.label} ({v.id} · {v.unit})
                      </option>
                    ))}
                  </select>

                  <select
                    className="border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    value={aggUnit}
                    onChange={(e) => setAggUnit(e.target.value as AggregationUnit)}
                  >
                    <option value="daily">{lang === 'fr' ? 'Journalier' : 'Daily'}</option>
                    <option value="monthly">{lang === 'fr' ? 'Mensuel' : 'Monthly'}</option>
                    <option value="yearly">{lang === 'fr' ? 'Annuel' : 'Yearly'}</option>
                    <option value="month-of-year">
                      {lang === 'fr' ? 'Mois de l’année (Climatologie)' : 'Month-of-Year (Climatology)'}
                    </option>
                  </select>

                  <select
                    className="border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    value={aggType}
                    onChange={(e) => setAggType(e.target.value as AggregationType)}
                  >
                    <option value="mean">{lang === 'fr' ? 'Moyenne' : 'Mean'}</option>
                    <option value="sum">{lang === 'fr' ? 'Somme' : 'Sum'}</option>
                    <option value="median">{lang === 'fr' ? 'Médiane' : 'Median'}</option>
                    <option value="max">Max</option>
                    <option value="min">Min</option>
                  </select>

                  <select
                    className="border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                  >
                    <option value="all">{lang === 'fr' ? 'Tous les mois' : 'All Months'}</option>
                    {MONTHS_SHORT[lang].map((m, i) => {
                      const val = (i + 1).toString().padStart(2, '0');
                      return (
                        <option key={val} value={val}>
                          {lang === 'fr' ? `Mois : ${m}` : `Filter: ${m}`}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(['line', 'bar', 'area'] as const).map((ct) => (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => setChartType(ct)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        chartType === ct
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {ct === 'line' ? (lang === 'fr' ? 'Courbe' : 'Line') : ct === 'bar' ? (lang === 'fr' ? 'Barres' : 'Bars') : (lang === 'fr' ? 'Aire' : 'Area')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[460px] w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  {chartType === 'bar' ? (
                    <BarChart data={chartData} margin={{ top: 10, right: 24, left: 8, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} tickMargin={8} minTickGap={24} />
                      <YAxis
                        tick={{ fontSize: 11, fill: tickColor }}
                        label={{ value: variableInfo?.unit || '', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: tickColor, fontSize: 11 } }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ paddingTop: '12px', fontSize: '12px' }} />
                      {datasets.map((ds) => (
                        <Bar key={ds.id} dataKey={ds.id} name={ds.name} fill={ds.color} fillOpacity={0.85} radius={[2, 2, 0, 0]} />
                      ))}
                      {chartData.length > 36 && <Brush dataKey="date" height={24} stroke="#dc2626" />}
                    </BarChart>
                  ) : chartType === 'area' ? (
                    <AreaChart data={chartData} margin={{ top: 10, right: 24, left: 8, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} tickMargin={8} minTickGap={24} />
                      <YAxis
                        tick={{ fontSize: 11, fill: tickColor }}
                        label={{ value: variableInfo?.unit || '', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: tickColor, fontSize: 11 } }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ paddingTop: '12px', fontSize: '12px' }} />
                      {datasets.map((ds) => (
                        <Area
                          key={ds.id}
                          type="monotone"
                          dataKey={ds.id}
                          name={ds.name}
                          stroke={ds.color}
                          fill={ds.color}
                          fillOpacity={0.14}
                          strokeWidth={2}
                          connectNulls
                        />
                      ))}
                      {chartData.length > 36 && <Brush dataKey="date" height={24} stroke="#dc2626" />}
                    </AreaChart>
                  ) : (
                    <LineChart data={chartData} margin={{ top: 10, right: 24, left: 8, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: tickColor }} tickMargin={8} minTickGap={24} />
                      <YAxis
                        tick={{ fontSize: 11, fill: tickColor }}
                        label={{ value: variableInfo?.unit || '', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: tickColor, fontSize: 11 } }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ paddingTop: '12px', fontSize: '12px' }} />
                      {datasets.map((ds) => (
                        <Line
                          key={ds.id}
                          type="monotone"
                          dataKey={ds.id}
                          name={ds.name}
                          stroke={ds.color}
                          strokeWidth={2}
                          dot={chartData.length <= 40}
                          activeDot={{ r: 5 }}
                          connectNulls
                        />
                      ))}
                      {chartData.length > 36 && <Brush dataKey="date" height={24} stroke="#dc2626" />}
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* 2. OMBROTHERMIC DIAGRAMS (BAGNOULS & GAUSSEN P = 2T) */}
          {viewMode === 'ombro' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {datasets.map((ds) => {
                const diag = diagnosticsById[ds.id];
                if (ds.isLoading || !diag) {
                  return (
                    <div
                      key={ds.id}
                      className="h-[380px] flex items-center justify-center border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-400"
                    >
                      {ds.error
                        ? `${ds.name}: ${ds.error}`
                        : lang === 'fr'
                        ? `Calcul des normales pour ${ds.name}...`
                        : `Computing normals for ${ds.name}...`}
                    </div>
                  );
                }

                const ombroSeries = diag.monthlyNormals.map((n, i) => ({
                  month: MONTHS_SHORT[lang][i],
                  temp: Number(n.temp.toFixed(1)),
                  prec: Number(n.prec.toFixed(1)),
                  isDry: n.isDry,
                }));

                // True P = 2T dynamic domain synchronization (never clips)
                const rawMaxT = Math.max(...ombroSeries.map((x) => x.temp), 30);
                const rawMinT = Math.min(...ombroSeries.map((x) => x.temp), 0);
                const rawMaxP = Math.max(...ombroSeries.map((x) => x.prec), 60);
                const minT = rawMinT < 0 ? Math.floor(rawMinT / 10) * 10 : 0;
                const maxT = Math.max(40, Math.ceil(Math.max(rawMaxT + 4, rawMaxP / 2 + 4) / 10) * 10);

                return (
                  <div
                    key={ds.id}
                    className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 print-avoid-break"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{ds.name}</h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {diag.koppen.code} — {lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ds.startDate.slice(0, 4)}–{ds.endDate.slice(0, 4)}</span>
                        </div>
                      </div>
                      {!compactForPrint && (
                        <button
                          type="button"
                          onClick={() => handleDownloadOmbroPng(ds.name, `${ds.startDate} → ${ds.endDate}`, diag)}
                          className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 shrink-0 no-print"
                          title="Download HD PNG"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PNG HD
                        </button>
                      )}
                    </div>

                    <div className="h-[300px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={ombroSeries} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} />
                          <YAxis
                            yAxisId="left"
                            orientation="left"
                            stroke="#dc2626"
                            tick={{ fontSize: 11, fill: '#dc2626' }}
                            domain={[minT, maxT]}
                            label={{ value: '°C', angle: -90, position: 'insideLeft', style: { fill: '#dc2626', fontSize: 11 } }}
                          />
                          <YAxis
                            yAxisId="right"
                            orientation="right"
                            stroke="#2563eb"
                            tick={{ fontSize: 11, fill: '#2563eb' }}
                            domain={[minT * 2, maxT * 2]}
                            label={{ value: 'mm', angle: 90, position: 'insideRight', style: { fill: '#2563eb', fontSize: 11 } }}
                          />
                          <Tooltip
                            contentStyle={tooltipStyle}
                            formatter={(val: any, name: any) => [
                              name === (lang === 'fr' ? 'Température' : 'Temperature') ? `${val} °C` : `${val} mm`,
                              name,
                            ]}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar
                            yAxisId="right"
                            dataKey="prec"
                            name={lang === 'fr' ? 'Précipitations' : 'Precipitation'}
                            radius={[2, 2, 0, 0]}
                          >
                            {ombroSeries.map((entry, idx) => (
                              <Cell
                                key={idx}
                                fill={entry.isDry ? '#f59e0b' : '#2563eb'}
                                fillOpacity={entry.isDry ? 0.55 : 0.72}
                              />
                            ))}
                          </Bar>
                          <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey="temp"
                            name={lang === 'fr' ? 'Température' : 'Temperature'}
                            stroke="#dc2626"
                            strokeWidth={2.5}
                            dot={{ r: 3.5, fill: '#dc2626', stroke: '#ffffff', strokeWidth: 1.5 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Clean unboxed diagnostics metadata strip */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span>Tann: {diag.tAnn.toFixed(1)}°C</span>
                      <span>Pann: {diag.pAnn.toFixed(0)} mm</span>
                      <span>Pth: {diag.pThreshold.toFixed(0)} mm</span>
                      <span>
                        De Martonne: {diag.deMartonneIndex} ({lang === 'fr' ? diag.deMartonneLabelFr : diag.deMartonneLabelEn})
                      </span>
                      <span className={diag.dryMonthsCount > 0 ? 'text-amber-700 dark:text-amber-400 font-semibold' : ''}>
                        {lang === 'fr' ? 'Mois secs (P<2T)' : 'Dry (P<2T)'}: {diag.dryMonthsCount}/12
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. WATER BALANCE (THORNTHWAITE ETP) */}
          {viewMode === 'water' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {datasets.map((ds) => {
                const diag = diagnosticsById[ds.id];
                if (ds.isLoading || !diag) return null;

                const wbSeries = diag.monthlyNormals.map((n, i) => ({
                  month: MONTHS_SHORT[lang][i],
                  prec: Number(n.prec.toFixed(1)),
                  etp: Number(n.etp.toFixed(1)),
                  balance: Number(n.waterBalance.toFixed(1)),
                }));

                return (
                  <div key={ds.id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{ds.name}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                          Pann: {diag.pAnn.toFixed(0)} mm · ETP: {diag.annualEtp.toFixed(0)} mm ·{' '}
                          <span
                            className={
                              diag.annualWaterBalance < 0
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            }
                          >
                            {lang === 'fr' ? 'Bilan' : 'Balance'}: {diag.annualWaterBalance >= 0 ? '+' : ''}
                            {diag.annualWaterBalance.toFixed(0)} mm
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="h-[290px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={wbSeries} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} />
                          <YAxis tick={{ fontSize: 11, fill: tickColor }} label={{ value: 'mm', angle: -90, position: 'insideLeft', style: { fill: tickColor, fontSize: 11 } }} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <ReferenceLine y={0} stroke="#64748b" />
                          <Bar dataKey="prec" name={lang === 'fr' ? 'Précipitations (mm)' : 'Precipitation (mm)'} fill="#2563eb" fillOpacity={0.75} radius={[2, 2, 0, 0]} />
                          <Line type="monotone" dataKey="etp" name="ETP Thornthwaite (mm)" stroke="#d97706" strokeWidth={2.5} dot={{ r: 3 }} />
                          <Line type="monotone" dataKey="balance" name={lang === 'fr' ? 'Bilan (P − ETP)' : 'Balance (P − PET)'} stroke="#059669" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. COMPARATIVE SCIENTIFIC DIAGNOSTICS MATRIX */}
          {viewMode === 'matrix' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-left text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">{lang === 'fr' ? 'Position' : 'Position'}</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Köppen</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Tann (°C)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Tmin / Tmax</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Pann (mm)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Pth (mm)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">De Martonne</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">{lang === 'fr' ? 'Mois secs' : 'Dry mos'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">ETP (mm)</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">P − ETP</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">GDD10</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">{lang === 'fr' ? 'Jours ≥35°C' : 'Days ≥35°C'}</th>
                    <th className="py-2.5 pl-3 font-semibold text-right whitespace-nowrap">{lang === 'fr' ? 'Action' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  {datasets.map((ds) => {
                    const diag = diagnosticsById[ds.id];
                    return (
                      <tr key={ds.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 pr-4 font-sans">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: ds.color }} />
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{ds.name}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {ds.location.lat.toFixed(3)}°, {ds.location.lng.toFixed(3)}° · {ds.startDate.slice(0, 4)}–{ds.endDate.slice(0, 4)}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {diag ? (
                            <div>
                              <span className="font-semibold text-slate-900 dark:text-white">{diag.koppen.code}</span>
                              <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                                {lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn}
                              </div>
                            </div>
                          ) : (
                            '...'
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-900 dark:text-slate-100">
                          {diag ? diag.tAnn.toFixed(1) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {diag ? `${diag.tMin.toFixed(1)} / ${diag.tMax.toFixed(1)}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-blue-700 dark:text-blue-400 font-medium">
                          {diag ? Math.round(diag.pAnn) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                          {diag ? Math.round(diag.pThreshold) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {diag ? (
                            <div>
                              <div className="text-slate-900 dark:text-slate-100">{diag.deMartonneIndex}</div>
                              <div className="font-sans text-[10px] text-slate-400">
                                {lang === 'fr' ? diag.deMartonneLabelFr : diag.deMartonneLabelEn}
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-400">
                          {diag ? `${diag.dryMonthsCount}/12` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                          {diag ? Math.round(diag.annualEtp) : '—'}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-medium ${
                            diag && diag.annualWaterBalance < 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {diag ? `${diag.annualWaterBalance >= 0 ? '+' : ''}${Math.round(diag.annualWaterBalance)}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                          {diag ? diag.gdd10Annual : '—'}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                          {diag ? diag.hotDaysPerYear : '—'}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeDataset(ds.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                            title={t.delete}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Position Cards Grid (clean single elevation, unboxed metadata) */}
      {!compactForPrint && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {datasets.map((ds) => {
            const diag = diagnosticsById[ds.id];
            return (
              <div
                key={ds.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: ds.color }} />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{ds.name}</h3>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                      <span>
                        {ds.location.lat.toFixed(3)}°, {ds.location.lng.toFixed(3)}°
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ds.isPolygon ? (lang === 'fr' ? 'Polygone' : 'Polygon') : 'Point'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {ds.startDate.slice(0, 4)}–{ds.endDate.slice(0, 4)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDataset(ds.id)}
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors shrink-0"
                    title={t.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {ds.isLoading && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {lang === 'fr' ? 'Extraction des séries NASA POWER...' : 'Fetching NASA POWER series...'}
                  </div>
                )}

                {ds.error && <div className="text-xs text-red-600 dark:text-red-400">{ds.error}</div>}

                {diag && !ds.isLoading && (
                  <>
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400">Köppen-Geiger</span>
                        <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                          {diag.koppen.code} — {lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {lang === 'fr' ? diag.koppen.descriptionFr : diag.koppen.descriptionEn}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 font-mono tabular-nums text-xs">
                      <div>
                        <span className="text-[11px] font-sans text-slate-400 block">Tann</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{diag.tAnn.toFixed(1)} °C</span>
                      </div>
                      <div>
                        <span className="text-[11px] font-sans text-slate-400 block">Pann</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{Math.round(diag.pAnn)} mm</span>
                      </div>
                      <div>
                        <span className="text-[11px] font-sans text-slate-400 block">
                          {lang === 'fr' ? 'Record pluie' : 'Max rain'}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {diag.wettestDay ? `${diag.wettestDay.value} mm` : '—'}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
