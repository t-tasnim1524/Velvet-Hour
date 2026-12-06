'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Mail,
  Lock,
  Heart,
  Plus,
  Pencil,
  Trash2,
  Sparkles,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import {
  ComposeLetterModal,
  DEFAULT_LETTER_CATEGORIES,
} from '@/components/letters/ComposeLetterModal';
import { EnvelopeModal } from '@/components/letters/EnvelopeModal';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { LetterDetail, LetterMetadata } from '@/types/database';

interface LettersClientProps {
  spaceId: string;
  userId: string;
  initialLetters: LetterMetadata[];
}

export function LettersClient({
  spaceId,
  userId,
  initialLetters,
}: LettersClientProps) {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [letters, setLetters] = useState<LetterMetadata[]>(initialLetters);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [composeOpen, setComposeOpen] = useState(
    searchParams.get('compose') === '1'
  );
  const [editingLetter, setEditingLetter] = useState<LetterDetail | null>(null);
  const [openedLetter, setOpenedLetter] = useState<LetterDetail | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const fetchLetters = useCallback(async () => {
    const res = await fetch('/api/letters');
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.letters)) {
      setLetters(data.letters);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`letters-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'letters',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          fetchLetters();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, fetchLetters]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return letters;
    return letters.filter((l) => l.category === categoryFilter);
  }, [letters, categoryFilter]);

  async function handleOpenEnvelope(letter: LetterMetadata) {
    if (openingId) return;
    setOpeningId(letter.id);
    // Open the wax-seal modal immediately on the first click while fetching content in parallel
    setOpenedLetter({
      ...letter,
      content: '',
      attachments: [],
    });
    try {
      const res = await fetch(`/api/letters/${letter.id}/open`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setOpenedLetter(null);
        toast(data.error || 'This envelope is locked.', 'error');
        return;
      }
      setOpenedLetter(data.letter as LetterDetail);
      setLetters((prev) =>
        prev.map((item) =>
          item.id === letter.id
            ? { ...item, is_opened: true, opened_at: new Date().toISOString() }
            : item
        )
      );
      void fetchLetters();
    } catch {
      setOpenedLetter(null);
      toast('Could not open this envelope. Please try again.', 'error');
    } finally {
      setOpeningId(null);
    }
  }

  async function handleEditLetter(letter: LetterMetadata) {
    if (editingId) return;
    setEditingId(letter.id);
    try {
      const res = await fetch(`/api/letters/${letter.id}/open`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Cannot load letter for editing.', 'error');
        return;
      }
      setEditingLetter(data.letter as LetterDetail);
      setComposeOpen(true);
    } finally {
      setEditingId(null);
    }
  }

  async function handleDeleteLetter(letter: LetterMetadata) {
    if (!confirm(`Delete "${letter.title}" permanently?`)) return;
    const prevLetters = letters;
    setLetters((prev) => prev.filter((item) => item.id !== letter.id));
    const supabase = createClient();
    const { error } = await supabase.from('letters').delete().eq('id', letter.id);
    if (error) {
      setLetters(prevLetters);
      toast(error.message, 'error');
      return;
    }
    toast('Letter removed.', 'info');
  }

  const now = new Date();

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Digital Letterbox
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Open When...
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Wax-sealed letters and recorded voice notes saved for the right
            moment.
          </p>
        </div>

        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => {
            setEditingLetter(null);
            setComposeOpen(true);
          }}
        >
          Write a Letter
        </Button>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[#64165D] text-[#EDFCF7] border-[#64165D] shadow-sm'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
          }`}
        >
          All Envelopes ({letters.length})
        </button>
        {DEFAULT_LETTER_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors ${
              categoryFilter === cat
                ? 'bg-[#8A176E] text-[#EDFCF7] border-[#8A176E] shadow-sm'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne/60'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Envelopes Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Mail className="w-6 h-6" />}
          title="Your letterbox is waiting"
          description="Seal an 'Open when...' letter with heartfelt words, a photograph, or a voice note."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingLetter(null);
                setComposeOpen(true);
              }}
            >
              Seal First Envelope
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((letter) => {
            const unlockDate = letter.unlock_date
              ? new Date(letter.unlock_date)
              : null;
            const isDateLocked = Boolean(unlockDate && unlockDate > now);
            const isAuthor = letter.created_by === userId;

            return (
              <article
                key={letter.id}
                className="rounded-2xl bg-surface-container border border-outline-variant overflow-hidden shadow-[0_10px_28px_rgba(23,19,23,0.12)] flex flex-col justify-between transition-transform hover:-translate-y-0.5"
              >
                {/* Pale Mint & Deep Aubergine Envelope Visual */}
                <div
                  className="relative h-40 p-5 flex flex-col items-center justify-center border-b border-outline-variant/80 overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${letter.envelope_color === '#4A080C' ? '#A7E8D7' : letter.envelope_color} 0%, #C6F0E4 100%)`,
                  }}
                >
                  <svg
                    viewBox="0 0 200 60"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="absolute top-0 left-0 w-full h-14 opacity-55 pointer-events-none"
                  >
                    <polygon points="0,0 200,0 100,56" fill="#EDFCF7" />
                  </svg>
                  <div className="relative z-10 w-12 h-12 rounded-full bg-[#64165D] border-2 border-[#C6F0E4] shadow-md flex items-center justify-center text-[#EDFCF7]">
                    {isDateLocked ? (
                      <Lock className="w-5 h-5" />
                    ) : (
                      <Heart
                        className={`w-5 h-5 ${letter.is_opened ? '' : 'fill-current'}`}
                      />
                    )}
                  </div>
                  <span className="relative z-10 mt-2 rounded-full bg-[#EDFCF7]/90 px-3 py-0.5 font-label text-[10px] uppercase tracking-widest text-[#171317]">
                    {isDateLocked
                      ? 'Date Locked'
                      : letter.is_opened
                        ? 'Unsealed'
                        : 'Ready to Open'}
                  </span>
                </div>

                {/* Details */}
                <div className="p-5 flex flex-col gap-3 flex-1 justify-between">
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-gold-accent">
                      {letter.category}
                    </span>
                    <h2 className="font-headline text-headline-md text-heading">
                      {letter.title}
                    </h2>
                    {unlockDate && (
                      <p className="inline-flex items-center gap-1.5 font-body text-body-sm text-rose-accent">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {isDateLocked ? 'Unlocks ' : 'Unlocked '}
                          {unlockDate.toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-outline-variant/60 flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      loading={openingId === letter.id}
                      disabled={isDateLocked && !isAuthor}
                      icon={
                        isDateLocked && !isAuthor ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )
                      }
                      onClick={() => handleOpenEnvelope(letter)}
                    >
                      {isDateLocked && !isAuthor
                        ? 'Sealed'
                        : isDateLocked && isAuthor
                          ? 'Preview (Author)'
                          : 'Open Letter'}
                    </Button>

                    {isAuthor && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Edit letter"
                          disabled={editingId === letter.id}
                          onClick={() => handleEditLetter(letter)}
                          className="p-2 rounded-full text-gold-accent hover:text-heading hover:bg-surface-container-high disabled:opacity-50"
                        >
                          <Pencil className={`w-4 h-4 ${editingId === letter.id ? 'animate-pulse' : ''}`} />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete letter"
                          onClick={() => handleDeleteLetter(letter)}
                          className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ComposeLetterModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        spaceId={spaceId}
        editingLetter={editingLetter}
        onSaved={fetchLetters}
      />

      <EnvelopeModal
        letter={openedLetter}
        loadingContent={Boolean(openingId && openedLetter?.id === openingId)}
        onClose={() => {
          setOpeningId(null);
          setOpenedLetter(null);
        }}
      />
    </div>
  );
}
