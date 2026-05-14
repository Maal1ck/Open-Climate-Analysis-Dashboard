import React, { useRef, useEffect } from 'react';
import { CLIMATE_VARIABLES } from '../services/nasaPower';
import { useAppStore } from '../store/useAppStore';
import { format, subYears } from 'date-fns';
import bbox from '@turf/bbox';
import center from '@turf/center';
import shp from 'shpjs';

export function DatasetForm() {
  const addDataset = useAppStore(state => state.addDataset);
  const draft = useAppStore(state => state.draft);
  const updateDraft = useAppStore(state => state.updateDraft);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // set initial dates
  useEffect(() => {
    if (draft.startDate === '2023-01-01') {
      updateDraft({
        startDate: format(subYears(new Date(), 1), 'yyyy-MM-dd'),
        endDate: format(new Date(), 'yyyy-MM-dd')
      });
    }
  }, []);

  const today = format(new Date(), 'yyyy-MM-dd');

  const toggleVariable = (v: string) => {
    if (draft.variables.includes(v)) updateDraft({ variables: draft.variables.filter(x => x !== v) });
    else updateDraft({ variables: [...draft.variables, v] });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      let json: any = null;
      if (file.name.endsWith('.zip')) {
        // Assume shapefile!
        const buffer = await file.arrayBuffer();
        json = await shp(buffer);
      } else {
        const text = await file.text();
        json = JSON.parse(text);
      }
      
      updateDraft({ customGeoJSON: json });
      
      let features = [];
      if (json.type === 'FeatureCollection') {
        features = json.features;
      } else if (json.type === 'Feature') {
        features = [json];
      } else if (Array.isArray(json) && json[0].type === 'FeatureCollection') {
        // Multi-layer shapefile
        features = json[0].features;
        updateDraft({ customGeoJSON: json[0] }); 
      } else {
         features = [{ type: 'Feature', geometry: json, properties: {} }];
      }
      
      if (features.length > 0) {
         updateDraft({ geojsonFeatures: features });
         const p = features[0].properties;
         if (p && Object.keys(p).length > 0) {
           updateDraft({ selectedColumn: Object.keys(p)[0] });
         }
         
         const overallBbox = bbox(json) as [number, number, number, number];
         const centerPt = center(json);
         updateDraft({
           location: { lat: centerPt.geometry.coordinates[1], lng: centerPt.geometry.coordinates[0] }, 
           bbox: overallBbox, 
           isPolygon: true,
           name: file.name.split('.')[0] || "File Analysis"
         });
      }
    } catch (err) {
      alert("Invalid file. Please upload a GeoJSON or zipped Shapefile.");
      console.error(err);
    }
  };

  const clearGeoJSON = () => {
    updateDraft({ customGeoJSON: null, geojsonFeatures: [] });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAdd = () => {
    if (!draft.location && draft.geojsonFeatures.length === 0) {
      alert("Please select a location on the map or upload a vector file first.");
      return;
    }
    if (draft.variables.length === 0) {
      alert("Please select at least one climate variable.");
      return;
    }

    const varsToAdd = Array.from(new Set([...draft.variables, 'T2M', 'PRECTOTCORR']));

    if (draft.geojsonFeatures.length > 0) {
       draft.geojsonFeatures.forEach((feat, idx) => {
           let n = `${draft.name} - Feature ${idx+1}`;
           if (draft.selectedColumn && feat.properties && feat.properties[draft.selectedColumn]) {
               n = String(feat.properties[draft.selectedColumn]);
           }
           
           const fBB = bbox(feat) as [number, number, number, number];
           const fCenter = center(feat);
           
           addDataset({
             name: n,
             location: { lat: fCenter.geometry.coordinates[1], lng: fCenter.geometry.coordinates[0] },
             bbox: feat.geometry.type === 'Point' ? null : fBB,
             isPolygon: feat.geometry.type !== 'Point',
             variables: varsToAdd,
             startDate: draft.startDate,
             endDate: draft.endDate,
             isLoading: false
           });
       });
       alert(`Added ${draft.geojsonFeatures.length} datasets from vector file!`);
    } else {
       addDataset({
         name: draft.name,
         location: draft.location!,
         bbox: draft.bbox,
         isPolygon: draft.isPolygon,
         variables: varsToAdd,
         startDate: draft.startDate,
         endDate: draft.endDate,
         isLoading: false
       });
       alert("Dataset added!");
    }
  };

  return (
    <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-6">
      <h2 className="text-lg font-semibold tracking-tight text-slate-900">Analysis Parameters</h2>
      
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Dataset Name</label>
          <input 
            type="text" 
            value={draft.name} 
            onChange={e => updateDraft({ name: e.target.value })}
            className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Start Date</label>
            <input 
              type="date" 
              value={draft.startDate} 
              onChange={e => updateDraft({ startDate: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">End Date</label>
            <input 
              type="date" 
              value={draft.endDate} 
              onChange={e => updateDraft({ endDate: e.target.value })}
              max={today}
              className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        
        <div className="bg-slate-50 p-3 rounded border border-slate-200">
            <label className="block text-sm font-medium text-slate-700 mb-2">Location Strategy</label>
            <div className="text-xs text-slate-600 mb-2">
              Select an area on the interactive map, or upload a spatial file (GeoJSON or Zipped Shapefile).
            </div>
            {draft.location && (
              <div className="text-xs font-mono mb-3 p-2 bg-blue-50 text-blue-800 rounded">
                Lat: {draft.location.lat.toFixed(4)}, Lng: {draft.location.lng.toFixed(4)} {draft.isPolygon ? '(Region)' : ''}
              </div>
            )}
            
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Vector Upload</span>
              <input 
                type="file" 
                accept=".geojson,.json,.zip" 
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="text-sm w-full file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-blue-100 file:text-blue-700 hover:file:bg-blue-200"
              />
              {draft.customGeoJSON && (
                <button 
                  onClick={clearGeoJSON}
                  className="text-red-500 hover:text-red-700 text-xs font-medium self-start mt-1"
                >
                  Clear Vector File
                </button>
              )}
            </div>

            {draft.geojsonFeatures.length > 0 && (
             <div className="mt-3 text-sm border-t border-slate-200 pt-3">
                <p><span className="font-semibold">{draft.geojsonFeatures.length}</span> features found.</p>
                <div className="mt-2">
                   <label className="block text-xs font-medium text-slate-700 mb-1">Feature Name Column:</label>
                   <select 
                     className="border border-slate-300 rounded px-2 py-1.5 w-full text-xs"
                     value={draft.selectedColumn}
                     onChange={e => updateDraft({ selectedColumn: e.target.value })}
                   >
                     <option value="">-- Use Default Names --</option>
                     {draft.geojsonFeatures[0].properties && Object.keys(draft.geojsonFeatures[0].properties).map(k => (
                       <option key={k} value={k}>{k}</option>
                     ))}
                   </select>
                </div>
             </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Variables (NASA POWER)</label>
          <div className="flex flex-col gap-2 max-h-48 overflow-y-auto p-2 border border-slate-200 rounded-md bg-white">
            {CLIMATE_VARIABLES.map(v => (
              <label key={v.id} className="flex items-center space-x-3 text-sm text-slate-700 p-1 hover:bg-slate-50 rounded cursor-pointer">
                <input 
                  type="checkbox"
                  checked={draft.variables.includes(v.id)}
                  onChange={() => toggleVariable(v.id)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
                />
                <span className="truncate" title={v.label}>{v.label}</span>
              </label>
            ))}
          </div>
        </div>
        
        <button 
          onClick={handleAdd}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-md transition-colors shadow-sm mt-4"
        >
          Extract Climate Data
        </button>
      </div>
    </div>
  );
}
