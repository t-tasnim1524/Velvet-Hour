'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Mic, Sparkles, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { CoupleSpace, VoiceRecording } from '@/types/database';
import { VoiceTrackCard } from '@/components/your-voice/VoiceTrackCard';
import { VoiceUploadModal } from '@/components/your-voice/VoiceUploadModal';

interface YourVoiceClientProps {
  space: CoupleSpace;
  currentUserId: string;
  currentUserName: string;
  partnerName: string;
  initialRecordings: VoiceRecording[];
}

export function YourVoiceClient({
  space,
  currentUserId,
  currentUserName,
  partnerName,
  initialRecordings,
}: YourVoiceClientProps) {
  const searchParams = useSearchParams();
  const focusedRecordingId = searchParams.get('recording');
  const { toast } = useToast();

  const [recordings, setRecordings] =
    useState<VoiceRecording[]>(initialRecordings);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(
    focusedRecordingId
  );

  const fetchSignedPlaybackUrl = useCallback(
    async (recording: VoiceRecording): Promise<string | null> => {
      try {
        const res = await fetch('/api/storage/signed-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bucket: 'voice-recordings',
            path: recording.storage_path,
          }),
        });
        if (!res.ok) return null;
        const payload = await res.json();
        return typeof payload.signedUrl === 'string' ? payload.signedUrl : null;
      } catch {
        return null;
      }
    },
    []
  );

  // Scroll highlighted recording from notification link into view
  useEffect(() => {
    if (!focusedRecordingId) return;
    setHighlightedId(focusedRecordingId);
    const el = document.getElementById(
      `voice-recording-${focusedRecordingId}`
    );
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusedRecordingId, recordings.length]);

  // Real-time collection sync for partner uploads & deletes
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`voice-recordings-${space.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'voice_recordings',
          filter: `couple_space_id=eq.${space.id}`,
        },
        async (payload) => {
          const inserted = payload.new as VoiceRecording;
          const signedUrl = await fetchSignedPlaybackUrl(inserted);
          const hydrated: VoiceRecording = {
            ...inserted,
            signed_url: signedUrl ?? undefined,
          };

          setRecordings((prev) => {
            if (prev.some((item) => item.id === hydrated.id)) {
              return prev.map((item) =>
                item.id === hydrated.id
                  ? { ...item, ...hydrated, signed_url: item.signed_url || hydrated.signed_url }
                  : item
              );
            }
            return [hydrated, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'voice_recordings',
          filter: `couple_space_id=eq.${space.id}`,
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string })?.id;
          if (!deletedId) return;
          setRecordings((prev) => prev.filter((item) => item.id !== deletedId));
          setActiveTrackId((prev) => (prev === deletedId ? null : prev));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [space.id, fetchSignedPlaybackUrl]);

  function handleUploaded(recording: VoiceRecording) {
    setRecordings((prev) => {
      if (prev.some((item) => item.id === recording.id)) {
        return prev;
      }
      return [recording, ...prev];
    });
    setHighlightedId(recording.id);
    toast(`"${recording.title}" saved in Your Voice`, 'success');
  }

  async function handleDelete(recording: VoiceRecording) {
    const previous = recordings;
    setRecordings((prev) => prev.filter((item) => item.id !== recording.id));
    if (activeTrackId === recording.id) {
      setActiveTrackId(null);
    }

    try {
      const res = await fetch(`/api/voice-recordings/${recording.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not delete voice recording.');
      }
      toast('Recording removed.', 'info');
    } catch (err) {
      setRecordings(previous);
      toast(
        err instanceof Error ? err.message : 'Delete failed. Please try again.',
        'error'
      );
    }
  }

  const recordingCountLabel = useMemo(() => {
    if (recordings.length === 0) return 'No recordings yet';
    if (recordings.length === 1) return '1 treasured voice note';
    return `${recordings.length} treasured voice notes`;
  }, [recordings.length]);

  return (
    <div className="flex flex-col gap-8">
      {/* Crimson Floral Oil & Antique Gold Studio Header */}
      <header className="rounded-2xl bg-gradient-to-br from-[#4E0D14]/94 via-[#39080D]/95 to-[#220508]/96 border border-[#D8B178]/55 ring-1 ring-inset ring-[#D8B178]/20 p-6 sm:p-8 shadow-[0_22px_60px_rgba(14,3,5,0.72)] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full bg-[#B21F28]/24 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none -bottom-24 -left-20 w-72 h-72 rounded-full bg-[#D89195]/14 blur-3xl absolute"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:flex items-end gap-1.5 absolute bottom-6 right-8 h-14 opacity-60"
        >
          {[0.45, 0.85, 0.6, 1, 0.5, 0.9, 0.7, 0.4, 0.8, 0.55].map((h, i) => (
            <span
              key={i}
              className="vh-eq-bar w-1.5 rounded-full bg-gradient-to-t from-[#8F1920] via-[#D89195] to-[#E8CA98]"
              style={{
                height: `${Math.round(h * 100)}%`,
                animationDelay: `${i * 0.14}s`,
              }}
            />
          ))}
        </div>

        {/* Ornamental Filigree Header Strip */}
        <div className="relative flex items-center gap-3 mb-4 text-[#E8CA98]">
          <span className="h-px w-8 sm:w-12 bg-gradient-to-r from-transparent to-[#D8B178]/70" />
          <span className="font-label text-[11px] uppercase tracking-[0.26em] flex items-center gap-2">
            <Mic className="w-3.5 h-3.5 text-[#D8B178]" />
            Now Playing · Your Voice Vault
          </span>
          <span className="h-px flex-1 bg-gradient-to-r from-[#D8B178]/55 via-[#D8B178]/20 to-transparent" />
        </div>

        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex flex-col gap-3 max-w-2xl">
            <h1 className="font-display text-display-md sm:text-display-lg text-[#FAF1EC] leading-tight">
              A Little Piece of My Voice
            </h1>
            <p className="font-quote italic text-quote-md text-[#E8CA98]">
              Songs, melodies, and little moments recorded just for you.
            </p>
            <p className="font-body text-body-md text-[#E7C7C3]">
              “Sometimes, I want to send you a song. Sometimes, I just want you
              to hear my voice.”
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
            <Button
              type="button"
              size="lg"
              variant="primary"
              onClick={() => setUploadModalOpen(true)}
              icon={<Upload className="w-4 h-4" />}
              className="bg-gradient-to-br from-[#F1D5A2] via-[#D8B178] to-[#B08347] text-[#270508] border-[#F6E4BE]/70 shadow-[0_10px_28px_rgba(18,4,6,0.55)]"
            >
              Upload Recording
            </Button>
            <span className="font-label text-label-sm text-[#E8CA98]/90 tracking-wide">
              {recordingCountLabel}
            </span>
          </div>
        </div>
      </header>

      {/* Collection Section */}
      {recordings.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-6 h-6" />}
          title="Silence waiting for your melody"
          description="Upload a song sung in your own voice or a quiet voice note from your phone. Only you and your partner can listen here."
          action={
            <Button
              type="button"
              variant="primary"
              onClick={() => setUploadModalOpen(true)}
              icon={<Mic className="w-4 h-4" />}
            >
              Upload Your First Recording
            </Button>
          }
        />
      ) : (
        <section
          aria-label="Voice recordings collection"
          className="grid grid-cols-1 gap-5"
        >
          {recordings.map((recording) => {
            const isOwner = recording.uploaded_by === currentUserId;
            const uploaderName = isOwner
              ? `${currentUserName} (You)`
              : partnerName;
            return (
              <VoiceTrackCard
                key={recording.id}
                recording={recording}
                uploaderName={uploaderName}
                isOwner={isOwner}
                isActive={activeTrackId === recording.id}
                highlighted={highlightedId === recording.id}
                onRequestPlay={(id) => {
                  setActiveTrackId(id);
                  if (highlightedId === id) setHighlightedId(null);
                }}
                onPlaybackEnded={(id) => {
                  setActiveTrackId((prev) => (prev === id ? null : prev));
                }}
                onDelete={handleDelete}
                onRefreshSignedUrl={fetchSignedPlaybackUrl}
              />
            );
          })}
        </section>
      )}

      <VoiceUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        partnerName={partnerName}
        onUploaded={handleUploaded}
      />
    </div>
  );
}
