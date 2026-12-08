import React, { useMemo, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { computeClimateDiagnostics } from '../lib/climateUtils';
import { renderOmbrothermicCanvasPng } from '../lib/exportUtils';
import { MONTHS_SHORT, UI_TEXT } from '../lib/i18n';
import Markdown from 'react-markdown';
import { FileText, Printer, Copy, Check, Download, Loader2, Sparkles } from 'lucide-react';

interface ReportGeneratorProps {
  onGoToMap: () => void;
}

export function ReportGenerator({ onGoToMap }: ReportGeneratorProps) {
  const datasets = useAppStore((s) => s.datasets);
  const lang = useAppStore((s) => s.lang);
  const pushToast = useAppStore((s) => s.pushToast);
  const t = UI_TEXT[lang];

  const [reportText, setReportText] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [template, setTemplate] = useState<'general' | 'agro' | 'water' | 'change'>('general');
  const [copied, setCopied] = useState(false);

  const readyDatasets = useMemo(
    () => datasets.filter((ds) => ds.fetchedData && !ds.isLoading),
    [datasets]
  );

  // Pre-render sharp ombrothermic diagrams for clean display & PDF print
  const reportDiagrams = useMemo(() => {
    return readyDatasets.map((ds) => {
      const diag = computeClimateDiagnostics(ds.fetchedData!.time, ds.fetchedData!.variables, ds.location.lat);
      const png = diag ? renderOmbrothermicCanvasPng(ds.name, `${ds.startDate} → ${ds.endDate}`, diag, lang) : '';
      return { ds, diag, png };
    });
  }, [readyDatasets, lang]);

  const handleGenerate = async () => {
    if (readyDatasets.length === 0) {
      pushToast('error', lang === 'fr' ? 'Ajoutez et chargez au moins une position d’abord.' : 'Please load at least one position first.');
      return;
    }

    setIsLoading(true);
    try {
      const summarizedData = reportDiagrams.map(({ ds, diag }) => ({
        name: ds.name,
        location: ds.location,
        geometry: ds.isPolygon ? 'Regional Polygon' : 'Point',
        dateRange: `${ds.startDate} to ${ds.endDate}`,
        variables: ds.variables,
        koppen: diag
          ? {
              code: diag.koppen.code,
              label: lang === 'fr' ? diag.koppen.nameFr : diag.koppen.nameEn,
              hemisphere: diag.hemisphere,
            }
          : null,
        indicators: diag
          ? {
              tAnn_C: diag.tAnn,
              tMin_C: diag.tMin,
              tMax_C: diag.tMax,
              pAnn_mm: diag.pAnn,
              pSummer_mm: diag.pSummer,
              pWinter_mm: diag.pWinter,
              pThreshold_mm: diag.pThreshold,
              deMartonne: diag.deMartonneIndex,
              aridityClass: lang === 'fr' ? diag.deMartonneLabelFr : diag.deMartonneLabelEn,
              dryMonthsCount: diag.dryMonthsCount,
              dryMonths: diag.dryMonthIndices.map((i) => MONTHS_SHORT[lang][i]),
              annualEtp_mm: diag.annualEtp,
              annualWaterBalance_mm: diag.annualWaterBalance,
              gdd10: diag.gdd10Annual,
              rainyDaysPerYear: diag.rainyDaysPerYear,
              hotDaysOver35: diag.hotDaysPerYear,
              frostDaysUnder0: diag.frostDaysPerYear,
              hottestDay: diag.hottestDay,
              wettestDay: diag.wettestDay,
              tempTrendPerDecade_C: diag.tempTrend?.slopePerDecade ?? null,
              tempTrendR2: diag.tempTrend?.r2 ?? null,
              precTrendPerDecade_mm: diag.precTrend?.slopePerDecade ?? null,
            }
          : null,
        monthlyNormals: diag
          ? diag.monthlyNormals.map((m, i) => ({
              month: MONTHS_SHORT[lang][i],
              temp_C: m.temp,
              prec_mm: m.prec,
              etp_mm: m.etp,
              dry: m.isDry,
            }))
          : [],
      }));

      const response = await fetch('/api/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          template,
          climaticData: summarizedData,
          prompt,
        }),
      });

      if (!response.ok) {
        let errMsg = lang === 'fr' ? 'Échec de génération du rapport.' : 'Failed to generate report.';
        try {
          const errJson = await response.json();
          if (errJson.error) errMsg = errJson.error;
        } catch {
          // ignore
        }
        if (errMsg.includes('API key not valid') || errMsg.includes('API_KEY_INVALID')) {
          errMsg =
            lang === 'fr'
              ? 'Clé API Gemini invalide ou non configurée. Vérifiez le panneau Settings > Secrets.'
              : 'Gemini API key invalid or missing. Check the Settings > Secrets panel.';
        }
        throw new Error(errMsg);
      }

      const data = await response.json();
      setReportText(data.result || '');
      pushToast('success', lang === 'fr' ? 'Rapport climatologique généré avec succès.' : 'Climatological report generated.');
    } catch (e: any) {
      console.error(e);
      pushToast('error', e.message || 'Error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!reportText) return;
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    pushToast('success', lang === 'fr' ? 'Markdown copié.' : 'Markdown copied.');
  };

  const handleDownloadMarkdown = () => {
    if (!reportText) return;
    const blob = new Blob([reportText], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OCAT_Rapport_Climatique_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (readyDatasets.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center max-w-xl mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
          <FileText className="w-6 h-6 text-slate-400" />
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

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Configuration Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 no-print">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.reportTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.reportSubtitle}</p>
          </div>
          {reportText && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Markdown
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                .MD
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.printPdf}
              </button>
            </div>
          )}
        </div>

        {/* Report Template Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{t.reportTemplates}</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { id: 'general', label: t.tplGeneral },
              { id: 'agro', label: t.tplAgro },
              { id: 'water', label: t.tplWater },
              { id: 'change', label: t.tplChange },
            ].map((tpl) => {
              const active = template === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplate(tpl.id as any)}
                  className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                    active
                      ? 'border-red-600 bg-red-50/50 dark:bg-red-950/20 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom prompt */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            {t.customPromptLabel}
          </label>
          <input
            type="text"
            placeholder={t.customPromptPlaceholder}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600/30 focus:border-red-600"
          />
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={isLoading}
          className="px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t.generatingReport}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              {t.generateReport}
            </>
          )}
        </button>
      </div>

      {/* Printable Scientific Report Document */}
      {reportText && (
        <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 space-y-8 print:border-0 print:p-0">
          {/* Formal Dossier Header */}
          <header className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              OCAT · NASA POWER · {new Date().toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US')}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {lang === 'fr' ? 'Rapport d’Analyse Climatologique' : 'Climatological Analysis Report'}
            </h1>
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {readyDatasets.map((d) => `${d.name} (${d.startDate.slice(0, 4)}–${d.endDate.slice(0, 4)})`).join('  ·  ')}
            </div>
          </header>

          {/* Compact Quantitative Summary Table */}
          <section className="overflow-x-auto print-avoid-break">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {lang === 'fr' ? 'Synthèse des paramètres calculés' : 'Summary of Computed Indicators'}
            </h2>
            <table className="w-full text-xs border-collapse font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-300 dark:border-slate-700 text-left text-slate-500">
                  <th className="py-2 pr-3 font-sans font-semibold">Position</th>
                  <th className="py-2 px-2 font-sans font-semibold">Köppen</th>
                  <th className="py-2 px-2 text-right font-sans font-semibold">Tann (°C)</th>
                  <th className="py-2 px-2 text-right font-sans font-semibold">Pann (mm)</th>
                  <th className="py-2 px-2 text-right font-sans font-semibold">ETP (mm)</th>
                  <th className="py-2 px-2 text-right font-sans font-semibold">De Martonne</th>
                  <th className="py-2 pl-2 text-right font-sans font-semibold">{lang === 'fr' ? 'Mois secs' : 'Dry mos'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportDiagrams.map(({ ds, diag }) => (
                  <tr key={ds.id}>
                    <td className="py-2 pr-3 font-sans font-medium text-slate-900 dark:text-slate-100">{ds.name}</td>
                    <td className="py-2 px-2 font-semibold">{diag?.koppen.code || '—'}</td>
                    <td className="py-2 px-2 text-right">{diag ? diag.tAnn.toFixed(1) : '—'}</td>
                    <td className="py-2 px-2 text-right">{diag ? Math.round(diag.pAnn) : '—'}</td>
                    <td className="py-2 px-2 text-right">{diag ? Math.round(diag.annualEtp) : '—'}</td>
                    <td className="py-2 px-2 text-right">{diag ? diag.deMartonneIndex : '—'}</td>
                    <td className="py-2 pl-2 text-right">{diag ? `${diag.dryMonthsCount}/12` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* AI Prose Analysis */}
          <section className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed prose-headings:font-semibold prose-h2:text-lg prose-h3:text-base prose-table:text-xs">
            <Markdown>{reportText}</Markdown>
          </section>

          {/* Embedded High-DPI Ombrothermic Diagrams (Print-Safe PNG) */}
          <section className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-5 print-break-before">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'fr' ? 'Annexes — Diagrammes Ombrothermiques (Bagnouls & Gaussen)' : 'Appendices — Ombrothermic Diagrams (Bagnouls & Gaussen)'}
            </h2>
            <div className="grid grid-cols-1 gap-6">
              {reportDiagrams.map(
                ({ ds, png }) =>
                  png && (
                    <figure key={ds.id} className="print-avoid-break space-y-2">
                      <img
                        src={png}
                        alt={`Diagramme ombrothermique ${ds.name}`}
                        className="w-full h-auto rounded border border-slate-200 dark:border-slate-700"
                      />
                    </figure>
                  )
              )}
            </div>
          </section>
        </article>
      )}
    </div>
  );
}
