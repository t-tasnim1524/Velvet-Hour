'use client';

import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, MapPin, Calendar, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { memorySchema } from '@/lib/validation';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import type { Memory, MemoryPhoto } from '@/types/database';
import type { z } from 'zod';

type MemoryFormValues = z.infer<typeof memorySchema>;

interface MemoryModalProps {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  userId: string;
  editingMemory: Memory | null;
  onSaved: () => Promise<void>;
}

export function MemoryModal({
  open,
  onClose,
  spaceId,
  userId,
  editingMemory,
  onSaved,
}: MemoryModalProps) {
  const { toast } = useToast();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [existingPhotos, setExistingPhotos] = useState<MemoryPhoto[]>([]);
  const [removingPhotoId, setRemovingPhotoId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MemoryFormValues>({
    resolver: zodResolver(memorySchema),
    defaultValues: {
      title: '',
      caption: '',
      description: '',
      memoryDate: new Date().toISOString().slice(0, 10),
      location: '',
    },
  });

  useEffect(() => {
    if (editingMemory) {
      reset({
        title: editingMemory.title,
        caption: editingMemory.caption,
        description: editingMemory.description,
        memoryDate: editingMemory.memory_date,
        location: editingMemory.location,
      });
      setExistingPhotos(editingMemory.photos ?? []);
    } else {
      reset({
        title: '',
        caption: '',
        description: '',
        memoryDate: new Date().toISOString().slice(0, 10),
        location: '',
      });
      setExistingPhotos([]);
    }
    setSelectedFiles([]);
    setPreviews([]);
  }, [editingMemory, open, reset]);

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    const validFiles: File[] = [];
    const newPreviews: string[] = [];

    for (const file of files) {
      const check = validateUploadFile('memory-photos', file);
      if (!check.valid) {
        toast(`${file.name}: ${check.error}`, 'error');
        continue;
      }
      validFiles.push(file);
      newPreviews.push(URL.createObjectURL(file));
    }

    setSelectedFiles((prev) => [...prev, ...validFiles]);
    setPreviews((prev) => [...prev, ...newPreviews]);
  }

  async function handleRemoveExistingPhoto(photo: MemoryPhoto) {
    setRemovingPhotoId(photo.id);
    try {
      const supabase = createClient();
      await supabase.storage.from('memory-photos').remove([photo.storage_path]);
      await supabase.from('memory_photos').delete().eq('id', photo.id);
      setExistingPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      toast('Photo removed from memory.', 'info');
    } finally {
      setRemovingPhotoId(null);
    }
  }

  async function onSubmit(values: MemoryFormValues) {
    const supabase = createClient();

    let memoryId = editingMemory?.id;

    if (editingMemory) {
      const { error } = await supabase
        .from('memories')
        .update({
          title: values.title,
          caption: values.caption,
          description: values.description,
          memory_date: values.memoryDate,
          location: values.location,
        })
        .eq('id', editingMemory.id);

      if (error) {
        toast(error.message, 'error');
        return;
      }
    } else {
      const { data: inserted, error } = await supabase
        .from('memories')
        .insert({
          couple_space_id: spaceId,
          created_by: userId,
          title: values.title,
          caption: values.caption,
          description: values.description,
          memory_date: values.memoryDate,
          location: values.location,
        })
        .select('id')
        .single();

      if (error || !inserted) {
        toast(error?.message || 'Could not save memory.', 'error');
        return;
      }
      memoryId = inserted.id;
    }

    if (memoryId && selectedFiles.length > 0) {
      const startOrder = existingPhotos.length;
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const storagePath = buildSafeStoragePath(spaceId, file.name, file.type);
        const { error: uploadErr } = await supabase.storage
          .from('memory-photos')
          .upload(storagePath, file, { contentType: file.type });

        if (uploadErr) {
          toast(`Upload failed for ${file.name}: ${uploadErr.message}`, 'error');
          continue;
        }

        await supabase.from('memory_photos').insert({
          memory_id: memoryId,
          couple_space_id: spaceId,
          storage_path: storagePath,
          caption: values.caption,
          sort_order: startOrder + i,
        });
      }
    }

    toast(
      editingMemory
        ? 'Memory updated in your scrapbook.'
        : 'New memory pressed into your book!',
      'success'
    );
    await onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Our Memory Book"
      title={editingMemory ? 'Edit Memory' : 'Preserve a New Memory'}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="memory-title"
            className="font-label text-label-md text-heading"
          >
            Memory Title
          </label>
          <input
            id="memory-title"
            type="text"
            placeholder="e.g. Autumn in Kyoto"
            {...register('title')}
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
          {errors.title && (
            <p className="text-label-sm text-error">{errors.title.message}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="memory-date"
              className="font-label text-label-md text-heading flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-gold-accent" />
              <span>Memory Date</span>
            </label>
            <input
              id="memory-date"
              type="date"
              {...register('memoryDate')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="memory-location"
              className="font-label text-label-md text-heading flex items-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-gold-accent" />
              <span>Location</span>
            </label>
            <input
              id="memory-location"
              type="text"
              placeholder="e.g. Rue Cler, Paris"
              {...register('location')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="memory-caption"
            className="font-label text-label-md text-heading"
          >
            Polaroid Handwritten Caption
          </label>
          <input
            id="memory-caption"
            type="text"
            placeholder="Short romantic note for underneath the Polaroid..."
            {...register('caption')}
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="memory-description"
            className="font-label text-label-md text-heading"
          >
            The Story
          </label>
          <textarea
            id="memory-description"
            rows={4}
            placeholder="Write the details you never want to forget..."
            {...register('description')}
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
          />
        </div>

        {/* Multi-Photo Upload */}
        <div className="flex flex-col gap-2">
          <span className="font-label text-label-md text-heading">
            Photographs (Multiple allowed)
          </span>
          <label className="cursor-pointer rounded-lg border border-dashed border-champagne/65 bg-surface-container-low hover:border-deep-burgundy p-4 flex items-center justify-center gap-3 text-gold-accent transition-colors">
            <ImagePlus className="w-5 h-5" />
            <span className="font-label text-label-md">
              Select photos from your camera roll (JPG, PNG, WebP)
            </span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/heic"
              onChange={handleFilePick}
              className="hidden"
            />
          </label>

          {(existingPhotos.length > 0 || previews.length > 0) && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-2">
              {existingPhotos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative group rounded overflow-hidden border border-champagne/40 h-20 bg-surface-container-low"
                >
                  {photo.signed_url && (
                    <img
                      src={photo.signed_url}
                      alt="Memory attachment"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <button
                    type="button"
                    disabled={removingPhotoId === photo.id}
                    onClick={() => handleRemoveExistingPhoto(photo)}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-dark-wine/85 text-soft-ivory flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="Remove photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {previews.map((src, idx) => (
                <div
                  key={src}
                  className="relative rounded overflow-hidden border border-champagne/45 h-20 bg-surface-container-low"
                >
                  <img
                    src={src}
                    alt={`New photo ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFiles((f) => f.filter((_, i) => i !== idx));
                      setPreviews((p) => p.filter((_, i) => i !== idx));
                    }}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-dark-wine/85 text-soft-ivory text-xs flex items-center justify-center"
                    aria-label="Remove pending photo"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/60">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {editingMemory ? 'Save Changes' : 'Save to Memory Book'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
