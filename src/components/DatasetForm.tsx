import React, { useRef, useState } from 'react';
import { CLIMATE_VARIABLES, SAMPLE_STATIONS } from '../services/nasaPower';
import { useAppStore } from '../store/useAppStore';
import { computeClimateDiagnostics } from '../lib/climateUtils';
import { UI_TEXT } from '../lib/i18n';
import { format, subYears } from 'date-fns';
import bbox from '@turf/bbox';
import center from '@turf/center';
import shp from 'shpjs';
import {
  Search,
  Upload,
  X,
  MapPin,
  Layers,
  Calendar,
  Trash2,
  RefreshCw,
  Download,
  Crosshair,
} from 'lucide-react';

interface DatasetFormProps {
  onFocusLocation: (target: { lat: number; lng: number; zoom?: number; bbox?: [number, number, number, number] | null }) => void;
  onRetryDataset: (id: string) => void;
  onGoToDashboard: () => void;
}

function parseCsvToGeoJson(text: string): any {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new Error('CSV vide');

  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, '').trim());
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const latIdx = lowerHeaders.findIndex((h) => ['lat', 'latitude', 'y'].includes(h));
  const lngIdx = lowerHeaders.findIndex((h) => ['lon', 'lng', 'long', 'longitude', 'x'].includes(h));

  if (latIdx === -1 || lngIdx === -1) {
    throw new Error('Colonnes lat/lon introuvables dans le CSV');
  }

  const features = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
    const lat = parseFloat(cols[latIdx]?.replace(',', '.'));
    const lng = parseFloat(cols[lngIdx]?.replace(',', '.'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const props: Record<string, string> = {};
    headers.forEach((h, idx) => {
      props[h] = cols[idx] ?? '';
    });

    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties: props,
    });
  }

  if (features.length === 0) throw new Error('Aucune coordonnée valide trouvée dans le CSV');
  return { type: 'FeatureCollection', features };
}

export function DatasetForm({ onFocusLocation, onRetryDataset, onGoToDashboard }: DatasetFormProps) {
  const addDataset = useAppStore((s) => s.addDataset);
  const removeDataset = useAppStore((s) => s.removeDataset);
  const datasets = useAppStore((s) => s.datasets);
  const draft = useAppStore((s) => s.draft);
  const updateDraft = useAppStore((s) => s.updateDraft);
  const lang = useAppStore((s) => s.lang);
  const pushToast = useAppStore((s) => s.pushToast);
  const setExportModalOpen = useAppStore((s) => s.setExportModalOpen);
  const t = UI_TEXT[lang];

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const today = format(new Date(), 'yyyy-MM-dd');

  const applyDatePreset = (preset: '1y' | '5y' | '10y' | 'n91' | 'n81') => {
    const now = new Date();
    if (preset === '1y') {
      updateDraft({ startDate: format(subYears(now, 1), 'yyyy-MM-dd'), endDate: today });
    } else if (preset === '5y') {
      updateDraft({ startDate: format(subYears(now, 5), 'yyyy-MM-dd'), endDate: today });
    } else if (preset === '10y') {
      updateDraft({ startDate: format(subYears(now, 10), 'yyyy-MM-dd'), endDate: today });
    } else if (preset === 'n91') {
      updateDraft({ startDate: '1991-01-01', endDate: '2020-12-31' });
    } else if (preset === 'n81') {
      updateDraft({ startDate: '1981-01-01', endDate: '2010-12-31' });
    }
  };

  const applyVarPreset = (preset: 'essential' | 'agro' | 'energy' | 'all') => {
    if (preset === 'essential') {
      updateDraft({ variables: ['T2M', 'T2M_MAX', 'T2M_MIN', 'PRECTOTCORR'] });
    } else if (preset === 'agro') {
      updateDraft({
        variables: ['T2M', 'T2M_MAX', 'T2M_MIN', 'PRECTOTCORR', 'RH2M', 'T2MDEW', 'ALLSKY_SFC_SW_DWN', 'WS10M'],
      });
    } else if (preset === 'energy') {
      updateDraft({ variables: ['T2M', 'PRECTOTCORR', 'ALLSKY_SFC_SW_DWN', 'WS10M', 'WD10M', 'PS'] });
    } else {
      updateDraft({ variables: CLIMATE_VARIABLES.map((v) => v.id) });
    }
  };

  const toggleVariable = (v: string) => {
    if (draft.variables.includes(v)) {
      updateDraft({ variables: draft.variables.filter((x) => x !== v) });
    } else {
      updateDraft({ variables: [...draft.variables, v] });
    }
  };

  const handleGeocodeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    // Direct coordinate parsing ("14.71, -17.46")
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        updateDraft({ location: { lat, lng }, bbox: null, isPolygon: false });
        onFocusLocation({ lat, lng, zoom: 7 });
        setSearchResults([]);
        return;
      }
    }

    setIsSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Search failed');
      const results = await res.json();
      setSearchResults(Array.isArray(results) ? results : []);
      if (results.length === 0) {
        pushToast('info', lang === 'fr' ? 'Aucun lieu trouvé pour cette recherche.' : 'No location found.');
      }
    } catch {
      pushToast('error', lang === 'fr' ? 'Erreur lors de la recherche géographique.' : 'Geocoding search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const selectSearchResult = (item: any) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    const shortName = (item.display_name || '').split(',')[0] || 'Station';
    updateDraft({
      name: shortName,
      location: { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) },
      bbox: null,
      isPolygon: false,
      customGeoJSON: null,
      geojsonFeatures: [],
    });
    onFocusLocation({ lat, lng, zoom: 7 });
    setSearchResults([]);
    setSearchQuery('');
  };

  const selectSampleStation = (st: (typeof SAMPLE_STATIONS)[number]) => {
    updateDraft({
      name: st.name,
      location: { lat: st.lat, lng: st.lng },
      bbox: null,
      isPolygon: false,
      customGeoJSON: null,
      geojsonFeatures: [],
    });
    onFocusLocation({ lat: st.lat, lng: st.lng, zoom: 6 });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      let json: any = null;
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.zip')) {
        const buffer = await file.arrayBuffer();
        json = await shp(buffer);
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        json = parseCsvToGeoJson(text);
      } else {
        const text = await file.text();
        json = JSON.parse(text);
      }

      let normalized = json;
      let features: any[] = [];
      if (Array.isArray(json) && json[0]?.type === 'FeatureCollection') {
        normalized = json[0];
        features = json[0].features || [];
      } else if (json.type === 'FeatureCollection') {
        features = json.features || [];
      } else if (json.type === 'Feature') {
        normalized = { type: 'FeatureCollection', features: [json] };
        features = [json];
      } else if (json.type && json.coordinates) {
        const f = { type: 'Feature', geometry: json, properties: {} };
        normalized = { type: 'FeatureCollection', features: [f] };
        features = [f];
      }

      if (features.length === 0) {
        throw new Error('Empty spatial file');
      }

      const firstProps = features[0].properties || {};
      const propKeys = Object.keys(firstProps);
      const preferredCol =
        propKeys.find((k) => /^(name|nom|station|city|ville|region|id|label)$/i.test(k)) || propKeys[0] || '';

      const overallBbox = bbox(normalized) as [number, number, number, number];
      const centerPt = center(normalized);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Import';

      updateDraft({
        customGeoJSON: normalized,
        geojsonFeatures: features,
        selectedColumn: preferredCol,
        location: {
          lat: Number(centerPt.geometry.coordinates[1].toFixed(5)),
          lng: Number(centerPt.geometry.coordinates[0].toFixed(5)),
        },
        bbox: overallBbox,
        isPolygon: features[0]?.geometry?.type !== 'Point',
        name: baseName,
      });

      onFocusLocation({
        lat: centerPt.geometry.coordinates[1],
        lng: centerPt.geometry.coordinates[0],
        bbox: overallBbox,
      });

      pushToast(
        'success',
        lang === 'fr'
          ? `${features.length} entité(s) importée(s) depuis ${file.name}`
          : `Imported ${features.length} feature(s) from ${file.name}`
      );
    } catch (err: any) {
      console.error(err);
      pushToast(
        'error',
        lang === 'fr'
          ? `Fichier invalide (${err?.message || 'format non reconnu'}). Utilisez GeoJSON, Shapefile (.zip) ou CSV (lat, lon).`
          : `Invalid spatial file (${err?.message || 'unsupported format'}). Use GeoJSON, Zipped Shapefile, or CSV (lat, lon).`
      );
    }
  };

  const clearGeoJSON = () => {
    updateDraft({ customGeoJSON: null, geojsonFeatures: [], selectedColumn: '', bbox: null, isPolygon: false });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAdd = () => {
    if (!draft.location && draft.geojsonFeatures.length === 0) {
      pushToast(
        'error',
        lang === 'fr'
          ? 'Sélectionnez un point/polygone sur la carte ou importez un fichier spatial.'
          : 'Select a point/polygon on the map or upload a spatial file first.'
      );
      return;
    }
    if (draft.variables.length === 0) {
      pushToast(
        'error',
        lang === 'fr' ? 'Choisissez au moins une variable climatique.' : 'Please select at least one climate variable.'
      );
      return;
    }

    const varsToAdd = Array.from(new Set(['T2M', 'PRECTOTCORR', ...draft.variables]));

    if (draft.geojsonFeatures.length > 0) {
      const limit = Math.min(draft.geojsonFeatures.length, 25);
      for (let idx = 0; idx < limit; idx++) {
        const feat = draft.geojsonFeatures[idx];
        let n = `${draft.name} #${idx + 1}`;
        if (draft.selectedColumn && feat.properties && feat.properties[draft.selectedColumn]) {
          n = String(feat.properties[draft.selectedColumn]);
        }
        const fBB = bbox(feat) as [number, number, number, number];
        const fCenter = center(feat);
        addDataset({
          name: n,
          location: {
            lat: Number(fCenter.geometry.coordinates[1].toFixed(5)),
            lng: Number(fCenter.geometry.coordinates[0].toFixed(5)),
          },
          bbox: feat.geometry?.type === 'Point' ? null : fBB,
          isPolygon: feat.geometry?.type !== 'Point',
          variables: varsToAdd,
          startDate: draft.startDate,
          endDate: draft.endDate,
          isLoading: false,
        });
      }
      pushToast(
        'success',
        lang === 'fr'
          ? `${limit} position(s) ajoutée(s) — extraction NASA POWER en cours.`
          : `Added ${limit} position(s) — fetching NASA POWER data.`
      );
    } else {
      const cleanName = draft.name.trim() || `Station ${datasets.length + 1}`;
      addDataset({
        name: cleanName,
        location: draft.location!,
        bbox: draft.bbox,
        isPolygon: draft.isPolygon,
        variables: varsToAdd,
        startDate: draft.startDate,
        endDate: draft.endDate,
        isLoading: false,
      });
      pushToast(
        'success',
        lang === 'fr'
          ? `« ${cleanName} » ajoutée — extraction NASA POWER en cours.`
          : `Added "${cleanName}" — fetching NASA POWER data.`
      );
      updateDraft({ name: `Station ${datasets.length + 2}` });
    }
  };

  const readyCount = datasets.filter((d) => d.fetchedData && !d.isLoading).length;

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      {/* 1. Location Search & Sample Stations */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-red-600 dark:text-red-500" />
            {t.locationSection}
          </h2>
        </div>

        {/* Search input */}
        <form onSubmit={handleGeocodeSearch} className="relative">
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600/30 focus:border-red-600"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0"
            >
              {isSearching ? '...' : t.searchBtn}
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg z-30 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {searchResults.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => selectSearchResult(item)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <div className="font-medium text-slate-800 dark:text-slate-100 truncate">{item.display_name}</div>
                  <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {parseFloat(item.lat).toFixed(4)}°, {parseFloat(item.lon).toFixed(4)}°
                  </div>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Sample stations quick bar */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{t.quickStations}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {SAMPLE_STATIONS.map((st) => (
              <button
                key={st.name}
                type="button"
                onClick={() => selectSampleStation(st)}
                className="text-left px-2 py-1.5 rounded border border-slate-200 dark:border-slate-800 hover:border-red-500/60 hover:bg-red-50/40 dark:hover:bg-red-950/20 transition-colors"
              >
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{st.name}</div>
                <div className="text-[10px] text-slate-400 truncate">{st.region}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Name & Manual Lat/Lng */}
        <div className="space-y-2.5 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t.datasetName}
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => updateDraft({ name: e.target.value })}
              className="w-full px-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-600/30 focus:border-red-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.latLabel}</label>
              <input
                type="number"
                step="0.0001"
                min="-90"
                max="90"
                placeholder="14.7167"
                value={draft.location?.lat ?? ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    updateDraft({
                      location: { lat: val, lng: draft.location?.lng ?? 0 },
                      bbox: null,
                      isPolygon: false,
                    });
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.lngLabel}</label>
              <input
                type="number"
                step="0.0001"
                min="-180"
                max="180"
                placeholder="-17.4677"
                value={draft.location?.lng ?? ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    updateDraft({
                      location: { lat: draft.location?.lat ?? 0, lng: val },
                      bbox: null,
                      isPolygon: false,
                    });
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          {draft.isPolygon && draft.bbox && (
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {lang === 'fr' ? 'Emprise régionale' : 'Regional bbox'}: [{draft.bbox.map((b) => b.toFixed(2)).join(', ')}]
            </div>
          )}
        </div>

        {/* Spatial file import (GeoJSON, Zipped Shapefile, CSV) */}
        <div className="pt-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-slate-400" />
              {t.vectorUpload}
            </span>
            {draft.customGeoJSON && (
              <button
                type="button"
                onClick={clearGeoJSON}
                className="text-xs text-red-600 hover:text-red-700 dark:text-red-400 font-medium flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                {t.clearVector}
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.vectorHint}</p>
          <input
            type="file"
            accept=".geojson,.json,.zip,.csv"
            ref={fileInputRef}
            onChange={handleFileUpload}
            className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100 dark:hover:file:bg-slate-700 cursor-pointer"
          />

          {draft.geojsonFeatures.length > 0 && (
            <div className="pt-2 space-y-1.5 text-xs">
              <div className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {draft.geojsonFeatures.length} {t.featuresFound}
              </div>
              {draft.geojsonFeatures[0]?.properties && Object.keys(draft.geojsonFeatures[0].properties).length > 0 && (
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{t.nameColumn}</label>
                  <select
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    value={draft.selectedColumn}
                    onChange={(e) => updateDraft({ selectedColumn: e.target.value })}
                  >
                    <option value="">{t.defaultNames}</option>
                    {Object.keys(draft.geojsonFeatures[0].properties).map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. Temporal Window */}
      <section className="p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-red-600 dark:text-red-500" />
          {t.datePresets}
        </h2>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: '1y', label: t.preset1y },
            { id: '5y', label: t.preset5y },
            { id: '10y', label: t.preset10y },
            { id: 'n91', label: t.presetNormal91 },
            { id: 'n81', label: t.presetNormal81 },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyDatePreset(p.id as any)}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.startDate}</label>
            <input
              type="date"
              value={draft.startDate}
              max={draft.endDate}
              onChange={(e) => updateDraft({ startDate: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t.endDate}</label>
            <input
              type="date"
              value={draft.endDate}
              min={draft.startDate}
              max={today}
              onChange={(e) => updateDraft({ endDate: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </section>

      {/* 3. NASA POWER Variables */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-red-600 dark:text-red-500" />
            {t.variablesSection}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {draft.variables.length}/{CLIMATE_VARIABLES.length}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'essential', label: t.varEssential },
            { id: 'agro', label: t.varAgro },
            { id: 'energy', label: t.varEnergy },
            { id: 'all', label: t.varAll },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyVarPreset(p.id as any)}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 border border-slate-200 dark:border-slate-800 rounded-md">
          {CLIMATE_VARIABLES.map((v) => {
            const checked = draft.variables.includes(v.id);
            return (
              <label
                key={v.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleVariable(v.id)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-red-600 h-3.5 w-3.5 shrink-0"
                  />
                  <span className="truncate text-slate-800 dark:text-slate-200">
                    {lang === 'fr' ? v.labelFr : v.label}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">{v.unit}</span>
              </label>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className="w-full py-2.5 px-4 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
        >
          {t.extractBtn}
        </button>
      </section>

      {/* 4. Loaded Positions List */}
      <section className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-red-600 dark:text-red-500" />
            {t.activeDatasets}
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {readyCount}/{datasets.length}
          </span>
        </div>

        {datasets.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {lang === 'fr'
              ? 'Sélectionnez une station exemple ou cliquez sur la carte puis lancez une extraction.'
              : 'Select a sample station or click on the map and click Extract.'}
          </p>
        ) : (
          <div className="space-y-2">
            {datasets.map((ds) => {
              const diag = ds.fetchedData
                ? computeClimateDiagnostics(ds.fetchedData.time, ds.fetchedData.variables, ds.location.lat)
                : null;
              return (
                <div
                  key={ds.id}
                  className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onFocusLocation({
                          lat: ds.location.lat,
                          lng: ds.location.lng,
                          zoom: 7,
                          bbox: ds.bbox,
                        })
                      }
                      className="text-left min-w-0 flex-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: ds.color }}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-red-600 transition-colors">
                          {ds.name}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {ds.location.lat.toFixed(3)}°, {ds.location.lng.toFixed(3)}° · {ds.startDate.slice(0, 4)}–{ds.endDate.slice(0, 4)}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {ds.error && (
                        <button
                          type="button"
                          onClick={() => onRetryDataset(ds.id)}
                          title="Retry"
                          className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeDataset(ds.id)}
                        title={t.delete}
                        className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {ds.isLoading && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'fr' ? 'Chargement NASA POWER...' : 'Loading NASA POWER...'}
                    </div>
                  )}

                  {ds.error && (
                    <div className="text-[11px] text-red-600 dark:text-red-400">{ds.error}</div>
                  )}

                  {diag && !ds.isLoading && (
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      <span className="font-semibold text-slate-900 dark:text-white">{diag.koppen.code}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{diag.tAnn.toFixed(1)} °C</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{diag.pAnn.toFixed(0)} mm</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{diag.dryMonthsCount}m {lang === 'fr' ? 'secs' : 'dry'}</span>
                    </div>
                  )}
                </div>
              );
            })}

            {readyCount > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onGoToDashboard}
                  className="py-2 px-3 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap"
                >
                  {t.navDashboard} →
                </button>
                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="py-2 px-3 text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
