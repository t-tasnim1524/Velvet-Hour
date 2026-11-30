'use client';

import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Search, MapPin, ImagePlus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { locationSchema, milestoneSchema } from '@/lib/validation';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import type { JourneyLocation, JourneyMilestone } from '@/types/database';
import type { z } from 'zod';

type LocationValues = z.infer<typeof locationSchema>;
type MilestoneValues = z.infer<typeof milestoneSchema>;

export const MILESTONE_CATEGORIES: JourneyMilestone['category'][] = [
  'First Meeting',
  'First Date',
  'First Trip',
  'Special Moments',
  'Anniversaries',
  'Custom Milestones',
];

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  userId: string;
  editingLocation: JourneyLocation | null;
  pickedCoords: { lat: number; lng: number } | null;
  onSaved: () => Promise<void>;
}

export function LocationModal({
  open,
  onClose,
  spaceId,
  userId,
  editingLocation,
  pickedCoords,
  onSaved,
}: LocationModalProps) {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [existingPaths, setExistingPaths] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LocationValues>({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      title: '',
      latitude: 48.8566,
      longitude: 2.3522,
      visitDate: new Date().toISOString().slice(0, 10),
      story: '',
    },
  });

  useEffect(() => {
    if (editingLocation) {
      reset({
        title: editingLocation.title,
        latitude: editingLocation.latitude,
        longitude: editingLocation.longitude,
        visitDate: editingLocation.visit_date,
        story: editingLocation.story,
      });
      setExistingPaths(editingLocation.photo_paths ?? []);
    } else {
      reset({
        title: '',
        latitude: pickedCoords?.lat ?? 48.8566,
        longitude: pickedCoords?.lng ?? 2.3522,
        visitDate: new Date().toISOString().slice(0, 10),
        story: '',
      });
      setExistingPaths([]);
    }
    setNewFiles([]);
  }, [editingLocation, pickedCoords, open, reset]);

  async function handleGeocodeSearch() {
    if (!searchTerm.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchTerm.trim()
        )}`
      );
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
      }>;
      if (results.length === 0) {
        toast('No matching place found. Try a city or landmark name.', 'info');
        return;
      }
      const match = results[0];
      setValue('latitude', parseFloat(Number(match.lat).toFixed(5)));
      setValue('longitude', parseFloat(Number(match.lon).toFixed(5)));
      setValue('title', match.display_name.split(',')[0] || searchTerm);
      toast('Coordinates filled from search!', 'success');
    } catch {
      toast('Location search unavailable right now. Enter coordinates or click the map.', 'error');
    } finally {
      setSearching(false);
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    const valid: File[] = [];
    for (const file of picked) {
      const check = validateUploadFile('memory-photos', file);
      if (!check.valid) {
        toast(`${file.name}: ${check.error}`, 'error');
        continue;
      }
      valid.push(file);
    }
    setNewFiles((prev) => [...prev, ...valid]);
  }

  async function onSubmit(values: LocationValues) {
    const supabase = createClient();
    const uploadedPaths = [...existingPaths];

    for (const file of newFiles) {
      const path = buildSafeStoragePath(spaceId, file.name, file.type);
      const { error } = await supabase.storage
        .from('memory-photos')
        .upload(path, file, { contentType: file.type });
      if (!error) {
        uploadedPaths.push(path);
      }
    }

    if (editingLocation) {
      const { error } = await supabase
        .from('journey_locations')
        .update({
          title: values.title,
          latitude: values.latitude,
          longitude: values.longitude,
          visit_date: values.visitDate,
          story: values.story,
          photo_paths: uploadedPaths,
        })
        .eq('id', editingLocation.id);

      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Location updated on your map.', 'success');
    } else {
      const { error } = await supabase.from('journey_locations').insert({
        couple_space_id: spaceId,
        created_by: userId,
        title: values.title,
        latitude: values.latitude,
        longitude: values.longitude,
        visit_date: values.visitDate,
        story: values.story,
        photo_paths: uploadedPaths,
      });

      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('New place pinned to Our Journey!', 'success');
    }

    await onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Our Journey"
      title={editingLocation ? 'Edit Pinned Location' : 'Pin a Special Place'}
    >
      <div className="flex flex-col gap-4">
        {/* Search Place */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search city, café, or landmark..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={searching}
            onClick={handleGeocodeSearch}
          >
            Find
          </Button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md text-heading">
                Location Title
              </label>
              <input
                type="text"
                placeholder="e.g. Rue Cler Café"
                {...register('title')}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
              />
              {errors.title && (
                <p className="text-label-sm text-error">
                  {errors.title.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md text-heading">
                Visit Date
              </label>
              <input
                type="date"
                {...register('visitDate')}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm text-on-surface-variant flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-gold-accent" />
                Latitude
              </label>
              <input
                type="number"
                step="any"
                {...register('latitude', { valueAsNumber: true })}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface tabular-nums focus:outline-none focus:border-champagne"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-sm text-on-surface-variant flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-gold-accent" />
                Longitude
              </label>
              <input
                type="number"
                step="any"
                {...register('longitude', { valueAsNumber: true })}
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface tabular-nums focus:outline-none focus:border-champagne"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Story of This Place
            </label>
            <textarea
              rows={3}
              placeholder="What happened here that made it unforgettable?"
              {...register('story')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-surface-container-low border border-outline-variant px-4 py-2 font-label text-label-sm text-heading hover:border-champagne">
              <ImagePlus className="w-4 h-4 text-gold-accent" />
              <span>
                Upload Photos ({newFiles.length + existingPaths.length})
              </span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFilePick}
                className="hidden"
              />
            </label>
            {existingPaths.length > 0 && (
              <button
                type="button"
                onClick={() => setExistingPaths([])}
                className="inline-flex items-center gap-1 text-label-sm text-error hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear existing photos
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/60">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editingLocation ? 'Update Location' : 'Pin Location'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

interface MilestoneModalProps {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  userId: string;
  locations: JourneyLocation[];
  editingMilestone: JourneyMilestone | null;
  onSaved: () => Promise<void>;
}

export function MilestoneModal({
  open,
  onClose,
  spaceId,
  userId,
  locations,
  editingMilestone,
  onSaved,
}: MilestoneModalProps) {
  const { toast } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MilestoneValues>({
    resolver: zodResolver(milestoneSchema),
    defaultValues: {
      title: '',
      category: 'First Meeting',
      milestoneDate: new Date().toISOString().slice(0, 10),
      description: '',
      locationId: null,
    },
  });

  useEffect(() => {
    if (editingMilestone) {
      reset({
        title: editingMilestone.title,
        category: editingMilestone.category,
        milestoneDate: editingMilestone.milestone_date,
        description: editingMilestone.description,
        locationId: editingMilestone.location_id,
      });
    } else {
      reset({
        title: '',
        category: 'First Meeting',
        milestoneDate: new Date().toISOString().slice(0, 10),
        description: '',
        locationId: null,
      });
    }
  }, [editingMilestone, open, reset]);

  async function onSubmit(values: MilestoneValues) {
    const supabase = createClient();
    const payload = {
      title: values.title,
      category: values.category,
      milestone_date: values.milestoneDate,
      description: values.description,
      location_id: values.locationId || null,
    };

    if (editingMilestone) {
      const { error } = await supabase
        .from('journey_milestones')
        .update(payload)
        .eq('id', editingMilestone.id);
      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Milestone updated.', 'success');
    } else {
      const { error } = await supabase.from('journey_milestones').insert({
        ...payload,
        couple_space_id: spaceId,
        created_by: userId,
      });
      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Milestone added to your timeline!', 'success');
    }

    await onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Timeline"
      title={editingMilestone ? 'Edit Milestone' : 'Add Relationship Milestone'}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Category
            </label>
            <select
              {...register('category')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            >
              {MILESTONE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Date
            </label>
            <input
              type="date"
              {...register('milestoneDate')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-md text-heading">
            Milestone Title
          </label>
          <input
            type="text"
            placeholder="e.g. Our First Rainy Coffee"
            {...register('title')}
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
          {errors.title && (
            <p className="text-label-sm text-error">{errors.title.message}</p>
          )}
        </div>

        {locations.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Link to Pinned Place (Optional)
            </label>
            <select
              {...register('locationId')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            >
              <option value="">None</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-md text-heading">
            Memory Note
          </label>
          <textarea
            rows={3}
            placeholder="Write a reflection for this milestone..."
            {...register('description')}
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/60">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {editingMilestone ? 'Save Changes' : 'Add Milestone'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
