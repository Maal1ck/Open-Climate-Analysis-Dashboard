import { MapContainer, TileLayer, Marker, useMapEvents, LayersControl, GeoJSON, useMap } from 'react-leaflet';
import { Location } from '../services/nasaPower';
import bbox from '@turf/bbox';
import center from '@turf/center';
import { useEffect } from 'react';
import L from 'leaflet';
import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

interface MapProps {
  location: Location | null;
  onLocationSelect: (loc: Location, bounds?: [number, number, number, number] | null, isPolygon?: boolean) => void;
  markers?: {id: string; location: Location; color?: string}[];
  customGeoJSON?: any;
}

function MapClickHandler({ onSelect }: { onSelect: (loc: Location, bounds?: [number, number, number, number] | null) => void }) {
  useMapEvents({
    click(e) {
      onSelect({ lat: e.latlng.lat, lng: e.latlng.lng }, null);
    },
  });
  return null;
}

function GeomanControls({ onCreated }: { onCreated: (e: any) => void }) {
  const map = useMap();
  useEffect(() => {
    map.pm.addControls({
      position: 'topleft',
      drawCircle: false,
      drawPolyline: false,
      drawCircleMarker: false,
      drawText: false,
      editMode: true,
      dragMode: true,
      cutPolygon: false,
      removalMode: true,
    });

    map.on('pm:create', (e: any) => {
      onCreated(e);
    });

    return () => {
      map.pm.removeControls();
      map.off('pm:create');
    };
  }, [map, onCreated]);
  return null;
}

export function ClimateMap({ location, onLocationSelect, markers = [], customGeoJSON }: MapProps) {
  const centerPos: [number, number] = location ? [location.lat, location.lng] : [20, 0];
  const zoom = location ? 5 : 2;

  const onCreated = (e: any) => {
    const layer = e.layer;
    if (e.shape === 'Polygon' || e.shape === 'Rectangle') {
      const geojson = layer.toGeoJSON();
      const pt = center(geojson);
      const bbx = bbox(geojson) as [number, number, number, number];
      
      onLocationSelect({ 
        lat: pt.geometry.coordinates[1], 
        lng: pt.geometry.coordinates[0] 
      }, bbx, true);
    } else if (e.shape === 'Marker') {
      onLocationSelect({ lat: layer.getLatLng().lat, lng: layer.getLatLng().lng }, null, false);
    }
  };

  return (
    <MapContainer center={centerPos} zoom={zoom} scrollWheelZoom={true} className="w-full h-full rounded-md border border-slate-200">
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="OpenStreetMap">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Satellite">
          <TileLayer
            attribution='Map data: &copy; <a href="https://www.maxar.com/">Maxar</a>'
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          />
        </LayersControl.BaseLayer>
        <LayersControl.BaseLayer name="Terrain">
          <TileLayer
             attribution='Map data: &copy; <a href="https://www.opentopomap.org/">OpenTopoMap</a>'
             url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
          />
        </LayersControl.BaseLayer>
      </LayersControl>

      <GeomanControls onCreated={onCreated} />

      <MapClickHandler onSelect={onLocationSelect} />
      
      {location && <Marker position={[location.lat, location.lng]} />}
      
      {markers.map(m => (
        <Marker key={m.id} position={[m.location.lat, m.location.lng]} />
      ))}

      {customGeoJSON && (
        <GeoJSON 
           data={customGeoJSON} 
           style={{ color: '#3b82f6', weight: 2, fillOpacity: 0.2 }}
        />
      )}
    </MapContainer>
  );
}
