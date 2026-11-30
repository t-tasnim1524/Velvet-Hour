'use client';

import React, { useEffect, useRef } from 'react';
import type { JourneyLocation } from '@/types/database';

interface InteractiveJourneyMapProps {
  locations: JourneyLocation[];
  selectedLocationId: string | null;
  onSelectLocation: (loc: JourneyLocation) => void;
  onMapClickPick: (coords: { lat: number; lng: number }) => void;
}

declare global {
  interface Window {
    L?: {
      map: (el: HTMLElement, opts?: Record<string, unknown>) => LeafletMap;
      tileLayer: (url: string, opts?: Record<string, unknown>) => {
        addTo: (map: LeafletMap) => void;
      };
      divIcon: (opts: Record<string, unknown>) => unknown;
      marker: (
        coords: [number, number],
        opts?: Record<string, unknown>
      ) => {
        addTo: (layer: LeafletLayerGroup) => {
          on: (ev: string, cb: () => void) => void;
          bindTooltip: (txt: string, opts?: Record<string, unknown>) => void;
        };
      };
      layerGroup: () => LeafletLayerGroup;
    };
  }
}

interface LeafletLayerGroup {
  addTo: (map: LeafletMap) => LeafletLayerGroup;
  clearLayers: () => void;
}

interface LeafletMap {
  setView: (coords: [number, number], zoom: number) => void;
  on: (ev: string, cb: (e: { latlng: { lat: number; lng: number } }) => void) => void;
  remove: () => void;
}

function syncJourneyMarkers(
  L: NonNullable<Window['L']>,
  map: LeafletMap,
  layer: LeafletLayerGroup,
  locations: JourneyLocation[],
  selectedLocationId: string | null,
  onSelectLocation: (loc: JourneyLocation) => void
) {
  layer.clearLayers();

  locations.forEach((loc) => {
    const isSelected = loc.id === selectedLocationId;
    const pinHtml = `
      <div style="
        width: ${isSelected ? '32px' : '26px'};
        height: ${isSelected ? '32px' : '26px'};
        border-radius: 9999px;
        background: ${isSelected ? '#7A161D' : '#4A080C'};
        border: 2.5px solid #D8B98B;
        box-shadow: 0 6px 16px rgba(56,5,8,0.65);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #FAF6F2;
        font-size: 13px;
      ">♥</div>
    `;

    const icon = L.divIcon({
      html: pinHtml,
      className: 'velvet-map-pin',
      iconSize: [isSelected ? 32 : 26, isSelected ? 32 : 26],
      iconAnchor: [isSelected ? 16 : 13, isSelected ? 16 : 13],
    });

    const marker = L.marker([loc.latitude, loc.longitude], { icon }).addTo(
      layer
    );
    marker.bindTooltip(loc.title, { direction: 'top' });
    marker.on('click', () => {
      onSelectLocation(loc);
    });
  });

  const selected = locations.find((l) => l.id === selectedLocationId);
  if (selected) {
    map.setView([selected.latitude, selected.longitude], 11);
  }
}

export function InteractiveJourneyMap({
  locations,
  selectedLocationId,
  onSelectLocation,
  onMapClickPick,
}: InteractiveJourneyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersLayerRef = useRef<LeafletLayerGroup | null>(null);
  const locationsRef = useRef(locations);
  const selectedIdRef = useRef(selectedLocationId);
  const onSelectRef = useRef(onSelectLocation);
  const onMapClickPickRef = useRef(onMapClickPick);

  locationsRef.current = locations;
  selectedIdRef.current = selectedLocationId;
  onSelectRef.current = onSelectLocation;
  onMapClickPickRef.current = onMapClickPick;

  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();

  useEffect(() => {
    let cancelled = false;

    async function ensureLeaflet() {
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      if (!window.L) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.getElementById('leaflet-js');
          if (existing) {
            existing.addEventListener('load', () => resolve());
            return;
          }
          const script = document.createElement('script');
          script.id = 'leaflet-js';
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed to load map library'));
          document.body.appendChild(script);
        });
      }

      if (cancelled || !containerRef.current || !window.L || mapRef.current) {
        return;
      }

      const initialLocations = locationsRef.current;
      const initialCenter: [number, number] = initialLocations[0]
        ? [initialLocations[0].latitude, initialLocations[0].longitude]
        : [35.0, 10.0];
      const initialZoom = initialLocations.length > 0 ? 4 : 2;

      const map = window.L.map(containerRef.current, {
        center: initialCenter,
        zoom: initialZoom,
        zoomControl: true,
      });

      const tileUrl = mapboxToken
        ? `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/{z}/{x}/{y}?access_token=${mapboxToken}`
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

      window.L.tileLayer(tileUrl, {
        attribution: mapboxToken
          ? '© Mapbox © OpenStreetMap'
          : '© OpenStreetMap contributors',
        maxZoom: 19,
        tileSize: mapboxToken ? 512 : 256,
        zoomOffset: mapboxToken ? -1 : 0,
      }).addTo(map);

      const layerGroup = window.L.layerGroup().addTo(map);
      map.on('click', (e) => {
        onMapClickPickRef.current({
          lat: parseFloat(e.latlng.lat.toFixed(5)),
          lng: parseFloat(e.latlng.lng.toFixed(5)),
        });
      });

      mapRef.current = map;
      markersLayerRef.current = layerGroup;

      // Render any saved markers once Leaflet finishes loading
      syncJourneyMarkers(
        window.L,
        map,
        layerGroup,
        locationsRef.current,
        selectedIdRef.current,
        (loc) => onSelectRef.current(loc)
      );
    }

    ensureLeaflet().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [mapboxToken]);

  // Sync markers whenever locations or selection changes
  useEffect(() => {
    const L = window.L;
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!L || !layer || !map) return;

    syncJourneyMarkers(L, map, layer, locations, selectedLocationId, (loc) =>
      onSelectRef.current(loc)
    );
  }, [locations, selectedLocationId]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative w-full h-[420px] sm:h-[480px] rounded-xl overflow-hidden border border-champagne/45 shadow-xl shadow-muted-teal/20 bg-muted-teal">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-full bg-muted-teal/95 border border-champagne/50 px-3 py-1 backdrop-blur-md shadow">
        <span className="font-label text-label-sm text-warm-ivory">
          Click anywhere on the map to pin a place
        </span>
      </div>
    </div>
  );
}
