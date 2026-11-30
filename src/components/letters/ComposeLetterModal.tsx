'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Mic,
  Square,
  RotateCcw,
  ImagePlus,
  Upload,
  Lock,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { letterSchema } from '@/lib/validation';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import type { LetterDetail } from '@/types/database';
import type { z } from 'zod';

type LetterFormValues = z.infer<typeof letterSchema>;

export const DEFAULT_LETTER_CATEGORIES = [
  'Open when you miss me',
  "Open when you're sad",
  "Open when you're lonely",
  "Open when you're angry",
  'Open on our anniversary',
  'Open when you need motivation',
];

const ENVELOPE_COLORS = [
  { label: 'Deep Burgundy', hex: '#4A080C' },
  { label: 'Dark Wine', hex: '#380508' },
  { label: 'Velvet Crimson', hex: '#7A161D' },
  { label: 'Card Burgundy', hex: '#591015' },
  { label: 'Warm Champagne', hex: '#8F714B' },
];

interface ComposeLetterModalProps {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  editingLetter: LetterDetail | null;
  onSaved: () => Promise<void>;
}

export function ComposeLetterModal({
  open,
  onClose,
  spaceId,
  editingLetter,
  onSaved,
}: ComposeLetterModalProps) {
  const { toast } = useToast();

  // Image attachment
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // Voice recording & audio upload
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LetterFormValues>({
    resolver: zodResolver(letterSchema),
    defaultValues: {
      title: 'Open when you miss me',
      category: DEFAULT_LETTER_CATEGORIES[0],
      envelopeColor: '#4A080C',
      content: '',
      unlockDate: '',
    },
  });

  const selectedColor = watch('envelopeColor');

  useEffect(() => {
    if (editingLetter) {
      reset({
        title: editingLetter.title,
        category: editingLetter.category,
        envelopeColor: editingLetter.envelope_color,
        content: editingLetter.content,
        unlockDate: editingLetter.unlock_date
          ? editingLetter.unlock_date.slice(0, 16)
          : '',
      });
    } else {
      reset({
        title: 'Open when you miss me',
        category: DEFAULT_LETTER_CATEGORIES[0],
        envelopeColor: '#4A080C',
        content: '',
        unlockDate: '',
      });
    }
    setImageFile(null);
    setImagePreview(null);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setRecordSeconds(0);
  }, [editingLetter, open, reset]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state === 'recording'
      ) {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setAudioBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      toast(
        'Microphone access was denied or unavailable on this device.',
        'error'
      );
    }
  }

  function stopRecording() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  function clearAudio() {
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setRecordSeconds(0);
  }

  function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile('letter-images', file);
    if (!check.valid) {
      toast(check.error, 'error');
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function handleAudioFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile('letter-audio', file);
    if (!check.valid) {
      toast(check.error, 'error');
      return;
    }
    setAudioBlob(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
  }

  async function onSubmit(values: LetterFormValues) {
    const supabase = createClient();
    const attachments: Array<{
      attachment_type: 'image' | 'audio';
      storage_path: string;
      duration_seconds?: number | null;
    }> = [];

    if (imageFile) {
      const imagePath = buildSafeStoragePath(
        spaceId,
        imageFile.name,
        imageFile.type
      );
      const { error } = await supabase.storage
        .from('letter-images')
        .upload(imagePath, imageFile, { contentType: imageFile.type });
      if (error) {
        toast(`Image upload failed: ${error.message}`, 'error');
        return;
      }
      attachments.push({ attachment_type: 'image', storage_path: imagePath });
    }

    if (audioBlob) {
      const mime = audioBlob.type || 'audio/webm';
      const audioName =
        audioBlob instanceof File ? audioBlob.name : 'voice-note.webm';
      const audioPath = buildSafeStoragePath(spaceId, audioName, mime);
      const { error } = await supabase.storage
        .from('letter-audio')
        .upload(audioPath, audioBlob, { contentType: mime });
      if (error) {
        toast(`Voice note upload failed: ${error.message}`, 'error');
        return;
      }
      attachments.push({
        attachment_type: 'audio',
        storage_path: audioPath,
        duration_seconds: recordSeconds || null,
      });
    }

    if (editingLetter) {
      const { error } = await supabase
        .from('letters')
        .update({
          title: values.title,
          category: values.category,
          envelope_color: values.envelopeColor,
          content: values.content,
        })
        .eq('id', editingLetter.id);

      if (error) {
        toast(error.message, 'error');
        return;
      }

      if (attachments.length > 0) {
        await supabase.from('letter_attachments').insert(
          attachments.map((att) => ({
            ...att,
            letter_id: editingLetter.id,
            couple_space_id: spaceId,
          }))
        );
      }

      toast('Letter updated and re-sealed.', 'success');
    } else {
      const res = await fetch('/api/letters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: values.title,
          category: values.category,
          envelopeColor: values.envelopeColor,
          content: values.content,
          unlockDate: values.unlockDate || null,
          attachments,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not seal letter.', 'error');
        return;
      }
      toast('Letter wax-sealed and placed in your letterbox.', 'success');
    }

    await onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Open When..."
      title={editingLetter ? 'Edit Sealed Letter' : 'Write & Seal a New Letter'}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="letter-category"
              className="font-label text-label-md text-heading"
            >
              Category
            </label>
            <select
              id="letter-category"
              {...register('category')}
              onChange={(e) => {
                setValue('category', e.target.value);
                if (!editingLetter) setValue('title', e.target.value);
              }}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            >
              {DEFAULT_LETTER_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="Custom Letter">Custom Letter</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="letter-title"
              className="font-label text-label-md text-heading"
            >
              Envelope Title
            </label>
            <input
              id="letter-title"
              type="text"
              {...register('title')}
              placeholder="Open when..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
            {errors.title && (
              <p className="text-label-sm text-error">{errors.title.message}</p>
            )}
          </div>
        </div>

        {/* Envelope Color & Unlock Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-heading">
              Envelope Hue
            </span>
            <div className="flex items-center gap-2.5">
              {ENVELOPE_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setValue('envelopeColor', c.hex)}
                  className={`w-8 h-8 rounded-full border-2 transition-transform ${
                    selectedColor === c.hex
                      ? 'border-champagne scale-110 ring-2 ring-deep-burgundy/30'
                      : 'border-outline-variant'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="letter-unlock"
              className="font-label text-label-md text-heading flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-gold-accent" />
              <span>Date Lock (Optional)</span>
            </label>
            <input
              id="letter-unlock"
              type="datetime-local"
              disabled={Boolean(editingLetter)}
              {...register('unlockDate')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne disabled:opacity-60 disabled:cursor-not-allowed"
            />
            {editingLetter && (
              <p className="text-label-sm text-on-surface-muted">
                Date lock is sealed once the letter is created.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="letter-content"
            className="font-label text-label-md text-heading"
          >
            Your Letter
          </label>
          <textarea
            id="letter-content"
            rows={6}
            placeholder="My dearest..."
            {...register('content')}
            className="w-full rounded-lg paper-ivory border border-champagne/60 px-4 py-3 text-body-md text-dark-wine placeholder:text-dark-wine/40 focus:outline-none focus:ring-2 focus:ring-champagne"
          />
          {errors.content && (
            <p className="text-label-sm text-error">{errors.content.message}</p>
          )}
        </div>

        {/* Voice Note Recorder + Audio Upload */}
        <div className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-md text-gold-accent">
              Voice Note Attachment
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!recording ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={<Mic className="w-4 h-4 text-error" />}
                  onClick={startRecording}
                >
                  {audioPreviewUrl ? 'Re-record' : 'Start Recording'}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  icon={<Square className="w-3.5 h-3.5 fill-current" />}
                  onClick={stopRecording}
                >
                  Stop ({recordSeconds}s)
                </Button>
              )}

              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-surface-container border border-outline-variant px-3 py-1.5 font-label text-label-sm text-heading hover:border-champagne">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Audio</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioFilePick}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {audioPreviewUrl && (
            <div className="flex items-center gap-3 pt-1">
              <audio controls src={audioPreviewUrl} className="w-full h-9" />
              <button
                type="button"
                onClick={clearAudio}
                aria-label="Discard audio"
                className="text-on-surface-muted hover:text-error p-1"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Image Attachment */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-surface-container-low border border-outline-variant px-4 py-2 font-label text-label-md text-heading hover:border-champagne">
            <ImagePlus className="w-4 h-4 text-gold-accent" />
            <span>{imageFile ? imageFile.name : 'Attach a Photo (Optional)'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImagePick}
              className="hidden"
            />
          </label>
          {imagePreview && (
            <img
              src={imagePreview}
              alt="Letter attachment preview"
              className="w-14 h-14 object-cover rounded border border-champagne/40"
            />
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/60">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {editingLetter ? 'Save Changes' : 'Seal Envelope'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
