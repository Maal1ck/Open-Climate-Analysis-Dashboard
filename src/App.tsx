/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { DatasetForm } from './components/DatasetForm';
import { ChartViewer } from './components/ChartViewer';
import { TrendsForecast } from './components/TrendsForecast';
import { AnalysisManager } from './components/AnalysisManager';
import { ClimateMap } from './components/ClimateMap';
import { ReportGenerator } from './components/ReportGenerator';
import { ExportModal } from './components/ExportModal';
import { ToastContainer } from './components/ToastContainer';
import { useAppStore } from './store/useAppStore';
import { fetchClimateData } from './services/nasaPower';
import { UI_TEXT } from './lib/i18n';
import { FileSpreadsheet, Sun, Moon, Globe } from 'lucide-react';

type ActiveTab = 'map' | 'charts' | 'trends' | 'report';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    bbox?: [number, number, number, number] | null;
  } | null>(null);

  const draft = useAppStore((s) => s.draft);
  const updateDraft = useAppStore((s) => s.updateDraft);
  const datasets = useAppStore((s) => s.datasets);
  const updateDataset = useAppStore((s) => s.updateDataset);
  const lang = useAppStore((s) => s.lang);
  const setLang = useAppStore((s) => s.setLang);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const pushToast = useAppStore((s) => s.pushToast);

  const t = UI_TEXT[lang];
  const inFlightRef = useRef<Set<string>>(new Set());

  // Global background NASA POWER fetcher so data loads immediately from any tab
  useEffect(() => {
    datasets.forEach(async (ds) => {
      if (!ds.fetchedData && !ds.isLoading && !ds.error && !inFlightRef.current.has(ds.id)) {
        inFlightRef.current.add(ds.id);
        updateDataset(ds.id, { isLoading: true, error: undefined });
        try {
          const data = await fetchClimateData(ds.location, ds.variables, ds.startDate, ds.endDate, ds.bbox);
          updateDataset(ds.id, { fetchedData: data, isLoading: false, error: undefined });
        } catch (err: any) {
          updateDataset(ds.id, {
            error: err?.message || 'NASA POWER error',
            isLoading: false,
          });
          pushToast(
            'error',
            lang === 'fr'
              ? `Échec d’extraction pour « ${ds.name} » : ${err?.message || 'erreur réseau'}`
              : `Failed to fetch "${ds.name}": ${err?.message || 'network error'}`
          );
        } finally {
          inFlightRef.current.delete(ds.id);
        }
      }
    });
  }, [datasets, updateDataset, pushToast, lang]);

  const handleRetryDataset = (id: string) => {
    updateDataset(id, { error: undefined, isLoading: false, fetchedData: undefined });
  };

  const handleLocationSelect = (
    loc: { lat: number; lng: number },
    bounds?: [number, number, number, number] | null,
    isPoly?: boolean
  ) => {
    updateDraft({
      location: loc,
      bbox: bounds || null,
      isPolygon: isPoly || false,
    });
  };

  const readyCount = datasets.filter((d) => d.fetchedData && !d.isLoading).length;

  return (
    <div className="min-h-screen h-screen bg-slate-50 dark:bg-[#0B111E] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden">
      {/* Strict 3-Zone Top Bar */}
      <header className="h-14 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-8 shrink-0 z-50 no-print">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('map')}
          className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" aria-hidden="true" />
          OCAT
        </button>

        {/* Zone 2: 4 Clean Single-Line Nav Links */}
        <nav className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {[
            { id: 'map', label: t.navMap },
            { id: 'charts', label: datasets.length > 0 ? `${t.navDashboard} (${datasets.length})` : t.navDashboard },
            { id: 'trends', label: t.navTrends },
            { id: 'report', label: t.navReport },
          ].map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as ActiveTab)}
                className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-red-600 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={readyCount === 0}
            className="px-3.5 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.exportExcelBtn}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 flex overflow-hidden">
        {activeTab === 'map' && (
          <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
            {/* Left Parameter & Control Sidebar */}
            <aside className="w-full lg:w-[370px] xl:w-[400px] shrink-0 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto">
                <DatasetForm
                  onFocusLocation={(target) => setFlyTarget({ ...target })}
                  onRetryDataset={handleRetryDataset}
                  onGoToDashboard={() => setActiveTab('charts')}
                />
                <AnalysisManager />
              </div>

              {/* Clean Utility Footer inside Sidebar: Language & Theme */}
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
                  className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium transition-colors"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang === 'fr' ? 'Français (FR)' : 'English (EN)'}
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium transition-colors"
                >
                  {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  {theme === 'light' ? (lang === 'fr' ? 'Sombre' : 'Dark') : (lang === 'fr' ? 'Clair' : 'Light')}
                </button>
              </div>
            </aside>

            {/* Main Dominant Map Canvas */}
            <div className="flex-1 relative min-h-[460px]">
              <ClimateMap
                location={draft.location}
                draftBbox={draft.bbox}
                onLocationSelect={handleLocationSelect}
                customGeoJSON={draft.customGeoJSON}
                datasets={datasets}
                flyTarget={flyTarget}
              />
            </div>
          </div>
        )}

        {activeTab !== 'map' && (
          <div className="flex-1 overflow-y-auto">
            {/* Compact Workspace Sub-bar for Language/Theme outside Map tab */}
            <div className="max-w-[1440px] mx-auto px-4 lg:px-8 pt-4 flex items-center justify-end gap-4 text-xs no-print">
              <button
                type="button"
                onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
                className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'FR' : 'EN'}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium transition-colors"
              >
                {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                {theme === 'light' ? (lang === 'fr' ? 'Mode sombre' : 'Dark mode') : (lang === 'fr' ? 'Mode clair' : 'Light mode')}
              </button>
            </div>

            <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-5 pb-12">
              {activeTab === 'charts' && <ChartViewer onGoToMap={() => setActiveTab('map')} />}
              {activeTab === 'trends' && <TrendsForecast onGoToMap={() => setActiveTab('map')} />}
              {activeTab === 'report' && <ReportGenerator onGoToMap={() => setActiveTab('map')} />}
            </div>
          </div>
        )}
      </main>

      <ExportModal />
      <ToastContainer />
    </div>
  );
}
