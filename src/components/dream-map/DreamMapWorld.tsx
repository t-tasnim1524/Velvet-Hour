'use client';

import React, { useEffect, useRef } from 'react';
import type { DreamDestination } from '@/types/database';

interface DreamMapWorldProps {
  destinations: DreamDestination[];
  selectedId: string | null;
  onSelectDestination: (dest: DreamDestination) => void;
  onMapClickPick: (coords: { lat: number; lng: number }) => void;
}

interface LeafletLayerGroup {
  addTo: (map: LeafletMap) => LeafletLayerGroup;
  clearLayers: () => void;
}

interface LeafletMap {
  setView: (coords: [number, number], zoom: number) => void;
  on: (
    ev: string,
    cb: (e: { latlng: { lat: number; lng: number } }) => void
  ) => void;
  remove: () => void;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function syncDreamMarkers(
  L: NonNullable<Window['L']>,
  map: LeafletMap,
  layer: LeafletLayerGroup,
  destinations: DreamDestination[],
  selectedId: string | null,
  onSelect: (dest: DreamDestination) => void
) {
  layer.clearLayers();

  destinations.forEach((dest) => {
    const isSelected = dest.id === selectedId;
    const size = isSelected ? 34 : 28;
    const bg = dest.is_visited
      ? '#D8B98B'
      : isSelected
      ? '#7A161D'
      : '#4A080C';
    const fg = dest.is_visited ? '#380508' : '#FAF6F2';
    const border = dest.is_visited ? '#FAF6F2' : '#D8B98B';
    const glyph = dest.is_visited ? '✓' : '♡';

    const pinHtml = `
      <div style="
        width: ${size}px;
        height: ${size}px;
        border-radius: 9999px;
        background: ${bg};
        border: 2.5px solid ${border};
        box-shadow: 0 6px 18px rgba(33, 23, 28, 0.72);
        display: flex;
        align-items: center;
        justify-content: center;
        color: ${fg};
        font-weight: 700;
        font-size: ${isSelected ? '15px' : '13px'};
      ">${glyph}</div>
    `;

    const icon = L.divIcon({
      html: pinHtml,
      className: 'velvet-dream-pin',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });

    const marker = L.marker([dest.latitude, dest.longitude], { icon }).addTo(
      layer
    );
    marker.bindTooltip(
      `${escapeHtml(dest.place_name)}, ${escapeHtml(dest.country)}`,
      { direction: 'top' }
    );
    marker.on('click', () => {
      onSelect(dest);
    });
  });

  const selected = destinations.find((d) => d.id === selectedId);
  if (selected) {
    map.setView([selected.latitude, selected.longitude], 5);
  }
}

export function DreamMapWorld({
  destinations,
  selectedId,
  onSelectDestination,
  onMapClickPick,
}: DreamMapWorldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LeafletLayerGroup | null>(null);

  const destinationsRef = useRef(destinations);
  const selectedIdRef = useRef(selectedId);
  const onSelectRef = useRef(onSelectDestination);
  const onPickRef = useRef(onMapClickPick);

  destinationsRef.current = destinations;
  selectedIdRef.current = selectedId;
  onSelectRef.current = onSelectDestination;
  onPickRef.current = onMapClickPick;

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
            if (window.L) {
              resolve();
              return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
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

      const map = window.L.map(containerRef.current, {
        center: [24.0, 18.0],
        zoom: 2,
        minZoom: 2,
        worldCopyJump: true,
        zoomControl: true,
      });

      const tileUrl = mapboxToken
        ? `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/{z}/{x}/{y}?access_token=${mapboxToken}`
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

      window.L.tileLayer(tileUrl, {
        attribution: mapboxToken
          ? '© Mapbox © OpenStreetMap'
          : '© OpenStreetMap contributors',
        maxZoom: 18,
        tileSize: mapboxToken ? 512 : 256,
        zoomOffset: mapboxToken ? -1 : 0,
      }).addTo(map);

      const layerGroup = window.L.layerGroup().addTo(map);
      map.on('click', (e) => {
        onPickRef.current({
          lat: parseFloat(e.latlng.lat.toFixed(5)),
          lng: parseFloat(e.latlng.lng.toFixed(5)),
        });
      });

      mapRef.current = map;
      layerRef.current = layerGroup;

      syncDreamMarkers(
        window.L,
        map,
        layerGroup,
        destinationsRef.current,
        selectedIdRef.current,
        (dest) => onSelectRef.current(dest)
      );
    }

    ensureLeaflet().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [mapboxToken]);

  useEffect(() => {
    const L = window.L;
    const layer = layerRef.current;
    const map = mapRef.current;
    if (!L || !layer || !map) return;

    syncDreamMarkers(L, map, layer, destinations, selectedId, (dest) =>
      onSelectRef.current(dest)
    );
  }, [destinations, selectedId]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative w-full h-[380px] sm:h-[460px] rounded-2xl overflow-hidden border border-champagne/40 shadow-2xl shadow-dark-wine/60 bg-dark-wine">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="pointer-events-none absolute top-3 right-3 z-10 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-midnight-plum/90 border border-champagne/45 px-3 py-1 font-label text-label-sm text-warm-ivory shadow">
          ♡ Dreaming • ✓ Visited Together
        </span>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-midnight-plum/85 border border-champagne/35 px-3 py-1">
        <span className="font-label text-[11px] text-champagne">
          Tap anywhere on the world map to pin a dream destination
        </span>
      </div>
    </div>
  );
}
