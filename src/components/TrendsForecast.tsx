import React, { useMemo, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { computeClimateDiagnostics, determineKoppen, getKoppenDetails } from '../lib/climateUtils';
import { UI_TEXT } from '../lib/i18n';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Cell,
} from 'recharts';
import { TrendingUp, Calendar, MapPin, AlertTriangle } from 'lucide-react';

interface TrendsForecastProps {
  onGoToMap: () => void;
}

export function TrendsForecast({ onGoToMap }: TrendsForecastProps) {
  const datasets = useAppStore((s) => s.datasets);
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const t = UI_TEXT[lang];

  const readyDatasets = useMemo(
    () => datasets.filter((ds) => ds.fetchedData && !ds.isLoading),
    [datasets]
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const [targetYear, setTargetYear] = useState<number>(2050);

  const activeDs = readyDatasets.find((d) => d.id === selectedId) || readyDatasets[0] || null;

  const diag = useMemo(() => {
    if (!activeDs?.fetchedData) return null;
    return computeClimateDiagnostics(
      activeDs.fetchedData.time,
      activeDs.fetchedData.variables,
      activeDs.location.lat
    );
  }, [activeDs]);

  if (readyDatasets.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center max-w-xl mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
          <TrendingUp className="w-6 h-6 text-slate-400" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.noDatasets}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{t.noDatasetsDesc}</p>
        <button
          type="button"
          onClick={onGoToMap}
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-md transition-colors"
        >
          {t.goToMap}
        </button>
      </div>
    );
  }

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '6px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const hasTrend = Boolean(diag?.tempTrend && diag?.precTrend && diag.yearlySeries.length >= 2);

  const projectedTemp = diag?.tempTrend ? diag.tempTrend.predict(targetYear) : null;
  const projectedPrec = diag?.precTrend ? Math.max(0, diag.precTrend.predict(targetYear)) : null;

  const deltaT = projectedTemp !== null && diag ? Number((projectedTemp - diag.tAnn).toFixed(2)) : null;
  const deltaPPct =
    projectedPrec !== null && diag && diag.pAnn > 0
      ? Number((((projectedPrec - diag.pAnn) / diag.pAnn) * 100).toFixed(1))
      : null;

  // Projected future Köppen class by shifting monthly normals by deltaT and scaling precipitation
  const projectedKoppen = useMemo(() => {
    if (!diag || deltaT === null || projectedPrec === null || !activeDs) return null;
    const pScale = diag.pAnn > 0 ? Math.max(0, projectedPrec / diag.pAnn) : 1;
    const futT = diag.monthlyNormals.map((n) => n.temp + deltaT);
    const futP = diag.monthlyNormals.map((n) => n.prec * pScale);
    const code = determineKoppen(futT, futP, activeDs.location.lat);
    return getKoppenDetails(code);
  }, [diag, deltaT, projectedPrec, activeDs]);

  // Build combined historical + projection data for charts
  const trendChartData = useMemo(() => {
    if (!diag) return [];
    const lastHistYear = diag.yearlySeries[diag.yearlySeries.length - 1]?.year || new Date().getFullYear();
    const rows: any[] = diag.yearlySeries.map((pt) => ({
      year: pt.year,
      obsTemp: pt.temp,
      trendTemp: diag.tempTrend ? diag.tempTrend.predict(pt.year) : null,
      obsPrec: pt.prec,
      trendPrec: diag.precTrend ? Math.max(0, diag.precTrend.predict(pt.year)) : null,
      tempAnomaly: pt.tempAnomaly,
    }));

    if (diag.tempTrend && diag.precTrend && targetYear > lastHistYear) {
      const step = targetYear - lastHistYear > 20 ? 5 : 2;
      for (let y = lastHistYear + step; y < targetYear; y += step) {
        rows.push({
          year: y,
          obsTemp: null,
          trendTemp: diag.tempTrend.predict(y),
          obsPrec: null,
          trendPrec: Math.max(0, diag.precTrend.predict(y)),
        });
      }
      rows.push({
        year: targetYear,
        obsTemp: null,
        trendTemp: diag.tempTrend.predict(targetYear),
        obsPrec: null,
        trendPrec: Math.max(0, diag.precTrend.predict(targetYear)),
      });
    }
    return rows;
  }, [diag, targetYear]);

  return (
    <div className="space-y-6">
      {/* Control Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.trendsTitle}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'fr'
              ? 'Régression linéaire OLS sur les séries annuelles observées, anomalies thermiques et projection climatique.'
              : 'OLS linear regression on observed annual series, thermal anomalies, and future climate projection.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {/* Position switcher */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {lang === 'fr' ? 'Position analysée' : 'Analyzed Position'}
            </label>
            <select
              value={activeDs?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 min-w-[190px]"
            >
              {readyDatasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.startDate.slice(0, 4)}–{ds.endDate.slice(0, 4)})
                </option>
              ))}
            </select>
          </div>

          {/* Target projection year slider */}
          <div className="min-w-[240px]">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {t.targetYear}
              </span>
              <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">{targetYear}</span>
            </div>
            <input
              type="range"
              min={2028}
              max={2100}
              step={1}
              value={targetYear}
              onChange={(e) => setTargetYear(parseInt(e.target.value, 10))}
              className="w-full accent-red-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-0.5">
              {[2030, 2050, 2075, 2100].map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setTargetYear(y)}
                  className={`hover:text-slate-900 dark:hover:text-white ${targetYear === y ? 'text-red-600 font-semibold' : ''}`}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {!hasTrend && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg p-4 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <div className="font-semibold">
              {lang === 'fr'
                ? 'Série temporelle trop courte pour calculer une tendance interannuelle'
                : 'Time series too short for interannual trend regression'}
            </div>
            <p className="text-xs mt-1 text-amber-800 dark:text-amber-300">
              {lang === 'fr'
                ? 'Sélectionnez une période d’au moins 5 à 30 ans (ex : Normale 1991–2020) dans l’onglet Carte & Données pour obtenir une régression statistique fiable.'
                : 'Select at least a 5 to 30-year window (e.g., 1991–2020 Normal) in Map & Data for statistically meaningful trends.'}
            </p>
          </div>
        </div>
      )}

      {hasTrend && diag && (
        <>
          {/* Projection KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr' ? `Température projetée (${targetYear})` : `Projected Temp (${targetYear})`}
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                  {projectedTemp?.toFixed(1)}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">°C</span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Δ {deltaT !== null ? `${deltaT >= 0 ? '+' : ''}${deltaT.toFixed(2)} °C` : '—'} ·{' '}
                {diag.tempTrend!.slopePerDecade >= 0 ? '+' : ''}
                {diag.tempTrend!.slopePerDecade.toFixed(2)} °C/déc.
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr' ? `Précipitations projetées (${targetYear})` : `Projected Precip (${targetYear})`}
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {projectedPrec !== null ? Math.round(projectedPrec) : '—'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">mm/an</span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Δ {deltaPPct !== null ? `${deltaPPct >= 0 ? '+' : ''}${deltaPPct}%` : '—'} ·{' '}
                {diag.precTrend!.slopePerDecade >= 0 ? '+' : ''}
                {diag.precTrend!.slopePerDecade.toFixed(1)} mm/déc.
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr' ? 'Qualité du modèle (OLS T2M)' : 'Model Fit (OLS T2M)'}
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  R² = {diag.tempTrend!.r2.toFixed(3)}
                </span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                RMSE: {diag.tempTrend!.rmse.toFixed(2)} °C · n = {diag.tempTrend!.nYears} {lang === 'fr' ? 'ans' : 'yrs'}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr' ? `Trajectoire Köppen (${targetYear})` : `Köppen Shift (${targetYear})`}
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {diag.koppen.code} → {projectedKoppen?.code || diag.koppen.code}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                {projectedKoppen
                  ? projectedKoppen.code === diag.koppen.code
                    ? lang === 'fr'
                      ? 'Classe maintenue'
                      : 'Class unchanged'
                    : lang === 'fr'
                    ? `Transition vers ${projectedKoppen.nameFr}`
                    : `Shift toward ${projectedKoppen.nameEn}`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Temperature Linear Regression */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'fr'
                    ? `Évolution & Projection Thermique — ${activeDs?.name}`
                    : `Temperature Trend & Projection — ${activeDs?.name}`}
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  y = {diag.tempTrend!.slopePerYear.toFixed(4)}x + {diag.tempTrend!.intercept.toFixed(2)} · R² = {diag.tempTrend!.r2}
                </p>
              </div>
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis dataKey="year" tick={{ fontSize: 11, fill: tickColor }} />
                    <YAxis tick={{ fontSize: 11, fill: tickColor }} domain={['auto', 'auto']} label={{ value: '°C', angle: -90, position: 'insideLeft', style: { fill: tickColor, fontSize: 11 } }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line type="monotone" dataKey="obsTemp" name={lang === 'fr' ? 'Observé (°C)' : 'Observed (°C)'} stroke="#2563eb" strokeWidth={1.75} dot={{ r: 3 }} connectNulls={false} />
                    <Line type="linear" dataKey="trendTemp" name={lang === 'fr' ? 'Tendance OLS / Projection' : 'OLS Trend / Forecast'} stroke="#dc2626" strokeWidth={2.25} strokeDasharray="5 4" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Precipitation Linear Regression */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'fr'
                    ? `Évolution & Projection Pluviométrique — ${activeDs?.name}`
                    : `Precipitation Trend & Projection — ${activeDs?.name}`}
                </h3>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {diag.precTrend!.slopePerDecade >= 0 ? '+' : ''}
                  {diag.precTrend!.slopePerDecade.toFixed(1)} mm/déc. · R² = {diag.precTrend!.r2} · RMSE = {diag.precTrend!.rmse.toFixed(0)} mm
                </p>
              </div>
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis dataKey="year" tick={{ fontSize: 11, fill: tickColor }} />
                    <YAxis tick={{ fontSize: 11, fill: tickColor }} label={{ value: 'mm', angle: -90, position: 'insideLeft', style: { fill: tickColor, fontSize: 11 } }} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="obsPrec" name={lang === 'fr' ? 'Cumul annuel (mm)' : 'Annual Total (mm)'} fill="#3b82f6" fillOpacity={0.65} radius={[2, 2, 0, 0]} />
                    <Line type="linear" dataKey="trendPrec" name={lang === 'fr' ? 'Tendance OLS / Projection' : 'OLS Trend / Forecast'} stroke="#0f172a" strokeWidth={2.25} strokeDasharray="5 4" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Thermal Anomalies Chart (Warming Stripes style) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'fr'
                  ? `Anomalies thermiques annuelles par rapport à la moyenne de la période (${diag.tAnn.toFixed(1)} °C)`
                  : `Annual Temperature Anomalies vs Period Mean (${diag.tAnn.toFixed(1)} °C)`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr'
                  ? 'Écart annuel en °C : rouge pour les années plus chaudes que la normale, bleu pour les années plus fraîches.'
                  : 'Annual departure in °C: crimson for warmer-than-average years, cobalt for cooler years.'}
              </p>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={diag.yearlySeries} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: tickColor }} label={{ value: 'Δ °C', angle: -90, position: 'insideLeft', style: { fill: tickColor, fontSize: 11 } }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(val: any) => [`${val >= 0 ? '+' : ''}${val} °C`, lang === 'fr' ? 'Anomalie' : 'Anomaly']} />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Bar dataKey="tempAnomaly" radius={[2, 2, 0, 0]}>
                    {diag.yearlySeries.map((entry, idx) => (
                      <Cell key={idx} fill={(entry.tempAnomaly ?? 0) >= 0 ? '#dc2626' : '#2563eb'} fillOpacity={0.85} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
