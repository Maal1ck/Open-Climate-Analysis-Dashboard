import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, LayersControl, GeoJSON, useMap, Rectangle } from 'react-leaflet';
import { Location } from '../services/nasaPower';
import { Dataset, useAppStore } from '../store/useAppStore';
import { computeClimateDiagnostics } from '../lib/climateUtils';
import bbox from '@turf/bbox';
import center from '@turf/center';
import L from 'leaflet';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

interface MapProps {
  location: Location | null;
  draftBbox?: [number, number, number, number] | null;
  onLocationSelect: (loc: Location, bounds?: [number, number, number, number] | null, isPolygon?: boolean) => void;
  datasets: Dataset[];
  customGeoJSON?: any;
  flyTarget?: { lat: number; lng: number; zoom?: number; bbox?: [number, number, number, number] | null } | null;
}

function createPinIcon(color: string, isDraft = false) {
  const size = isDraft ? 24 : 20;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="${isDraft ? 9 : 8}" fill="${color}" stroke="#ffffff" stroke-width="2.5"/>
    ${isDraft ? '<circle cx="12" cy="12" r="3" fill="#ffffff"/>' : ''}
  </svg>`;
  return L.divIcon({
    html: svg,
    className: 'ocat-map-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function MapEventsBridge({
  onSelect,
  onCursorMove,
}: {
  onSelect: (loc: Location, bounds?: [number, number, number, number] | null, isPoly?: boolean) => void;
  onCursorMove: (coords: { lat: number; lng: number } | null) => void;
}) {
  const map = useMap();

  useMapEvents({
    click(e) {
      // Avoid interfering when Geoman drawing mode is active
      if ((map as any).pm && ((map as any).pm.globalDrawModeEnabled() || (map as any).pm.globalRemovalModeEnabled())) {
        return;
      }
      onSelect({ lat: Number(e.latlng.lat.toFixed(5)), lng: Number(e.latlng.lng.toFixed(5)) }, null, false);
    },
    mousemove(e) {
      onCursorMove({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
    mouseout() {
      onCursorMove(null);
    },
  });
  return null;
}

function MapViewSync({
  flyTarget,
  customGeoJSON,
}: {
  flyTarget?: { lat: number; lng: number; zoom?: number; bbox?: [number, number, number, number] | null } | null;
  customGeoJSON?: any;
}) {
  const map = useMap();

  useEffect(() => {
    if (!flyTarget) return;
    if (flyTarget.bbox) {
      const [xmin, ymin, xmax, ymax] = flyTarget.bbox;
      map.fitBounds(
        [
          [ymin, xmin],
          [ymax, xmax],
        ],
        { padding: [48, 48], maxZoom: 10 }
      );
    } else {
      map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom || Math.max(map.getZoom(), 6), {
        duration: 0.7,
      });
    }
  }, [flyTarget, map]);

  useEffect(() => {
    if (!customGeoJSON) return;
    try {
      const b = bbox(customGeoJSON);
      if (b && b.length === 4 && b.every((v) => Number.isFinite(v))) {
        map.fitBounds(
          [
            [b[1], b[0]],
            [b[3], b[2]],
          ],
          { padding: [48, 48], maxZoom: 10 }
        );
      }
    } catch {
      // ignore invalid bbox
    }
  }, [customGeoJSON, map]);

  return null;
}

function GeomanControls({
  onCreated,
}: {
  onCreated: (e: any) => void;
}) {
  const map = useMap();
  const callbackRef = useRef(onCreated);
  callbackRef.current = onCreated;

  useEffect(() => {
    map.pm.addControls({
      position: 'topleft',
      drawCircle: false,
      drawPolyline: false,
      drawCircleMarker: false,
      drawText: false,
      drawMarker: true,
      drawPolygon: true,
      drawRectangle: true,
      editMode: true,
      dragMode: true,
      cutPolygon: false,
      removalMode: true,
    });

    const handleCreate = (e: any) => callbackRef.current(e);
    map.on('pm:create', handleCreate);

    return () => {
      map.pm.removeControls();
      map.off('pm:create', handleCreate);
    };
  }, [map]);

  return null;
}

export function ClimateMap({
  location,
  draftBbox,
  onLocationSelect,
  datasets,
  customGeoJSON,
  flyTarget,
}: MapProps) {
  const theme = useAppStore((s) => s.theme);
  const lang = useAppStore((s) => s.lang);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const geoJsonKey = customGeoJSON ? JSON.stringify(customGeoJSON).slice(0, 120) + JSON.stringify(customGeoJSON).length : 'empty';

  const onCreated = (e: any) => {
    const layer = e.layer;
    if (e.shape === 'Polygon' || e.shape === 'Rectangle') {
      const geojson = layer.toGeoJSON();
      const pt = center(geojson);
      const bbx = bbox(geojson) as [number, number, number, number];
      onLocationSelect(
        {
          lat: Number(pt.geometry.coordinates[1].toFixed(5)),
          lng: Number(pt.geometry.coordinates[0].toFixed(5)),
        },
        bbx,
        true
      );
    } else if (e.shape === 'Marker') {
      const ll = layer.getLatLng();
      onLocationSelect({ lat: Number(ll.lat.toFixed(5)), lng: Number(ll.lng.toFixed(5)) }, null, false);
    }
  };

  return (
    <div className="relative w-full h-full">
      <MapContainer
        center={[22, 6]}
        zoom={3}
        scrollWheelZoom={true}
        className="w-full h-full cursor-crosshair"
      >
        <LayersControl position="topright">
          <LayersControl.BaseLayer checked={theme === 'light'} name="Carto Clair (Positron)">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer checked={theme === 'dark'} name="Carto Sombre (Dark Matter)">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="OpenStreetMap">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="Satellite (Esri)">
            <TileLayer
              attribution='&copy; Esri, Maxar, Earthstar Geographics'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            />
          </LayersControl.BaseLayer>
          <LayersControl.BaseLayer name="Relief (OpenTopoMap)">
            <TileLayer
              attribution='&copy; <a href="https://www.opentopomap.org/">OpenTopoMap</a>'
              url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
            />
          </LayersControl.BaseLayer>
        </LayersControl>

        <GeomanControls onCreated={onCreated} />
        <MapEventsBridge onSelect={onLocationSelect} onCursorMove={setCursorCoords} />
        <MapViewSync flyTarget={flyTarget} customGeoJSON={customGeoJSON} />

        {/* Draft point selection */}
        {location && (
          <Marker position={[location.lat, location.lng]} icon={createPinIcon('#dc2626', true)}>
            <Popup>
              <div className="text-xs space-y-1">
                <div className="font-semibold text-slate-900">
                  {lang === 'fr' ? 'Sélection en cours' : 'Current Selection'}
                </div>
                <div className="font-mono text-slate-600 tabular-nums">
                  {location.lat.toFixed(4)}°, {location.lng.toFixed(4)}°
                </div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Draft bounding box preview if polygon drawn */}
        {draftBbox && !customGeoJSON && (
          <Rectangle
            bounds={[
              [draftBbox[1], draftBbox[0]],
              [draftBbox[3], draftBbox[2]],
            ]}
            pathOptions={{ color: '#dc2626', weight: 1.5, dashArray: '4 4', fillOpacity: 0.08 }}
          />
        )}

        {/* Loaded dataset markers with live Köppen popups */}
        {datasets.map((ds) => {
          const diag = ds.fetchedData
            ? computeClimateDiagnostics(ds.fetchedData.time, ds.fetchedData.variables, ds.location.lat)
            : null;
          return (
            <React.Fragment key={ds.id}>
              <Marker
                position={[ds.location.lat, ds.location.lng]}
                icon={createPinIcon(ds.color || '#2563eb', false)}
              >
                <Popup>
                  <div className="text-xs min-w-[180px] space-y-1.5">
                    <div className="font-semibold text-slate-900 text-sm">{ds.name}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {ds.location.lat.toFixed(4)}°, {ds.location.lng.toFixed(4)}° · {ds.startDate} → {ds.endDate}
                    </div>
                    {ds.isLoading && (
                      <div className="text-slate-500 italic">
                        {lang === 'fr' ? 'Extraction NASA POWER...' : 'Fetching NASA POWER...'}
                      </div>
                    )}
                    {diag && (
                      <div className="pt-1.5 border-t border-slate-200 grid grid-cols-2 gap-1.5 font-mono tabular-nums">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Köppen</span>
                          <span className="font-semibold text-slate-900">{diag.koppen.code}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Tann</span>
                          <span className="font-semibold text-red-600">{diag.tAnn.toFixed(1)} °C</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Pann</span>
                          <span className="font-semibold text-blue-600">{diag.pAnn.toFixed(0)} mm</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">
                            {lang === 'fr' ? 'Mois secs' : 'Dry mos'}
                          </span>
                          <span className="font-semibold text-amber-700">{diag.dryMonthsCount}/12</span>
                        </div>
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
              {ds.isPolygon && ds.bbox && (
                <Rectangle
                  bounds={[
                    [ds.bbox[1], ds.bbox[0]],
                    [ds.bbox[3], ds.bbox[2]],
                  ]}
                  pathOptions={{ color: ds.color || '#2563eb', weight: 1.5, fillOpacity: 0.12 }}
                />
              )}
            </React.Fragment>
          );
        })}

        {/* Uploaded GeoJSON / Shapefile layer */}
        {customGeoJSON && (
          <GeoJSON
            key={geoJsonKey}
            data={customGeoJSON}
            style={{ color: '#dc2626', weight: 2, fillColor: '#dc2626', fillOpacity: 0.14 }}
            pointToLayer={(_feature, latlng) => L.marker(latlng, { icon: createPinIcon('#dc2626', false) })}
          />
        )}
      </MapContainer>

      {/* Bottom-left live coordinate readout */}
      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 pointer-events-none flex items-center gap-3">
        <span>
          {cursorCoords
            ? `Lat ${cursorCoords.lat.toFixed(4)}°  ·  Lng ${cursorCoords.lng.toFixed(4)}°`
            : lang === 'fr'
            ? 'Cliquez ou dessinez sur la carte'
            : 'Click or draw on the map'}
        </span>
      </div>
    </div>
  );
}
