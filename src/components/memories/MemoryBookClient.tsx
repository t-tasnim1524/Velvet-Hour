'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  LayoutGrid,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Calendar,
  Pencil,
  Trash2,
  ArrowUpDown,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { MemoryModal } from '@/components/memories/MemoryModal';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { Memory, MemoryPhoto } from '@/types/database';

interface MemoryBookClientProps {
  spaceId: string;
  userId: string;
  initialMemories: Memory[];
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function PolaroidPage({
  memory,
  tiltClass,
  onEdit,
  onDelete,
}: {
  memory: Memory;
  tiltClass: string;
  onEdit: (m: Memory) => void;
  onDelete: (m: Memory) => void;
}) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const photos = memory.photos ?? [];
  const activePhoto = photos[activePhotoIndex];

  return (
    <div className="paper-cream rounded-lg p-5 sm:p-7 shadow-xl border border-champagne/40 flex flex-col justify-between gap-4 relative min-h-[420px]">
      {/* Washi Tape Accent */}
      <div
        aria-hidden="true"
        className="washi-tape w-24 h-5 rounded-sm absolute -top-2.5 left-1/2 -translate-x-1/2 -rotate-2"
      />

      <div className="flex flex-col gap-4">
        {/* Polaroid Frame */}
        <div
          className={`bg-soft-ivory p-3 pb-5 rounded-sm shadow-lg border border-dark-wine/10 ${tiltClass} transition-transform`}
        >
          {activePhoto?.signed_url ? (
            <img
              src={activePhoto.signed_url}
              alt={memory.title}
              className="w-full h-52 sm:h-60 object-cover rounded-sm"
            />
          ) : (
            <div className="w-full h-52 sm:h-60 rounded-sm bg-deep-burgundy/10 border border-dashed border-burgundy/30 flex flex-col items-center justify-center gap-2 text-burgundy/65">
              <BookOpen className="w-8 h-8" />
              <span className="font-handwritten text-xl">
                A cherished note
              </span>
            </div>
          )}

          {photos.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 pt-2.5">
              {photos.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  aria-label={`View photo ${idx + 1}`}
                  onClick={() => setActivePhotoIndex(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === activePhotoIndex
                      ? 'w-5 bg-burgundy'
                      : 'w-2 bg-burgundy/30 hover:bg-burgundy/60'
                  }`}
                />
              ))}
            </div>
          )}

          <p className="font-handwritten text-2xl text-dark-wine text-center pt-2 leading-tight">
            {memory.caption || memory.title}
          </p>
        </div>

        {/* Story Details */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-burgundy/80">
            <span className="inline-flex items-center gap-1 font-label text-label-sm uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(`${memory.memory_date}T00:00:00`).toLocaleDateString(
                'en-US',
                { month: 'long', day: 'numeric', year: 'numeric' }
              )}
            </span>
            {memory.location && (
              <span className="inline-flex items-center gap-1 font-label text-label-sm">
                <MapPin className="w-3.5 h-3.5" />
                {memory.location}
              </span>
            )}
          </div>

          <h3 className="font-headline text-headline-md text-dark-wine">
            {memory.title}
          </h3>

          {memory.description && (
            <p className="font-quote text-quote-md text-dark-wine/90 leading-relaxed whitespace-pre-line">
              {memory.description}
            </p>
          )}
        </div>
      </div>

      {/* Page Actions */}
      <div className="pt-3 border-t border-dark-wine/15 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onEdit(memory)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-dark-wine/10 hover:bg-dark-wine/20 text-dark-wine font-label text-label-sm transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
          Edit
        </button>
        <button
          type="button"
          onClick={() => onDelete(memory)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-burgundy/10 hover:bg-burgundy/25 text-burgundy font-label text-label-sm transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
      </div>
    </div>
  );
}

export function MemoryBookClient({
  spaceId,
  userId,
  initialMemories,
}: MemoryBookClientProps) {
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [memories, setMemories] = useState<Memory[]>(initialMemories);
  const [viewMode, setViewMode] = useState<'book' | 'grid'>('book');
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [flipDirection, setFlipDirection] = useState(1);

  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [editingMemory, setEditingMemory] = useState<Memory | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const fetchMemories = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('memories')
      .select('*, memory_photos(*)')
      .eq('couple_space_id', spaceId)
      .order('memory_date', { ascending: false });

    if (error || !data) return;

    const hydrated: Memory[] = await Promise.all(
      (data as Array<Memory & { memory_photos?: MemoryPhoto[] }>).map(
        async (m) => {
          const sortedPhotos = [...(m.memory_photos ?? [])].sort(
            (a, b) => a.sort_order - b.sort_order
          );
          const signedPhotos = await Promise.all(
            sortedPhotos.map(async (p) => {
              const { data: signed } = await supabase.storage
                .from('memory-photos')
                .createSignedUrl(p.storage_path, 3600);
              return { ...p, signed_url: signed?.signedUrl ?? undefined };
            })
          );
          return { ...m, photos: signedPhotos };
        }
      )
    );

    setMemories(hydrated);
  }, [spaceId]);

  // Realtime sync
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`memories-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'memories',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          fetchMemories();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'memory_photos',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          fetchMemories();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, fetchMemories]);

  const availableYears = useMemo(() => {
    const years = new Set(memories.map((m) => m.memory_date.slice(0, 4)));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [memories]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...memories]
      .filter((m) => {
        if (yearFilter !== 'all' && !m.memory_date.startsWith(yearFilter)) {
          return false;
        }
        if (monthFilter !== 'all') {
          const mMonth = parseInt(m.memory_date.slice(5, 7), 10);
          if (String(mMonth) !== monthFilter) return false;
        }
        if (q) {
          const hay = `${m.title} ${m.caption} ${m.description} ${m.location}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortOrder === 'desc'
          ? b.memory_date.localeCompare(a.memory_date)
          : a.memory_date.localeCompare(b.memory_date)
      );
  }, [memories, searchQuery, yearFilter, monthFilter, sortOrder]);

  const totalSpreads = Math.max(1, Math.ceil(filteredMemories.length / 2));
  const safeSpreadIndex = Math.min(spreadIndex, totalSpreads - 1);
  const leftMemory = filteredMemories[safeSpreadIndex * 2] ?? null;
  const rightMemory = filteredMemories[safeSpreadIndex * 2 + 1] ?? null;

  function goToSpread(next: number) {
    if (next < 0 || next >= totalSpreads) return;
    setFlipDirection(next > safeSpreadIndex ? 1 : -1);
    setSpreadIndex(next);
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (deltaX < -65) {
      goToSpread(safeSpreadIndex + 1);
    } else if (deltaX > 65) {
      goToSpread(safeSpreadIndex - 1);
    }
  }

  async function handleDelete(memory: Memory) {
    if (!confirm(`Remove "${memory.title}" from your Memory Book?`)) return;
    const prevMemories = memories;
    setMemories((prev) => prev.filter((m) => m.id !== memory.id));

    const supabase = createClient();
    const { error } = await supabase
      .from('memories')
      .delete()
      .eq('id', memory.id);
    if (error) {
      setMemories(prevMemories);
      toast(error.message, 'error');
      return;
    }

    const paths = (memory.photos ?? []).map((p) => p.storage_path);
    if (paths.length > 0) {
      void supabase.storage.from('memory-photos').remove(paths);
    }
    toast('Memory removed.', 'info');
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Golden-Hour Analog Silhouette Header */}
      <div className="relative rounded-2xl bg-gradient-to-br from-[#541C11]/94 via-[#3B120B]/95 to-[#220905]/96 border border-[#F5B787]/45 ring-1 ring-inset ring-[#F5B787]/15 p-6 sm:p-8 shadow-[0_22px_56px_rgba(18,7,5,0.74)] flex flex-col md:flex-row md:items-end justify-between gap-4 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-[#E86333]/24 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 w-64 h-64 rounded-full bg-[#F5B787]/16 blur-3xl"
        />
        <div className="relative">
          <span className="font-label text-label-sm text-[#FAD4B4] uppercase tracking-[0.22em] block mb-1.5">
            Golden-Hour Film Archive · Digital Scrapbook
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-[#FFF5EC]">
            Our Memory Book
          </h1>
          <p className="font-quote italic text-quote-md text-[#F4CDB6] mt-1">
            Sunlit silhouettes, film-grain polaroids, and the evenings worth
            keeping forever.
          </p>
        </div>

        <div className="relative flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-full bg-[#240B07]/90 border border-[#7D3928] p-1">
            <button
              type="button"
              onClick={() => setViewMode('book')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-label text-label-md transition-colors ${
                viewMode === 'book'
                  ? 'bg-gradient-to-r from-[#E86333] to-[#C74323] text-[#FFF5EC] border border-[#F5B787]/50'
                  : 'text-[#F4CDB6] hover:text-[#FFF5EC] border border-transparent'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Book View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-label text-label-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-gradient-to-r from-[#E86333] to-[#C74323] text-[#FFF5EC] border border-[#F5B787]/50'
                  : 'text-[#F4CDB6] hover:text-[#FFF5EC] border border-transparent'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              Grid View
            </button>
          </div>

          <Button
            type="button"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingMemory(null);
              setModalOpen(true);
            }}
          >
            Add Memory
          </Button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="rounded-xl bg-surface-container border border-champagne/40 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shadow-sm">
        <div className="relative">
          <Search className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSpreadIndex(0);
            }}
            placeholder="Search memories or places..."
            className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
          />
        </div>

        <select
          aria-label="Filter by year"
          value={yearFilter}
          onChange={(e) => {
            setYearFilter(e.target.value);
            setSpreadIndex(0);
          }}
          className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
        >
          <option value="all">All Years</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by month"
          value={monthFilter}
          onChange={(e) => {
            setMonthFilter(e.target.value);
            setSpreadIndex(0);
          }}
          className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
        >
          <option value="all">All Months</option>
          {MONTHS.map((label, idx) => (
            <option key={label} value={String(idx + 1)}>
              {label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() =>
            setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
          }
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-surface-container-low border border-outline-variant px-3 py-2 text-body-sm text-heading hover:border-champagne transition-colors"
        >
          <ArrowUpDown className="w-4 h-4 text-gold-accent" />
          <span>{sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}</span>
        </button>
      </div>

      {/* Main Content */}
      {filteredMemories.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-6 h-6" />}
          title="No memories match this page yet"
          description="Begin filling your scrapbook with photographs, dates, locations, and handwritten notes."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingMemory(null);
                setModalOpen(true);
              }}
            >
              Add Your First Memory
            </Button>
          }
        />
      ) : viewMode === 'book' ? (
        <div className="flex flex-col gap-5">
          {/* Two-Page 3D Scrapbook (Golden-Hour Analog Film Binding) */}
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="book-perspective relative rounded-2xl bg-gradient-to-b from-[#8F2917] via-[#6B1C10] to-[#461009] border-2 border-[#F5B787]/55 p-3 sm:p-6 shadow-2xl shadow-[#180A07]/65"
          >
            <AnimatePresence initial={false} custom={flipDirection}>
              <motion.div
                key={safeSpreadIndex}
                custom={flipDirection}
                initial={{
                  opacity: 0,
                  rotateY: flipDirection > 0 ? 12 : -12,
                }}
                animate={{
                  opacity: 1,
                  rotateY: 0,
                }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 relative"
              >
                {/* Center Binding Spine on Desktop */}
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute left-1/2 top-2 bottom-2 -translate-x-1/2 w-5 bg-gradient-to-r from-dark-wine/25 via-dark-wine/45 to-dark-wine/25 rounded-full pointer-events-none z-10"
                />

                {leftMemory && (
                  <PolaroidPage
                    memory={leftMemory}
                    tiltClass="-rotate-1"
                    onEdit={(m) => {
                      setEditingMemory(m);
                      setModalOpen(true);
                    }}
                    onDelete={handleDelete}
                  />
                )}

                {rightMemory ? (
                  <PolaroidPage
                    memory={rightMemory}
                    tiltClass="rotate-1"
                    onEdit={(m) => {
                      setEditingMemory(m);
                      setModalOpen(true);
                    }}
                    onDelete={handleDelete}
                  />
                ) : (
                  <div className="paper-cream rounded-lg p-8 shadow-xl border border-champagne/40 flex flex-col items-center justify-center text-center gap-4 min-h-[420px]">
                    <span className="font-handwritten text-3xl text-burgundy">
                      To be continued...
                    </span>
                    <p className="font-quote italic text-quote-md text-dark-wine/75 max-w-xs">
                      Leave room on this page for your next quiet adventure
                      together.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      icon={<Plus className="w-4 h-4" />}
                      onClick={() => {
                        setEditingMemory(null);
                        setModalOpen(true);
                      }}
                    >
                      Fill This Page
                    </Button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Page Turn Controls */}
          <div className="flex items-center justify-between gap-4 px-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={safeSpreadIndex === 0}
              icon={<ChevronLeft className="w-4 h-4" />}
              onClick={() => goToSpread(safeSpreadIndex - 1)}
            >
              Previous Page
            </Button>

            <span className="font-quote italic text-quote-md text-gold-accent tabular-nums">
              Spread {safeSpreadIndex + 1} of {totalSpreads} • Swipe or use
              buttons
            </span>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={safeSpreadIndex >= totalSpreads - 1}
              onClick={() => goToSpread(safeSpreadIndex + 1)}
            >
              <span className="inline-flex items-center gap-1.5">
                Next Page
                <ChevronRight className="w-4 h-4" />
              </span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredMemories.map((memory, idx) => (
            <PolaroidPage
              key={memory.id}
              memory={memory}
              tiltClass={idx % 2 === 0 ? '-rotate-1' : 'rotate-1'}
              onEdit={(m) => {
                setEditingMemory(m);
                setModalOpen(true);
              }}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <MemoryModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        spaceId={spaceId}
        userId={userId}
        editingMemory={editingMemory}
        onSaved={fetchMemories}
      />
    </div>
  );
}
