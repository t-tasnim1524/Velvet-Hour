'use client';

import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, MapPin, Search, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import { dreamDestinationSchema } from '@/lib/validation';
import type { DreamDestination } from '@/types/database';
import type { z } from 'zod';

type DreamDestinationValues = z.infer<typeof dreamDestinationSchema>;

interface DreamDestinationModalProps {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  userId: string;
  editingDestination: DreamDestination | null;
  pickedCoords: { lat: number; lng: number } | null;
  onSaved: (saved: DreamDestination) => void;
}

export function DreamDestinationModal({
  open,
  onClose,
  spaceId,
  userId,
  editingDestination,
  pickedCoords,
  onSaved,
}: DreamDestinationModalProps) {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [existingImagePath, setExistingImagePath] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DreamDestinationValues>({
    resolver: zodResolver(dreamDestinationSchema),
    defaultValues: {
      placeName: '',
      country: '',
      latitude: 35.8989,
      longitude: 14.5146,
      targetDate: null,
      visitedAt: null,
      isVisited: false,
      note: '',
    },
  });

  const isVisited = watch('isVisited');

  useEffect(() => {
    if (editingDestination) {
      reset({
        placeName: editingDestination.place_name,
        country: editingDestination.country,
        latitude: editingDestination.latitude,
        longitude: editingDestination.longitude,
        targetDate: editingDestination.target_date,
        visitedAt: editingDestination.visited_at,
        isVisited: editingDestination.is_visited,
        note: editingDestination.note,
      });
      setExistingImagePath(editingDestination.image_path);
      setImagePreview(editingDestination.signed_image_url ?? null);
    } else {
      reset({
        placeName: '',
        country: '',
        latitude: pickedCoords?.lat ?? 35.8989,
        longitude: pickedCoords?.lng ?? 14.5146,
        targetDate: null,
        visitedAt: null,
        isVisited: false,
        note: '',
      });
      setExistingImagePath(null);
      setImagePreview(null);
    }
    setImageFile(null);
    setSearchTerm('');
  }, [editingDestination, pickedCoords, open, reset]);

  async function handleGeocodeSearch() {
    if (!searchTerm.trim() || searching) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
          searchTerm.trim()
        )}`
      );
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          country?: string;
        };
      }>;
      if (results.length === 0) {
        toast('No matching destination found. Try a city or landmark.', 'info');
        return;
      }
      const match = results[0];
      const addr = match.address;
      const parts = match.display_name.split(',').map((s) => s.trim());
      const place =
        addr?.city || addr?.town || addr?.village || parts[0] || searchTerm.trim();
      const country = addr?.country || parts[parts.length - 1] || '';

      setValue('placeName', place);
      if (country) setValue('country', country);
      setValue('latitude', parseFloat(Number(match.lat).toFixed(5)));
      setValue('longitude', parseFloat(Number(match.lon).toFixed(5)));
      toast(`Found ${place}${country ? `, ${country}` : ''}`, 'success');
    } catch {
      toast(
        'Place search is unavailable right now. Enter details or click the map.',
        'error'
      );
    } finally {
      setSearching(false);
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile('dream-destination-images', file);
    if (!check.valid) {
      toast(check.error, 'error');
      e.target.value = '';
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  async function onSubmit(values: DreamDestinationValues) {
    const supabase = createClient();
    let finalImagePath = existingImagePath;

    if (imageFile) {
      const nextPath = buildSafeStoragePath(
        spaceId,
        imageFile.name,
        imageFile.type
      );
      const { error: uploadErr } = await supabase.storage
        .from('dream-destination-images')
        .upload(nextPath, imageFile, { contentType: imageFile.type });

      if (uploadErr) {
        toast(uploadErr.message, 'error');
        return;
      }

      if (existingImagePath) {
        void supabase.storage
          .from('dream-destination-images')
          .remove([existingImagePath]);
      }
      finalImagePath = nextPath;
    }

    const cleanTargetDate = values.targetDate || null;
    const cleanVisitedAt = values.isVisited
      ? values.visitedAt || new Date().toISOString().slice(0, 10)
      : null;

    if (editingDestination) {
      const { data, error } = await supabase
        .from('dream_destinations')
        .update({
          place_name: values.placeName,
          country: values.country,
          latitude: values.latitude,
          longitude: values.longitude,
          target_date: cleanTargetDate,
          is_visited: values.isVisited,
          visited_at: cleanVisitedAt,
          note: values.note,
          image_path: finalImagePath,
        })
        .eq('id', editingDestination.id)
        .select('*')
        .single();

      if (error || !data) {
        toast(error?.message || 'Could not update destination.', 'error');
        return;
      }

      const row = data as DreamDestination;
      let signedUrl = imagePreview;
      if (row.image_path && !imageFile) {
        const { data: signed } = await supabase.storage
          .from('dream-destination-images')
          .createSignedUrl(row.image_path, 3600);
        signedUrl = signed?.signedUrl ?? signedUrl;
      }
      toast('Dream destination updated!', 'success');
      onSaved({ ...row, signed_image_url: signedUrl ?? undefined });
      onClose();
      return;
    }

    const { data, error } = await supabase
      .from('dream_destinations')
      .insert({
        couple_space_id: spaceId,
        created_by: userId,
        place_name: values.placeName,
        country: values.country,
        latitude: values.latitude,
        longitude: values.longitude,
        target_date: cleanTargetDate,
        is_visited: values.isVisited,
        visited_at: cleanVisitedAt,
        note: values.note,
        image_path: finalImagePath,
      })
      .select('*')
      .single();

    if (error || !data) {
      toast(error?.message || 'Could not save destination.', 'error');
      return;
    }

    const row = data as DreamDestination;
    let signedUrl = imagePreview;
    if (row.image_path) {
      const { data: signed } = await supabase.storage
        .from('dream-destination-images')
        .createSignedUrl(row.image_path, 3600);
      signedUrl = signed?.signedUrl ?? signedUrl;
    }
    toast(`Pinned ${row.place_name} to your Dream Travel Map!`, 'success');
    onSaved({ ...row, signed_image_url: signedUrl ?? undefined });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Dream Travel Map"
      title={
        editingDestination
          ? `Edit ${editingDestination.place_name}`
          : 'Add a Dream Destination'
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        {/* Geocode Place Lookup */}
        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-sm text-champagne">
            Search City or Landmark
          </label>
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <div className="relative flex-1 min-w-0 w-full">
              <Search className="w-4 h-4 text-champagne/80 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleGeocodeSearch();
                  }
                }}
                placeholder="e.g., Santorini, Valletta, Kyoto, Cappadocia..."
                className="w-full rounded-lg bg-input-surface border border-outline-variant pl-9 pr-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={searching}
              onClick={() => void handleGeocodeSearch()}
            >
              Locate
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-heading">
              Location / City
            </label>
            <input
              type="text"
              placeholder="e.g., Mdina"
              {...register('placeName')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
            {errors.placeName && (
              <span className="font-body text-label-sm text-error">
                {errors.placeName.message}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-heading">
              Country
            </label>
            <input
              type="text"
              placeholder="e.g., Malta"
              {...register('country')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
            {errors.country && (
              <span className="font-body text-label-sm text-error">
                {errors.country.message}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">
              Latitude
            </label>
            <input
              type="number"
              step="any"
              {...register('latitude', { valueAsNumber: true })}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm tabular-nums text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">
              Longitude
            </label>
            <input
              type="number"
              step="any"
              {...register('longitude', { valueAsNumber: true })}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm tabular-nums text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-heading">
              Target / Wish Date (Optional)
            </label>
            <input
              type="date"
              {...register('targetDate', {
                setValueAs: (v) => (v ? v : null),
              })}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-lg bg-surface-container-low border border-champagne/30 px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              {...register('isVisited')}
              className="w-4 h-4 accent-champagne"
            />
            <span className="font-label text-label-md text-heading">
              Visited Together
            </span>
          </label>
        </div>

        {isVisited && (
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-champagne">
              Visited Date (Optional)
            </label>
            <input
              type="date"
              {...register('visitedAt', {
                setValueAs: (v) => (v ? v : null),
              })}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
        )}

        <div className="flex flex-col gap-1">
          <label className="font-label text-label-sm text-heading">
            Personal Note
          </label>
          <textarea
            rows={3}
            maxLength={2000}
            {...register('note')}
            placeholder="Why we want to wake up here together, cafés to visit, sunset spots..."
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
          />
        </div>

        {/* Private Image Upload */}
        <div className="flex flex-col gap-2">
          <span className="font-label text-label-sm text-champagne">
            Destination Inspiration Photo (Private)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 rounded-full bg-surface-container-low border border-champagne/40 px-4 py-2 font-label text-label-sm text-heading hover:border-champagne cursor-pointer touch-manipulation">
              <ImagePlus className="w-4 h-4 text-champagne" />
              <span>{imagePreview ? 'Change Photo' : 'Add Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                onChange={handleFilePick}
                className="sr-only"
              />
            </label>
            {imagePreview && (
              <button
                type="button"
                onClick={() => {
                  setImageFile(null);
                  setImagePreview(null);
                  setExistingImagePath(null);
                }}
                className="inline-flex items-center gap-1 text-label-sm font-label text-dusty-rose hover:text-error"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove photo
              </button>
            )}
          </div>
          {imagePreview && (
            <img
              src={imagePreview}
              alt="Destination preview"
              className="w-full h-36 object-cover rounded-lg border border-champagne/35"
            />
          )}
        </div>

        <div className="flex justify-end gap-3 pt-2 border-t border-outline-variant/60">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={isSubmitting}
            icon={<MapPin className="w-4 h-4" />}
          >
            {editingDestination ? 'Save Changes' : 'Save Destination'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
