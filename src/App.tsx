/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DatasetForm } from './components/DatasetForm';
import { ChartViewer } from './components/ChartViewer';
import { AnalysisManager } from './components/AnalysisManager';
import { ClimateMap } from './components/ClimateMap';
import { ReportGenerator } from './components/ReportGenerator';
import { useAppStore } from './store/useAppStore';
import { useState } from 'react';

export default function App() {
  const [activeTab, setActiveTab] = useState<'map' | 'charts' | 'report'>('map');
  const draft = useAppStore(state => state.draft);
  const updateDraft = useAppStore(state => state.updateDraft);
  const datasets = useAppStore(state => state.datasets);

  const handleLocationSelect = (loc: any, bounds?: [number, number, number, number] | null, isPoly?: boolean) => {
    updateDraft({
      location: loc,
      bbox: bounds || null,
      isPolygon: isPoly || false
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 z-50 shrink-0">
        <div className="max-w-[1800px] mx-auto px-4 h-16 flex items-center justify-between overflow-x-auto">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 rounded bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-sm">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 mr-4">Open Climate Analysis Toolkit (OCAT)</h1>
          </div>
          
          <div className="flex space-x-1 p-1 bg-slate-100 rounded-lg border border-slate-200 shrink-0">
            <button
              onClick={() => setActiveTab('map')}
              className={`px-4 py-1.5 text-sm font-medium rounded transition-all ${activeTab === 'map' ? 'bg-white text-blue-700 shadow-sm border border-slate-200/50' : 'text-slate-600 hover:text-slate-900'}`}
            >
              1. Spatial Selection
            </button>
            <button
              onClick={() => setActiveTab('charts')}
              className={`px-4 py-1.5 text-sm font-medium rounded transition-all flex items-center gap-2 ${activeTab === 'charts' ? 'bg-white text-blue-700 shadow-sm border border-slate-200/50' : 'text-slate-600 hover:text-slate-900'}`}
            >
              2. Analysis Dashboard
              {datasets.length > 0 && <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">{datasets.length}</span>}
            </button>
            <button
              onClick={() => setActiveTab('report')}
              className={`px-4 py-1.5 text-sm font-medium rounded transition-all flex items-center gap-2 ${activeTab === 'report' ? 'bg-white text-blue-700 shadow-sm border border-slate-200/50' : 'text-slate-600 hover:text-slate-900'}`}
            >
              3. AI Report
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {activeTab === 'map' && (
          <div className="flex flex-1 flex-col lg:flex-row max-w-[1800px] w-full mx-auto">
            {/* Left Sidebar */}
            <div className="w-full lg:w-[400px] xl:w-[450px] shrink-0 border-r border-slate-200 bg-white overflow-y-auto p-4 md:p-6 space-y-6">
              <DatasetForm />
              <AnalysisManager />
            </div>

            {/* Main Content Area (Map) */}
            <div className="flex-1 relative bg-slate-100 min-h-[500px]">
              <div className="absolute inset-0">
                <ClimateMap 
                  location={draft.location} 
                  onLocationSelect={handleLocationSelect} 
                  customGeoJSON={draft.customGeoJSON}
                  markers={datasets.map(d => ({ id: d.id, location: d.location }))}
                />
              </div>
              {/* Overlay Instructions */}
              <div className="absolute top-4 right-4 z-[400] bg-white/90 backdrop-blur px-4 py-3 rounded-lg shadow border border-slate-200 max-w-sm pointer-events-none">
                <h3 className="text-sm font-bold text-slate-800 mb-1">Geospatial Selector</h3>
                <p className="text-xs text-slate-600">
                  Use the draw tools on the left to select an area, click to drop a point, or upload a Vector format (GeoJSON/Zipped Shapefile) in the panel to extract NASA POWER data.
                </p>
              </div>
            </div>
          </div>
        )}
        
        {activeTab === 'charts' && (
          <div className="flex-1 overflow-y-auto p-4 md:p-8">
            <div className="max-w-[1600px] mx-auto">
              <ChartViewer />
            </div>
          </div>
        )}

        {activeTab === 'report' && (
          <div className="flex-1 overflow-y-auto p-4 md:p-8">
            <div className="max-w-[1600px] mx-auto">
              <ReportGenerator />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
