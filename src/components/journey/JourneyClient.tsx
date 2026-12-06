'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  MapPin,
  Plus,
  Calendar,
  Pencil,
  Trash2,
  Sparkles,
  Heart,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { InteractiveJourneyMap } from '@/components/journey/InteractiveJourneyMap';
import {
  LocationModal,
  MilestoneModal,
} from '@/components/journey/JourneyModals';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { JourneyLocation, JourneyMilestone } from '@/types/database';

interface JourneyClientProps {
  spaceId: string;
  userId: string;
  initialLocations: JourneyLocation[];
  initialMilestones: JourneyMilestone[];
}

export function JourneyClient({
  spaceId,
  userId,
  initialLocations,
  initialMilestones,
}: JourneyClientProps) {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [locations, setLocations] =
    useState<JourneyLocation[]>(initialLocations);
  const [milestones, setMilestones] =
    useState<JourneyMilestone[]>(initialMilestones);

  const [selectedLocation, setSelectedLocation] =
    useState<JourneyLocation | null>(initialLocations[0] ?? null);
  const selectedLocationRef = useRef<JourneyLocation | null>(selectedLocation);
  selectedLocationRef.current = selectedLocation;
  const [locationModalOpen, setLocationModalOpen] = useState(
    searchParams.get('new') === '1'
  );
  const [editingLocation, setEditingLocation] =
    useState<JourneyLocation | null>(null);
  const [pickedCoords, setPickedCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] =
    useState<JourneyMilestone | null>(null);
  const [viewingMilestone, setViewingMilestone] =
    useState<JourneyMilestone | null>(null);

  const refreshJourney = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const [{ data: locs }, { data: miles }] = await Promise.all([
      supabase
        .from('journey_locations')
        .select('*')
        .eq('couple_space_id', spaceId)
        .order('visit_date', { ascending: false }),
      supabase
        .from('journey_milestones')
        .select('*')
        .eq('couple_space_id', spaceId)
        .order('milestone_date', { ascending: true }),
    ]);

    if (locs) {
      const hydrated = await Promise.all(
        (locs as JourneyLocation[]).map(async (loc) => {
          const paths = Array.isArray(loc.photo_paths) ? loc.photo_paths : [];
          const signedPhotos = await Promise.all(
            paths.map(async (p) => {
              const { data } = await supabase.storage
                .from('memory-photos')
                .createSignedUrl(p, 3600);
              return data?.signedUrl ?? '';
            })
          );
          return {
            ...loc,
            signed_photos: signedPhotos.filter(Boolean),
          };
        })
      );
      setLocations(hydrated);
      if (hydrated.length > 0 && !selectedLocationRef.current) {
        setSelectedLocation(hydrated[0]);
      }
    }

    if (miles) {
      setMilestones(miles as JourneyMilestone[]);
    }
  }, [spaceId]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`journey-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'journey_locations',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          refreshJourney();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'journey_milestones',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          refreshJourney();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, refreshJourney]);

  async function handleDeleteLocation(loc: JourneyLocation) {
    if (!confirm(`Remove "${loc.title}" from your map?`)) return;
    const prevLocations = locations;
    const prevSelected = selectedLocation;
    const nextLocations = locations.filter((item) => item.id !== loc.id);
    setLocations(nextLocations);
    if (selectedLocation?.id === loc.id) {
      setSelectedLocation(nextLocations[0] ?? null);
    }

    const supabase = createClient();
    const { error } = await supabase
      .from('journey_locations')
      .delete()
      .eq('id', loc.id);
    if (error) {
      setLocations(prevLocations);
      setSelectedLocation(prevSelected);
      toast(error.message, 'error');
      return;
    }
    toast('Location removed.', 'info');
  }

  async function handleDeleteMilestone(m: JourneyMilestone) {
    if (!confirm(`Remove milestone "${m.title}"?`)) return;
    const prevMilestones = milestones;
    setMilestones((prev) => prev.filter((item) => item.id !== m.id));
    setViewingMilestone(null);

    const supabase = createClient();
    const { error } = await supabase
      .from('journey_milestones')
      .delete()
      .eq('id', m.id);
    if (error) {
      setMilestones(prevMilestones);
      toast(error.message, 'error');
      return;
    }
    toast('Milestone removed.', 'info');
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Burnt Sienna, Antique Rose & Warm Caramel Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#FAF2EC] via-[#EEDDD0] to-[#E3C9B7] border border-[#C28C6E] p-6 sm:p-7 shadow-[0_14px_36px_rgba(61,30,20,0.10)] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-[#8F4128] uppercase tracking-widest">
            Interactive Map &amp; Timeline
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-[#471C12]">
            Our Journey
          </h1>
          <p className="font-quote italic text-quote-md text-[#6E3F30]">
            Every city, café, and milestone plotted across your shared story.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="secondary"
            icon={<Sparkles className="w-4 h-4" />}
            onClick={() => {
              setEditingMilestone(null);
              setMilestoneModalOpen(true);
            }}
          >
            Add Milestone
          </Button>
          <Button
            type="button"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingLocation(null);
              setPickedCoords(null);
              setLocationModalOpen(true);
            }}
          >
            Pin Location
          </Button>
        </div>
      </div>

      {/* Map + Selected Location Popup Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <InteractiveJourneyMap
            locations={locations}
            selectedLocationId={selectedLocation?.id ?? null}
            onSelectLocation={(loc) => setSelectedLocation(loc)}
            onMapClickPick={(coords) => {
              setEditingLocation(null);
              setPickedCoords(coords);
              setLocationModalOpen(true);
            }}
          />
        </div>

        <div className="lg:col-span-4 flex flex-col gap-4">
          {selectedLocation ? (
            <div className="rounded-xl bg-surface-container border border-champagne/40 p-5 shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 font-label text-label-sm text-gold-accent uppercase tracking-wider">
                    <Calendar className="w-3.5 h-3.5" />
                    {selectedLocation.visit_date}
                  </span>
                  <h2 className="font-headline text-headline-md text-heading mt-1">
                    {selectedLocation.title}
                  </h2>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Edit location"
                    onClick={() => {
                      setEditingLocation(selectedLocation);
                      setLocationModalOpen(true);
                    }}
                    className="p-2 rounded-full text-gold-accent hover:text-heading hover:bg-surface-container-high"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete location"
                    onClick={() => handleDeleteLocation(selectedLocation)}
                    className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedLocation.signed_photos &&
                selectedLocation.signed_photos.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {selectedLocation.signed_photos.map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt={selectedLocation.title}
                        className="w-full h-28 object-cover rounded border border-champagne/35"
                      />
                    ))}
                  </div>
                )}

              <p className="font-body text-body-md text-on-surface-variant whitespace-pre-line">
                {selectedLocation.story || 'No story written for this pin yet.'}
              </p>

              <div className="pt-2 border-t border-outline-variant/60 font-label text-label-sm text-on-surface-muted tabular-nums">
                {selectedLocation.latitude.toFixed(4)},{' '}
                {selectedLocation.longitude.toFixed(4)}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<MapPin className="w-6 h-6" />}
              title="No places pinned yet"
              description="Click anywhere on the map or use Pin Location to mark your favorite places."
            />
          )}

          {locations.length > 0 && (
            <div className="rounded-xl bg-surface-container border border-champagne/35 p-4 flex flex-col gap-2 max-h-56 overflow-y-auto shadow-sm">
              <span className="font-label text-label-sm text-gold-accent uppercase tracking-wider">
                Pinned Places ({locations.length})
              </span>
              {locations.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => setSelectedLocation(loc)}
                  className={`text-left rounded-lg px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                    selectedLocation?.id === loc.id
                      ? 'bg-sage/20 border border-sage text-heading'
                      : 'hover:bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  <span className="font-label text-label-md truncate">
                    {loc.title}
                  </span>
                  <span className="font-body text-label-sm text-gold-accent shrink-0">
                    {loc.visit_date}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Relationship Timeline */}
      <section className="rounded-xl bg-surface-container border border-champagne/40 p-6 flex flex-col gap-5 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-label text-label-sm text-rose-accent uppercase tracking-widest">
              Relationship Timeline
            </span>
            <h2 className="font-headline text-headline-md text-heading">
              Milestones Along the Way
            </h2>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingMilestone(null);
              setMilestoneModalOpen(true);
            }}
          >
            Add Milestone
          </Button>
        </div>

        {milestones.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant py-4">
            Add your First Meeting, First Date, First Trip, or Anniversaries to
            build a horizontal keepsake timeline.
          </p>
        ) : (
          <div className="relative overflow-x-auto pb-4">
            <div className="flex items-stretch gap-5 min-w-max pt-3">
              {milestones.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewingMilestone(m)}
                  className="text-left w-64 shrink-0 rounded-xl bg-surface-container-low border border-champagne/40 hover:border-muted-teal p-4 flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-sage/20 border border-sage/45 px-2.5 py-0.5 font-label text-label-sm text-sage-accent">
                      {m.category}
                    </span>
                    <Heart className="w-4 h-4 text-rose-accent" />
                  </div>
                  <div>
                    <h3 className="font-headline text-body-lg text-heading line-clamp-1">
                      {m.title}
                    </h3>
                    <p className="font-body text-body-sm text-on-surface-variant line-clamp-2 mt-1">
                      {m.description || 'Tap to view milestone details'}
                    </p>
                  </div>
                  <span className="font-label text-label-sm text-gold-accent">
                    {m.milestone_date}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modals */}
      <LocationModal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        spaceId={spaceId}
        userId={userId}
        editingLocation={editingLocation}
        pickedCoords={pickedCoords}
        onSaved={refreshJourney}
      />

      <MilestoneModal
        open={milestoneModalOpen}
        onClose={() => setMilestoneModalOpen(false)}
        spaceId={spaceId}
        userId={userId}
        locations={locations}
        editingMilestone={editingMilestone}
        onSaved={refreshJourney}
      />

      <Modal
        open={Boolean(viewingMilestone)}
        onClose={() => setViewingMilestone(null)}
        subtitle={viewingMilestone?.category}
        title={viewingMilestone?.title}
      >
        {viewingMilestone && (
          <div className="flex flex-col gap-4">
            <span className="inline-flex items-center gap-1.5 font-label text-label-md text-gold-accent">
              <Calendar className="w-4 h-4" />
              {viewingMilestone.milestone_date}
            </span>
            <p className="font-body text-body-md text-on-surface whitespace-pre-line">
              {viewingMilestone.description || 'No additional notes written.'}
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/60">
              <Button
                type="button"
                variant="danger"
                size="sm"
                icon={<Trash2 className="w-4 h-4" />}
                onClick={() => handleDeleteMilestone(viewingMilestone)}
              >
                Delete
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<Pencil className="w-4 h-4" />}
                onClick={() => {
                  const m = viewingMilestone;
                  setViewingMilestone(null);
                  setEditingMilestone(m);
                  setMilestoneModalOpen(true);
                }}
              >
                Edit
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
