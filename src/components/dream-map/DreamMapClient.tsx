'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Compass,
  Globe2,
  Heart,
  MapPin,
  Pencil,
  Plane,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { DreamDestination } from '@/types/database';
import { DreamMapWorld } from '@/components/dream-map/DreamMapWorld';
import { DreamDestinationModal } from '@/components/dream-map/DreamDestinationModal';

interface DreamMapClientProps {
  spaceId: string;
  userId: string;
  initialDestinations: DreamDestination[];
}

type FilterMode = 'all' | 'bucket' | 'visited' | 'timeline';

export function DreamMapClient({
  spaceId,
  userId,
  initialDestinations,
}: DreamMapClientProps) {
  const { toast } = useToast();
  const [destinations, setDestinations] =
    useState<DreamDestination[]>(initialDestinations);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialDestinations[0]?.id ?? null
  );
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDest, setEditingDest] = useState<DreamDestination | null>(null);
  const [pickedCoords, setPickedCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const hydrateSignedImage = useCallback(
    async (row: DreamDestination): Promise<DreamDestination> => {
      if (!row.image_path) return row;
      try {
        const res = await fetch('/api/storage/signed-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bucket: 'dream-destination-images',
            path: row.image_path,
          }),
        });
        if (!res.ok) return row;
        const json = await res.json();
        return {
          ...row,
          signed_image_url:
            typeof json.signedUrl === 'string' ? json.signedUrl : null,
        };
      } catch {
        return row;
      }
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`dream-map-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'dream_destinations',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        async (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setDestinations((prev) => prev.filter((d) => d.id !== removedId));
            setSelectedId((prev) => (prev === removedId ? null : prev));
            return;
          }

          const raw = payload.new as DreamDestination;
          const hydrated = await hydrateSignedImage(raw);
          setDestinations((prev) => {
            const exists = prev.some((d) => d.id === hydrated.id);
            if (!exists) return [hydrated, ...prev];
            return prev.map((d) =>
              d.id === hydrated.id
                ? {
                    ...hydrated,
                    signed_image_url:
                      hydrated.signed_image_url || d.signed_image_url,
                  }
                : d
            );
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, hydrateSignedImage]);

  const stats = useMemo(() => {
    const visited = destinations.filter((d) => d.is_visited);
    const dreaming = destinations.filter((d) => !d.is_visited);
    const countries = new Set(
      destinations.map((d) => d.country.trim().toLowerCase()).filter(Boolean)
    );
    return {
      total: destinations.length,
      visitedCount: visited.length,
      dreamCount: dreaming.length,
      countryCount: countries.size,
    };
  }, [destinations]);

  const filteredDestinations = useMemo(() => {
    if (filterMode === 'bucket') {
      return destinations.filter((d) => !d.is_visited);
    }
    if (filterMode === 'visited') {
      return destinations.filter((d) => d.is_visited);
    }
    if (filterMode === 'timeline') {
      return [...destinations].sort((a, b) => {
        const da = a.visited_at || a.target_date || a.created_at;
        const db = b.visited_at || b.target_date || b.created_at;
        return db.localeCompare(da);
      });
    }
    return destinations;
  }, [destinations, filterMode]);

  const selectedDestination = useMemo(
    () =>
      destinations.find((d) => d.id === selectedId) ??
      filteredDestinations[0] ??
      null,
    [destinations, selectedId, filteredDestinations]
  );

  async function handleToggleVisited(dest: DreamDestination) {
    const nextVisited = !dest.is_visited;
    const nextVisitedAt = nextVisited
      ? dest.visited_at || new Date().toISOString().slice(0, 10)
      : null;
    const previous = destinations;

    setDestinations((prev) =>
      prev.map((d) =>
        d.id === dest.id
          ? { ...d, is_visited: nextVisited, visited_at: nextVisitedAt }
          : d
      )
    );

    const supabase = createClient();
    const { error } = await supabase
      .from('dream_destinations')
      .update({ is_visited: nextVisited, visited_at: nextVisitedAt })
      .eq('id', dest.id);

    if (error) {
      setDestinations(previous);
      toast(error.message, 'error');
      return;
    }

    toast(
      nextVisited
        ? `Marked "${dest.place_name}" as Visited Together!`
        : `Moved "${dest.place_name}" back to your Dream Bucket List.`,
      nextVisited ? 'success' : 'info'
    );
  }

  async function handleDelete(dest: DreamDestination) {
    if (!confirm(`Remove "${dest.place_name}, ${dest.country}" from your map?`)) {
      return;
    }
    const previous = destinations;
    setDestinations((prev) => prev.filter((d) => d.id !== dest.id));
    if (selectedId === dest.id) {
      setSelectedId(null);
    }

    const supabase = createClient();
    const { error } = await supabase
      .from('dream_destinations')
      .delete()
      .eq('id', dest.id);

    if (error) {
      setDestinations(previous);
      toast(error.message, 'error');
      return;
    }

    if (dest.image_path) {
      void supabase.storage
        .from('dream-destination-images')
        .remove([dest.image_path]);
    }
    toast('Destination removed.', 'info');
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Dusty Terracotta & Sand Beige Header */}
      <header className="rounded-2xl bg-gradient-to-br from-[#FAF3EC] via-[#EDE0D3] to-[#E3CEBA] border border-[#C4977E] p-6 sm:p-8 shadow-[0_14px_38px_rgba(59,33,24,0.10)] flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-2xl">
          <span className="font-label text-label-sm uppercase tracking-[0.2em] text-[#964532] flex items-center gap-2">
            <Globe2 className="w-3.5 h-3.5" />
            Our Shared Horizons
          </span>
          <h1 className="font-display text-display-md sm:text-display-lg text-[#421C16] leading-tight">
            Dream Travel Map
          </h1>
          <p className="font-quote italic text-quote-md text-[#6B4538]">
            Cities we dream of wandering together, side by side with the places
            our footsteps already touched.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button
            type="button"
            size="lg"
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingDest(null);
              setPickedCoords(null);
              setModalOpen(true);
            }}
          >
            Add Destination
          </Button>
        </div>
      </header>

      {/* Compact Stats Row */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4 text-center">
          <span className="font-display text-headline-md text-champagne tabular-nums block">
            {stats.dreamCount}
          </span>
          <span className="font-label text-label-sm text-on-surface-variant">
            Dream Bucket List
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4 text-center">
          <span className="font-display text-headline-md text-success tabular-nums block">
            {stats.visitedCount}
          </span>
          <span className="font-label text-label-sm text-on-surface-variant">
            Visited Together
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4 text-center">
          <span className="font-display text-headline-md text-heading tabular-nums block">
            {stats.countryCount}
          </span>
          <span className="font-label text-label-sm text-on-surface-variant">
            Countries
          </span>
        </div>
      </div>

      {/* Interactive World Map + Spotlight Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <DreamMapWorld
            destinations={destinations}
            selectedId={selectedDestination?.id ?? null}
            onSelectDestination={(dest) => setSelectedId(dest.id)}
            onMapClickPick={(coords) => {
              setEditingDest(null);
              setPickedCoords(coords);
              setModalOpen(true);
            }}
          />
        </div>

        <div className="lg:col-span-4 flex flex-col gap-4">
          {selectedDestination ? (
            <div className="rounded-2xl bg-surface-container border border-champagne/40 p-5 shadow-xl shadow-dark-wine/40 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-label text-label-sm border ${
                      selectedDestination.is_visited
                        ? 'bg-success/15 border-success/45 text-success'
                        : 'bg-[#75252D] border-[#75252D] text-[#FAF3EC]'
                    }`}
                  >
                    {selectedDestination.is_visited ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Visited Together
                      </>
                    ) : (
                      <>
                        <Plane className="w-3.5 h-3.5" />
                        Dream Bucket List
                      </>
                    )}
                  </span>
                  <h2 className="font-headline text-headline-md text-heading mt-2 break-words">
                    {selectedDestination.place_name}
                  </h2>
                  <p className="font-label text-label-md text-champagne/90">
                    {selectedDestination.country}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Edit destination"
                    onClick={() => {
                      setEditingDest(selectedDestination);
                      setPickedCoords(null);
                      setModalOpen(true);
                    }}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-full text-champagne hover:bg-surface-container-high transition-colors touch-manipulation"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete destination"
                    onClick={() => void handleDelete(selectedDestination)}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-full text-on-surface-muted hover:text-error hover:bg-error/10 transition-colors touch-manipulation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedDestination.signed_image_url && (
                <img
                  src={selectedDestination.signed_image_url}
                  alt={selectedDestination.place_name}
                  className="w-full h-44 object-cover rounded-xl border border-champagne/30"
                />
              )}

              {(selectedDestination.target_date ||
                selectedDestination.visited_at) && (
                <div className="flex items-center gap-2 text-label-sm font-label text-rose-accent">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    {selectedDestination.is_visited &&
                    selectedDestination.visited_at
                      ? `Visited on ${selectedDestination.visited_at}`
                      : `Dream date: ${selectedDestination.target_date}`}
                  </span>
                </div>
              )}

              <p className="font-body text-body-md text-on-surface-variant whitespace-pre-line">
                {selectedDestination.note ||
                  'Write what you both want to experience here together.'}
              </p>

              <Button
                type="button"
                variant={selectedDestination.is_visited ? 'secondary' : 'primary'}
                size="sm"
                icon={
                  selectedDestination.is_visited ? (
                    <Heart className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )
                }
                onClick={() => void handleToggleVisited(selectedDestination)}
              >
                {selectedDestination.is_visited
                  ? 'Move to Dream Bucket List'
                  : 'Mark as Visited Together'}
              </Button>
            </div>
          ) : (
            <EmptyState
              icon={<Compass className="w-6 h-6" />}
              title="Pin your first dream place"
              description="Tap anywhere on the map or use Add Destination to start building your shared travel bucket list."
            />
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `All Places (${stats.total})` },
            { id: 'bucket', label: `Shared Bucket List (${stats.dreamCount})` },
            { id: 'visited', label: `Visited Together (${stats.visitedCount})` },
            { id: 'timeline', label: 'Travel Timeline' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilterMode(item.id)}
            className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors touch-manipulation ${
              filterMode === item.id
                ? 'bg-primary text-on-primary border-soft-ivory'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Destination Cards / Timeline */}
      {filteredDestinations.length === 0 ? (
        <EmptyState
          icon={<MapPin className="w-6 h-6" />}
          title="No destinations in this view yet"
          description="Pin a dream city, island, or café either partner hopes to see together."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingDest(null);
                setPickedCoords(null);
                setModalOpen(true);
              }}
            >
              Pin First Destination
            </Button>
          }
        />
      ) : filterMode === 'timeline' ? (
        <div className="relative pl-6 border-l-2 border-champagne/40 flex flex-col gap-5">
          {filteredDestinations.map((dest) => (
            <div
              key={dest.id}
              onClick={() => setSelectedId(dest.id)}
              className="relative rounded-xl bg-surface-container border border-champagne/35 p-5 cursor-pointer hover:border-champagne transition-colors"
            >
              <span
                className={`absolute -left-[33px] top-6 w-4 h-4 rounded-full border-2 border-[#75252D] ${
                  dest.is_visited ? 'bg-[#536446] border-[#536446]' : 'bg-[#FAF3EC]'
                }`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="font-label text-label-sm text-champagne">
                  {dest.visited_at
                    ? `Visited · ${dest.visited_at}`
                    : dest.target_date
                    ? `Dream Date · ${dest.target_date}`
                    : 'Someday Soon'}
                </span>
                <span className="font-label text-label-sm text-on-surface-muted">
                  {dest.country}
                </span>
              </div>
              <h3 className="font-headline text-headline-md text-heading">
                {dest.place_name}
              </h3>
              {dest.note && (
                <p className="font-body text-body-sm text-on-surface-variant mt-1 line-clamp-2">
                  {dest.note}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDestinations.map((dest) => {
            const isSelected = selectedDestination?.id === dest.id;
            return (
              <article
                key={dest.id}
                onClick={() => setSelectedId(dest.id)}
                className={`rounded-2xl bg-surface-container border p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-champagne ring-1 ring-champagne/60'
                    : 'border-champagne/30 hover:border-champagne/65'
                }`}
              >
                <div className="flex flex-col gap-3">
                  {dest.signed_image_url && (
                    <img
                      src={dest.signed_image_url}
                      alt={dest.place_name}
                      className="w-full h-36 object-cover rounded-xl border border-champagne/25"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-label text-[11px] border ${
                        dest.is_visited
                          ? 'bg-success/15 border-success/45 text-success'
                          : 'bg-[#EDE0D3] border-[#A6523E]/40 text-[#75252D]'
                      }`}
                    >
                      {dest.is_visited ? 'Visited Together' : 'Dream List'}
                    </span>
                    {(dest.visited_at || dest.target_date) && (
                      <span className="font-label text-[11px] text-on-surface-muted">
                        {dest.visited_at || dest.target_date}
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-headline text-headline-md text-heading">
                      {dest.place_name}
                    </h3>
                    <p className="font-label text-label-sm text-champagne/85">
                      {dest.country}
                    </p>
                  </div>
                  {dest.note && (
                    <p className="font-body text-body-sm text-on-surface-variant line-clamp-3">
                      {dest.note}
                    </p>
                  )}
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant/50"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleVisited(dest)}
                    className="font-label text-label-sm text-champagne hover:text-heading transition-colors touch-manipulation"
                  >
                    {dest.is_visited ? 'Mark Dream' : 'Visited Together ✓'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${dest.place_name}`}
                      onClick={() => {
                        setEditingDest(dest);
                        setPickedCoords(null);
                        setModalOpen(true);
                      }}
                      className="p-1.5 rounded-full text-champagne hover:bg-surface-container-high"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${dest.place_name}`}
                      onClick={() => void handleDelete(dest)}
                      className="p-1.5 rounded-full text-on-surface-muted hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <DreamDestinationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        spaceId={spaceId}
        userId={userId}
        editingDestination={editingDest}
        pickedCoords={pickedCoords}
        onSaved={(saved) => {
          setDestinations((prev) => {
            const exists = prev.some((d) => d.id === saved.id);
            if (!exists) return [saved, ...prev];
            return prev.map((d) => (d.id === saved.id ? saved : d));
          });
          setSelectedId(saved.id);
        }}
      />
    </div>
  );
}
