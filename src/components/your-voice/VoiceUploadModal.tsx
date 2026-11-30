'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileAudio,
  Loader2,
  Mic,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import {
  VOICE_INPUT_ACCEPT,
  VOICE_MAX_DURATION_MINUTES,
  VOICE_MAX_DURATION_SECONDS,
  VOICE_MAX_FILE_MB,
  formatAudioTime,
  normalizeWaveformPeaks,
  validateVoiceAudioFile,
} from '@/lib/voice-config';
import type { VoiceRecording } from '@/types/database';

interface VoiceUploadModalProps {
  open: boolean;
  onClose: () => void;
  partnerName: string;
  onUploaded: (recording: VoiceRecording) => void;
}

type UploadStage =
  | 'idle'
  | 'preparing'
  | 'uploading'
  | 'saving'
  | 'error'
  | 'done';

interface UploadedObjectState {
  storagePath: string;
  clientUploadId: string;
  mimeType: string;
  fileSizeBytes: number;
}

function defaultTitleFromFilename(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 140) || 'Evening Melody';
}

function readAudioDuration(file: File): Promise<number | null> {
  if (typeof window === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';

    const cleanup = () => {
      audio.removeAttribute('src');
      URL.revokeObjectURL(objectUrl);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 6000);

    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = audio.duration;
      cleanup();
      if (Number.isFinite(dur) && dur > 0) {
        resolve(Math.max(1, Math.round(dur)));
      } else {
        resolve(null);
      }
    };

    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    audio.src = objectUrl;
  });
}

async function extractWaveformPeaks(
  file: File,
  barCount = 40
): Promise<number[]> {
  if (
    typeof window === 'undefined' ||
    file.size > 20 * 1024 * 1024 ||
    !('AudioContext' in window || 'webkitAudioContext' in window)
  ) {
    return normalizeWaveformPeaks([], barCount);
  }

  let audioCtx: AudioContext | null = null;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    audioCtx = new Ctor();
    const buffer = await file.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(buffer);
    const channelData = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];

    for (let i = 0; i < barCount; i++) {
      const start = i * step;
      const end = Math.min(channelData.length, start + step);
      let maxSample = 0;
      const innerStride = Math.max(1, Math.floor((end - start) / 120));
      for (let j = start; j < end; j += innerStride) {
        const amp = Math.abs(channelData[j] ?? 0);
        if (amp > maxSample) maxSample = amp;
      }
      peaks.push(Number(Math.max(0.14, Math.min(1, maxSample)).toFixed(2)));
    }
    return peaks;
  } catch {
    return normalizeWaveformPeaks([], barCount);
  } finally {
    if (audioCtx && audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => {});
    }
  }
}

function uploadBlobWithProgress(
  signedUrl: string,
  file: File,
  resolvedMime: string,
  onProgress: (percent: number) => void,
  xhrRef: React.MutableRefObject<XMLHttpRequest | null>
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.open('PUT', signedUrl, true);
    xhr.setRequestHeader('x-upsert', 'false');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      xhrRef.current = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        let errMessage = `Upload failed (${xhr.status}). Please retry.`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.message || parsed?.error) {
            errMessage = String(parsed.message || parsed.error);
          }
        } catch {
          // Keep default message
        }
        reject(new Error(errMessage));
      }
    };

    xhr.onerror = () => {
      xhrRef.current = null;
      reject(
        new Error('Connection interrupted during upload. You can safely retry.')
      );
    };

    xhr.onabort = () => {
      xhrRef.current = null;
      reject(new Error('Upload cancelled.'));
    };

    const formData = new FormData();
    // Append cacheControl before file so Storage parses options prior to stream consumption
    formData.append('cacheControl', '3600');
    const typedFile =
      file.type === resolvedMime
        ? file
        : new File([file], file.name || 'voice-recording.m4a', {
            type: resolvedMime,
          });
    formData.append('', typedFile);

    xhr.send(formData);
  });
}

export function VoiceUploadModal({
  open,
  onClose,
  partnerName,
  onUploaded,
}: VoiceUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const submittingRef = useRef(false);
  const uploadedObjectRef = useRef<UploadedObjectState | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>('');
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() =>
    normalizeWaveformPeaks([])
  );
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [stage, setStage] = useState<UploadStage>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdRecording, setCreatedRecording] =
    useState<VoiceRecording | null>(null);

  useEffect(() => {
    if (!open && xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
      submittingRef.current = false;
    }
  }, [open]);

  function resetForm() {
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }
    submittingRef.current = false;
    uploadedObjectRef.current = null;
    setSelectedFile(null);
    setResolvedMime('');
    setDurationSeconds(null);
    setWaveformPeaks(normalizeWaveformPeaks([]));
    setTitle('');
    setMessage('');
    setStage('idle');
    setProgress(0);
    setErrorMessage(null);
    setCreatedRecording(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleSafeClose() {
    if (stage === 'done') {
      resetForm();
    }
    onClose();
  }

  async function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    uploadedObjectRef.current = null;
    setErrorMessage(null);
    setStage('idle');
    setProgress(0);

    const validation = validateVoiceAudioFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setResolvedMime('');
      setErrorMessage(validation.error);
      e.target.value = '';
      return;
    }

    const detectedDuration = await readAudioDuration(file);
    if (
      detectedDuration !== null &&
      detectedDuration > VOICE_MAX_DURATION_SECONDS
    ) {
      setSelectedFile(null);
      setResolvedMime('');
      setErrorMessage(
        `Recording duration is ${formatAudioTime(detectedDuration)}. Maximum allowed is ${VOICE_MAX_DURATION_MINUTES} minutes.`
      );
      e.target.value = '';
      return;
    }

    setSelectedFile(file);
    setResolvedMime(validation.resolvedMime);
    setDurationSeconds(detectedDuration);
    if (!title.trim()) {
      setTitle(defaultTitleFromFilename(file.name));
    }

    const peaks = await extractWaveformPeaks(file);
    setWaveformPeaks(peaks);
  }

  async function executeUpload() {
    if (submittingRef.current) return;
    if (!selectedFile || !resolvedMime) {
      setErrorMessage('Please choose an audio recording first.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMessage('Please give your voice recording a title.');
      return;
    }

    submittingRef.current = true;
    setErrorMessage(null);

    try {
      let uploadedObj = uploadedObjectRef.current;

      if (!uploadedObj) {
        setStage('preparing');
        setProgress(5);

        const initRes = await fetch('/api/voice-recordings/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: selectedFile.name || 'voice-recording.m4a',
            mimeType: selectedFile.type || resolvedMime,
            fileSizeBytes: selectedFile.size,
          }),
        });

        const initPayload = await initRes.json().catch(() => ({}));
        if (!initRes.ok || !initPayload.signedUrl || !initPayload.storagePath) {
          throw new Error(
            initPayload.error || 'Could not initialize secure audio upload.'
          );
        }

        setStage('uploading');
        await uploadBlobWithProgress(
          initPayload.signedUrl as string,
          selectedFile,
          (initPayload.resolvedMime as string) || resolvedMime,
          setProgress,
          xhrRef
        );

        uploadedObj = {
          storagePath: initPayload.storagePath as string,
          clientUploadId: initPayload.clientUploadId as string,
          mimeType: (initPayload.resolvedMime as string) || resolvedMime,
          fileSizeBytes: selectedFile.size,
        };
        uploadedObjectRef.current = uploadedObj;
      }

      setStage('saving');
      setProgress(100);

      const publishRes = await fetch('/api/voice-recordings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          message: message.trim() || null,
          storagePath: uploadedObj.storagePath,
          mimeType: uploadedObj.mimeType,
          fileSizeBytes: uploadedObj.fileSizeBytes,
          durationSeconds,
          waveformPeaks,
          clientUploadId: uploadedObj.clientUploadId,
        }),
      });

      const publishPayload = await publishRes.json().catch(() => ({}));
      if (!publishRes.ok || !publishPayload.recording) {
        throw new Error(
          publishPayload.error || 'Could not save your voice recording.'
        );
      }

      const recording = publishPayload.recording as VoiceRecording;
      setCreatedRecording(recording);
      setStage('done');
      onUploaded(recording);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Upload interrupted. Please tap Retry Upload.';
      setStage('error');
      setErrorMessage(msg);
    } finally {
      submittingRef.current = false;
    }
  }

  const isBusy =
    stage === 'preparing' || stage === 'uploading' || stage === 'saving';

  return (
    <Modal
      open={open}
      onClose={handleSafeClose}
      title="Share a Song in Your Voice"
      subtitle={`Pick any voice memo or song recording for ${partnerName}.`}
      maxWidthClass="max-w-xl"
    >
      {stage === 'done' && createdRecording ? (
        <div className="flex flex-col items-center text-center gap-4 py-4">
          <div className="w-14 h-14 rounded-full bg-champagne/20 border border-champagne/60 flex items-center justify-center text-champagne">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="flex flex-col gap-1.5">
            <h3 className="font-headline text-headline-md text-heading">
              {createdRecording.title}
            </h3>
            <p className="font-body text-body-md text-on-surface-variant">
              Saved privately in your Velvet Hour voice vault. {partnerName}{' '}
              receives an instant notification alert.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={resetForm}
              icon={<Mic className="w-4 h-4" />}
            >
              Upload Another
            </Button>
            <Button type="button" variant="primary" onClick={handleSafeClose}>
              Done &amp; Listen
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeUpload();
          }}
          className="flex flex-col gap-4"
        >
          {/* Mobile-friendly native audio picker */}
          <div>
            <input
              ref={fileInputRef}
              id="voice-audio-file-input"
              type="file"
              accept={VOICE_INPUT_ACCEPT}
              onChange={(e) => void handleFilePicked(e)}
              disabled={isBusy}
              className="sr-only"
            />
            <label
              htmlFor="voice-audio-file-input"
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-5 text-center cursor-pointer touch-manipulation transition-colors ${
                selectedFile
                  ? 'border-champagne/70 bg-surface-container-high/70'
                  : 'border-champagne/40 bg-surface-container-low/70 hover:border-champagne/75 hover:bg-surface-container-high/45'
              } ${isBusy ? 'pointer-events-none opacity-65' : ''}`}
            >
              <div className="w-11 h-11 rounded-full bg-deep-burgundy border border-champagne/50 flex items-center justify-center text-champagne">
                {selectedFile ? (
                  <FileAudio className="w-5 h-5" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              {selectedFile ? (
                <div className="flex flex-col gap-0.5 max-w-full">
                  <span className="font-label text-label-lg text-heading truncate max-w-[18rem] sm:max-w-sm">
                    {selectedFile.name}
                  </span>
                  <span className="font-body text-body-sm text-champagne">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                    {durationSeconds !== null
                      ? ` · ${formatAudioTime(durationSeconds)}`
                      : ''}
                    {' · Tap to replace'}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-lg text-heading">
                    Choose Song or Voice Memo
                  </span>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    MP3, M4A, AAC, WAV, OGG, FLAC, or WebM · Up to{' '}
                    {VOICE_MAX_FILE_MB}MB ({VOICE_MAX_DURATION_MINUTES} min)
                  </span>
                </div>
              )}
            </label>
          </div>

          {/* Recording Title */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="voice-recording-title"
              className="font-label text-label-md text-champagne"
            >
              Recording Title
            </label>
            <input
              id="voice-recording-title"
              type="text"
              required
              maxLength={140}
              disabled={isBusy}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Moonlight Hum for You"
              className="w-full rounded-lg bg-surface-container-lowest/90 border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne disabled:opacity-60"
            />
          </div>

          {/* Optional Personal Message */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="voice-recording-message"
              className="font-label text-label-md text-champagne"
            >
              Personal Note for {partnerName}{' '}
              <span className="text-on-surface-muted font-body">
                (Optional)
              </span>
            </label>
            <textarea
              id="voice-recording-message"
              rows={3}
              maxLength={600}
              disabled={isBusy}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={`Whisper something tender for ${partnerName}...`}
              className="w-full rounded-lg bg-surface-container-lowest/90 border border-outline-variant px-3.5 py-2.5 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne resize-y disabled:opacity-60"
            />
          </div>

          {/* Real upload progress indicator */}
          {(isBusy || (stage === 'error' && progress > 0)) && (
            <div className="rounded-lg bg-surface-container-low/90 border border-champagne/30 p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-label-sm font-label">
                <span className="flex items-center gap-2 text-heading">
                  {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-champagne" />}
                  {stage === 'preparing'
                    ? 'Preparing private vault...'
                    : stage === 'uploading'
                    ? 'Uploading your voice...'
                    : stage === 'saving'
                    ? 'Saving melody & notifying partner...'
                    : 'Upload paused — ready to retry'}
                </span>
                <span className="tabular-nums text-champagne">{progress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-dark-wine overflow-hidden">
                <div
                  className="h-full rounded-full bg-champagne transition-[width] duration-150 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Error state */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg bg-error/15 border border-error/45 px-3.5 py-2.5 font-body text-body-sm text-soft-ivory"
            >
              {errorMessage}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={isBusy}
              onClick={handleSafeClose}
            >
              Cancel
            </Button>

            {stage === 'error' ? (
              <Button
                type="submit"
                variant="primary"
                icon={<RefreshCw className="w-4 h-4" />}
              >
                Retry Upload
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                loading={isBusy}
                disabled={!selectedFile || !title.trim() || isBusy}
                icon={<Mic className="w-4 h-4" />}
              >
                {isBusy ? 'Uploading...' : 'Save & Share Song'}
              </Button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
