import React, { useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { UI_TEXT } from '../lib/i18n';
import {
  exportWorkbookToExcel,
  exportMultiVariableCSV,
  exportEnrichedGeoJSON,
  ExcelExportOptions,
} from '../lib/exportUtils';
import { X, FileSpreadsheet, FileText, Globe, Check, Loader2 } from 'lucide-react';

export function ExportModal() {
  const open = useAppStore((s) => s.exportModalOpen);
  const setOpen = useAppStore((s) => s.setExportModalOpen);
  const datasets = useAppStore((s) => s.datasets);
  const lang = useAppStore((s) => s.lang);
  const pushToast = useAppStore((s) => s.pushToast);
  const t = UI_TEXT[lang];

  const [options, setOptions] = useState<ExcelExportOptions>({
    granularity: 'monthly',
    includeSummary: true,
    includeOmbroChart: true,
    includeNormals: true,
    includeDiagnostics: true,
  });
  const [isGenerating, setIsGenerating] = useState(false);

  if (!open) return null;

  const readyDatasets = datasets.filter((ds) => ds.fetchedData && !ds.isLoading);

  const handleExcelDownload = async () => {
    if (readyDatasets.length === 0) {
      pushToast('error', lang === 'fr' ? 'Aucune donnée chargée à exporter.' : 'No loaded datasets to export.');
      return;
    }
    setIsGenerating(true);
    try {
      await exportWorkbookToExcel(readyDatasets, options, lang);
      pushToast(
        'success',
        lang === 'fr'
          ? `Classeur Excel généré (${readyDatasets.length} feuille(s) + diagrammes ombrothermiques).`
          : `Excel workbook downloaded (${readyDatasets.length} sheet(s) + ombrothermic diagrams).`
      );
      setOpen(false);
    } catch (err: any) {
      console.error(err);
      pushToast('error', err?.message || (lang === 'fr' ? 'Échec de l’export Excel.' : 'Excel export failed.'));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[5000] bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
      onClick={() => !isGenerating && setOpen(false)}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-xl w-full shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.exportModalTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.exportModalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => !isGenerating && setOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Workbook structure preview */}
          <div className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {lang === 'fr' ? 'Structure du classeur Excel (.xlsx)' : 'Excel Workbook Structure (.xlsx)'}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {(options.includeSummary ? 1 : 0) + readyDatasets.length} {lang === 'fr' ? 'feuille(s)' : 'sheet(s)'}
              </span>
            </div>
            {readyDatasets.length === 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {lang === 'fr'
                  ? 'Ajoutez et chargez au moins une position avant d’exporter.'
                  : 'Add and load at least one position before exporting.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs font-mono text-slate-600 dark:text-slate-300">
                {options.includeSummary && (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    [1. {lang === 'fr' ? 'Synthèse' : 'Summary'}]
                  </span>
                )}
                {readyDatasets.map((ds, i) => (
                  <span key={ds.id}>
                    [{(options.includeSummary ? 2 : 1) + i}. {ds.name.slice(0, 18)}]
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Granularity Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.excelGranularity}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'daily', label: lang === 'fr' ? 'Journalier' : 'Daily', sub: 'YYYY-MM-DD' },
                { id: 'monthly', label: lang === 'fr' ? 'Mensuel' : 'Monthly', sub: 'YYYY-MM' },
                { id: 'yearly', label: lang === 'fr' ? 'Annuel' : 'Yearly', sub: 'YYYY' },
              ].map((g) => {
                const active = options.granularity === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setOptions({ ...options, granularity: g.id as any })}
                    className={`p-2.5 rounded-md border text-left transition-colors ${
                      active
                        ? 'border-red-600 bg-red-50/50 dark:bg-red-950/20 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-semibold">{g.label}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">{g.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inclusion Toggles */}
          <div className="space-y-2.5">
            {[
              { key: 'includeSummary', label: t.includeSummary },
              { key: 'includeOmbroChart', label: t.includeOmbroChart },
              { key: 'includeNormals', label: t.includeNormals },
              { key: 'includeDiagnostics', label: t.includeDiagnostics },
            ].map((item) => {
              const checked = options[item.key as keyof ExcelExportOptions] as boolean;
              return (
                <label key={item.key} className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setOptions({ ...options, [item.key]: e.target.checked })}
                    className="rounded border-slate-300 dark:border-slate-600 accent-red-600 h-4 w-4"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>

          {/* Primary Excel Button */}
          <button
            type="button"
            disabled={isGenerating || readyDatasets.length === 0}
            onClick={handleExcelDownload}
            className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-semibold rounded-md transition-colors flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.generatingExcel}
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4" />
                {t.downloadExcel}
              </>
            )}
          </button>

          {/* Secondary Export Formats */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={readyDatasets.length === 0}
              onClick={() => {
                exportMultiVariableCSV(readyDatasets, options.granularity, lang);
                pushToast('success', lang === 'fr' ? 'CSV multi-variables téléchargé.' : 'Multi-variable CSV downloaded.');
              }}
              className="py-2 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
            >
              <FileText className="w-3.5 h-3.5" />
              {t.downloadCsv}
            </button>

            <button
              type="button"
              disabled={readyDatasets.length === 0}
              onClick={() => {
                exportEnrichedGeoJSON(readyDatasets, lang);
                pushToast('success', lang === 'fr' ? 'GeoJSON enrichi téléchargé (prêt pour QGIS).' : 'Enriched GeoJSON downloaded (QGIS-ready).');
              }}
              className="py-2 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
            >
              <Globe className="w-3.5 h-3.5" />
              {t.downloadGeoJson}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
