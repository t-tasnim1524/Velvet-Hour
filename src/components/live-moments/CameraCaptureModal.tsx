'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { getPartnerLocalTimeInfo, getUtcHourSlot } from '@/lib/timezone';
import type { LiveMoment } from '@/types/database';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  partnerName: string;
  timezone: string;
  onUploaded: (moment: LiveMoment) => void;
}

type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'streaming'
  | 'captured'
  | 'denied'
  | 'unavailable';

interface UploadedStorageState {
  storagePath: string;
  clientUploadId: string;
  hourSlot: string;
  mimeType: string;
}

async function uploadToSignedStorage(
  signedUrl: string,
  blob: Blob,
  fileName: string
): Promise<void> {
  const formData = new FormData();
  formData.append('cacheControl', '3600');
  formData.append('', new File([blob], fileName, { type: blob.type || 'image/jpeg' }));

  const res = await fetch(signedUrl, {
    method: 'PUT',
    headers: { 'x-upsert': 'false' },
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Private photo upload failed (${res.status}). Please retry.`);
  }
}

export function CameraCaptureModal({
  open,
  onClose,
  partnerName,
  timezone,
  onUploaded,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const submittingRef = useRef(false);
  const uploadedStorageRef = useRef<UploadedStorageState | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [permissionMessage, setPermissionMessage] = useState<string | null>(
    null
  );
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(
    null
  );
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user') => {
      stopCameraStream();
      setPermissionMessage(null);
      setErrorMsg(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraStatus('unavailable');
        setPermissionMessage(
          'Live browser camera streaming is unavailable in this browser/context (requires HTTPS or supported mobile browser). Use Capture with Device Camera below.'
        );
        return;
      }

      setCameraStatus('requesting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 1280 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('streaming');
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraStatus('denied');
          setPermissionMessage(
            'Camera access was blocked. Allow camera permission in your browser settings to preview live, or tap Capture with Device Camera below.'
          );
        } else {
          setCameraStatus('unavailable');
          setPermissionMessage(
            'No live camera stream could be opened on this device. You can still take a fresh photo with your device camera below.'
          );
        }
      }
    },
    [stopCameraStream]
  );

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      return;
    }
    if (cameraStatus === 'idle') {
      void startCamera(facingMode);
    }
  }, [open, cameraStatus, facingMode, startCamera, stopCameraStream]);

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [stopCameraStream, capturedPreviewUrl]);

  function handleClose() {
    stopCameraStream();
    setCameraStatus('idle');
    setCapturedBlob(null);
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
      setCapturedPreviewUrl(null);
    }
    setCaption('');
    setErrorMsg(null);
    uploadedStorageRef.current = null;
    onClose();
  }

  function handleCaptureFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    const maxDim = 1600;
    const scale = Math.min(
      1,
      maxDim / Math.max(video.videoWidth, video.videoHeight)
    );
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorMsg('Could not capture photo frame. Please try again.');
          return;
        }
        uploadedStorageRef.current = null;
        if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
        stopCameraStream();
        setCameraStatus('captured');
      },
      'image/jpeg',
      0.88
    );
  }

  function handleDeviceCameraCapture(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadedStorageRef.current = null;
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    setCapturedBlob(file);
    setCapturedPreviewUrl(URL.createObjectURL(file));
    stopCameraStream();
    setCameraStatus('captured');
    setErrorMsg(null);
    e.target.value = '';
  }

  function handleRetake() {
    uploadedStorageRef.current = null;
    setCapturedBlob(null);
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
      setCapturedPreviewUrl(null);
    }
    setErrorMsg(null);
    void startCamera(facingMode);
  }

  async function handleUploadMoment() {
    if (submittingRef.current || !capturedBlob) return;
    submittingRef.current = true;
    setUploading(true);
    setErrorMsg(null);

    try {
      const now = new Date();
      const hourSlot = getUtcHourSlot(now);
      const localInfo = getPartnerLocalTimeInfo(timezone, now);
      const mimeType = capturedBlob.type || 'image/jpeg';

      let uploaded = uploadedStorageRef.current;
      if (!uploaded) {
        const initRes = await fetch('/api/live-moments/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: 'live-moment.jpg',
            mimeType,
            fileSizeBytes: capturedBlob.size,
            hourSlot,
          }),
        });

        const initJson = await initRes.json().catch(() => ({}));
        if (!initRes.ok || !initJson.signedUrl || !initJson.storagePath) {
          throw new Error(
            initJson.error || 'Could not initialize Live Moment upload.'
          );
        }

        await uploadToSignedStorage(
          initJson.signedUrl as string,
          capturedBlob,
          'live-moment.jpg'
        );

        uploaded = {
          storagePath: initJson.storagePath as string,
          clientUploadId: initJson.clientUploadId as string,
          hourSlot: (initJson.hourSlot as string) || hourSlot,
          mimeType,
        };
        uploadedStorageRef.current = uploaded;
      }

      const publishRes = await fetch('/api/live-moments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storagePath: uploaded.storagePath,
          mimeType: uploaded.mimeType,
          uploaderTimezone: localInfo.timezone,
          localTimeLabel: `${localInfo.formattedTime} (${localInfo.cityLabel})`,
          caption: caption.trim(),
          hourSlot: uploaded.hourSlot,
          clientUploadId: uploaded.clientUploadId,
        }),
      });

      const publishJson = await publishRes.json().catch(() => ({}));
      if (!publishRes.ok || !publishJson.moment) {
        throw new Error(publishJson.error || 'Could not save Live Moment.');
      }

      onUploaded(publishJson.moment as LiveMoment);
      handleClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Upload interrupted. Tap Retry.'
      );
    } finally {
      submittingRef.current = false;
      setUploading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      subtitle="Hourly Snapshot"
      title={`Capture This Hour for ${partnerName}`}
      maxWidthClass="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        {/* Viewfinder or Captured Preview */}
        <div className="relative w-full aspect-[4/5] sm:aspect-square rounded-2xl overflow-hidden bg-dark-wine border border-champagne/40 flex items-center justify-center">
          {cameraStatus === 'captured' && capturedPreviewUrl ? (
            <img
              src={capturedPreviewUrl}
              alt="Captured live moment preview"
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className={`w-full h-full object-cover ${
                  cameraStatus === 'streaming' ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {cameraStatus !== 'streaming' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-deep-burgundy border border-champagne/50 flex items-center justify-center text-champagne">
                    {cameraStatus === 'denied' || cameraStatus === 'unavailable' ? (
                      <AlertTriangle className="w-6 h-6" />
                    ) : (
                      <Camera className="w-6 h-6 animate-pulse" />
                    )}
                  </div>
                  <p className="font-body text-body-sm text-warm-cream/90 max-w-xs">
                    {permissionMessage || 'Opening camera viewfinder...'}
                  </p>
                </div>
              )}
            </>
          )}

          {cameraStatus === 'streaming' && (
            <button
              type="button"
              aria-label="Switch camera"
              onClick={() => {
                const next =
                  facingMode === 'environment' ? 'user' : 'environment';
                setFacingMode(next);
                void startCamera(next);
              }}
              className="absolute top-3 right-3 w-10 h-10 rounded-full bg-dark-wine/85 border border-champagne/55 text-champagne flex items-center justify-center hover:bg-deep-burgundy touch-manipulation"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Camera Controls */}
        {cameraStatus === 'captured' ? (
          <div className="flex flex-col gap-3">
            <input
              type="text"
              maxLength={300}
              disabled={uploading}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={`Add a quick note for ${partnerName} (optional)...`}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
            />

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg bg-error/15 border border-error/45 px-3 py-2 text-body-sm text-soft-ivory"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={uploading}
                icon={<RotateCcw className="w-4 h-4" />}
                onClick={handleRetake}
              >
                Retake
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={uploading}
                icon={
                  errorMsg ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )
                }
                onClick={() => void handleUploadMoment()}
              >
                {errorMsg ? 'Retry Upload' : 'Share Live Moment'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-center gap-3">
              {cameraStatus === 'streaming' && (
                <Button
                  type="button"
                  size="lg"
                  icon={<Camera className="w-5 h-5" />}
                  onClick={handleCaptureFrame}
                >
                  Capture Moment
                </Button>
              )}

              {/* Direct mobile rear-camera capture input (no plain gallery uploader button) */}
              <label className="inline-flex items-center justify-center gap-2 rounded-full bg-surface-container-low border border-champagne/55 px-5 py-2.5 font-label text-label-md text-heading hover:border-champagne cursor-pointer touch-manipulation">
                <Camera className="w-4 h-4 text-champagne" />
                <span>
                  {cameraStatus === 'streaming'
                    ? 'Use Native Phone Camera'
                    : 'Capture with Device Camera'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleDeviceCameraCapture}
                  className="sr-only"
                />
              </label>

              {(cameraStatus === 'denied' || cameraStatus === 'unavailable') && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={<Check className="w-4 h-4" />}
                  onClick={() => void startCamera(facingMode)}
                >
                  Retry Browser Camera
                </Button>
              )}
            </div>

            <p className="font-body text-[11px] text-on-surface-muted text-center">
              Photos are never taken automatically and are stored privately for
              you and {partnerName} only. Note: some mobile OS file pickers may
              still offer system chooser options alongside the camera.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
