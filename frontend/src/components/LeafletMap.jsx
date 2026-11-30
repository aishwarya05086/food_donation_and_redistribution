import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import markerIcon2xUrl from 'leaflet/dist/images/marker-icon-2x.png';
import markerIconUrl from 'leaflet/dist/images/marker-icon.png';
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png';

// Fix Leaflet's default icon path issues in React/Vite.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2xUrl,
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl
});

// Custom SVG Icons for Food, Volunteer, Receiver, and Donor
const donorIcon = L.divIcon({
  className: 'custom-map-icon',
  html: `<div style="background-color: #15803d; color: white; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 6px rgba(0,0,0,0.3); border: 2px solid white; font-weight: bold; font-size: 14px;">🍲</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -17]
});

const receiverIcon = L.divIcon({
  className: 'custom-map-icon',
  html: `<div style="background-color: #2563eb; color: white; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 6px rgba(0,0,0,0.3); border: 2px solid white; font-weight: bold; font-size: 14px;">🏠</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -17]
});

const volunteerIcon = L.divIcon({
  className: 'custom-map-icon',
  html: `<div class="live-pulse-marker" style="background-color: #f59e0b; color: white; border-radius: 50%; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0,0,0,0.4); border: 2.5px solid white; font-weight: bold; font-size: 18px;">🛵</div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 19],
  popupAnchor: [0, -19]
});

const userLocationIcon = L.divIcon({
  className: 'custom-map-icon',
  html: `<div style="background-color: #059669; color: white; border-radius: 50%; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 5px rgba(0,0,0,0.3); border: 2px solid white; font-size: 12px;">📍</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13]
});

export default function LeafletMap({
  center = null,
  zoom = 13,
  markers = [], // array of { lat, lng, title, popup, type: 'donor'|'receiver'|'volunteer'|'user' }
  route = null, // array of [lat, lng] points for drawing polyline
  onLocationSelect = null, // picker mode callback (lat, lng)
  style = { height: '400px' }
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const markerInstancesRef = useRef(new Map());
  const onLocationSelectRef = useRef(onLocationSelect);
  onLocationSelectRef.current = onLocationSelect;

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialCenter = Array.isArray(center) && center.every(Number.isFinite)
        ? center
        : [0, 0];
      const map = L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: Array.isArray(center) ? zoom : 2,
        zoomControl: true
      });

      // OpenStreetMap Tile Layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Zero Hunger Hub',
        maxZoom: 19
      }).addTo(map);

      // Layer groups for markers & route
      markersLayerRef.current = L.layerGroup().addTo(map);
      routeLayerRef.current = L.layerGroup().addTo(map);

      // Click event for coordinate picker
      if (onLocationSelect) {
        map.on('click', (e) => {
          onLocationSelectRef.current?.(e.latlng.lat, e.latlng.lng);
        });
      }

      mapInstanceRef.current = map;
    }

    return () => {
      // Cleanup on unmount
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markerInstancesRef.current.clear();
      }
    };
  }, []);

  // Update Markers
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;

    const activeKeys = new Set();
    const bounds = [];

    markers.forEach((m, index) => {
      if (m.lat == null || m.lng == null || m.lat === '' || m.lng === '') return;
      const latitude = Number(m.lat);
      const longitude = Number(m.lng);
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      ) return;

      let icon = donorIcon;
      if (m.type === 'receiver') icon = receiverIcon;
      else if (m.type === 'volunteer') icon = volunteerIcon;
      else if (m.type === 'user') icon = userLocationIcon;

      const key = m.key || `${m.type || 'marker'}-${index}`;
      activeKeys.add(key);
      let marker = markerInstancesRef.current.get(key);
      if (!marker) {
        marker = L.marker([latitude, longitude], {
          icon,
          draggable: Boolean(onLocationSelect)
        });
        if (onLocationSelect) {
          marker.on('dragend', (event) => {
            const point = event.target.getLatLng();
            onLocationSelectRef.current?.(point.lat, point.lng);
          });
        }
        marker.addTo(markersLayerRef.current);
        markerInstancesRef.current.set(key, marker);
      } else {
        marker.setLatLng([latitude, longitude]);
        marker.setIcon(icon);
      }

      if (m.popup) {
        if (marker.getPopup()) marker.setPopupContent(m.popup);
        else marker.bindPopup(m.popup);
      } else if (marker.getPopup()) {
        marker.unbindPopup();
      }

      bounds.push([latitude, longitude]);
    });

    markerInstancesRef.current.forEach((marker, key) => {
      if (!activeKeys.has(key)) {
        markersLayerRef.current.removeLayer(marker);
        markerInstancesRef.current.delete(key);
      }
    });

    // Fit map bounds if multiple markers
    if (bounds.length > 1 && mapInstanceRef.current) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    } else if (bounds.length === 1 && mapInstanceRef.current) {
      mapInstanceRef.current.setView(bounds[0], zoom);
    }
  }, [markers, zoom]);

  // Update Route Polyline
  useEffect(() => {
    if (!mapInstanceRef.current || !routeLayerRef.current) return;

    routeLayerRef.current.clearLayers();

    if (route && route.length >= 2) {
      // Draw attractive dashed route line
      const polyline = L.polyline(route, {
        color: '#15803d',
        weight: 5,
        opacity: 0.85,
        dashArray: '8, 8',
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(routeLayerRef.current);

      mapInstanceRef.current.fitBounds(polyline.getBounds(), { padding: [50, 50] });
    }
  }, [route]);

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 shadow-sm">
      <div ref={mapContainerRef} style={style} />
      {onLocationSelect && (
        <div className="absolute top-2 right-2 z-[400] bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 shadow-md border border-slate-200">
          📍 Click anywhere on map to set GPS coordinates
        </div>
      )}
    </div>
  );
}
