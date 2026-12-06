'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Home,
  ImagePlus,
  ListChecks,
  MessageCircle,
  Paintbrush,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DreamHomeDesigner } from '@/components/future-home/DreamHomeDesigner';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { buildSafeStoragePath, validateUploadFile } from '@/lib/storage';
import { formatRelativeTime } from '@/lib/date-utils';
import {
  FUTURE_HOME_REACTIONS,
  FUTURE_HOME_SECTIONS,
} from '@/lib/validation';
import type {
  FutureHomeDesignComment,
  FutureHomeDesignProject,
  FutureHomeDesignVote,
  FutureHomeFavorite,
  FutureHomeIdea,
  FutureHomeIdeaComment,
  FutureHomeIdeaReaction,
  FutureHomeReactionEmoji,
  FutureHomeSection,
  FutureHomeWishlistItem,
  FutureHomeWishlistStatus,
  PartnerRole,
} from '@/types/database';

interface FutureHomeClientProps {
  spaceId: string;
  userId: string;
  myRole: PartnerRole;
  partner1Name: string;
  partner2Name: string;
  initialIdeas: FutureHomeIdea[];
  initialWishlist: FutureHomeWishlistItem[];
  initialDesigns?: FutureHomeDesignProject[];
  initialDesignComments?: FutureHomeDesignComment[];
  initialDesignVotes?: FutureHomeDesignVote[];
  migrationPending?: boolean;
  designerMigrationPending?: boolean;
}

function formatName(name: string): string {
  return name
    .trim()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

export function FutureHomeClient({
  spaceId,
  userId,
  myRole,
  partner1Name,
  partner2Name,
  initialIdeas,
  initialWishlist,
  initialDesigns = [],
  initialDesignComments = [],
  initialDesignVotes = [],
  migrationPending = false,
  designerMigrationPending = false,
}: FutureHomeClientProps) {
  const { toast } = useToast();
  const myName = formatName(
    myRole === 'partner_1' ? partner1Name : partner2Name
  );
  const partnerName = formatName(
    myRole === 'partner_1' ? partner2Name : partner1Name
  );

  const [ideas, setIdeas] = useState<FutureHomeIdea[]>(initialIdeas);
  const [wishlist, setWishlist] =
    useState<FutureHomeWishlistItem[]>(initialWishlist);
  const [activeView, setActiveView] = useState<'studio' | 'rooms' | 'wishlist'>(
    'studio'
  );
  const [studioStats, setStudioStats] = useState(() => {
    const active = initialDesigns.find((d) => d.is_active) ?? initialDesigns[0];
    return {
      roomCount: active?.rooms?.length ?? 6,
      furnitureCount:
        active?.rooms?.reduce((sum, r) => sum + (r.items?.length ?? 0), 0) ?? 31,
      savedVersionsCount: initialDesigns.length,
    };
  });
  const [sectionFilter, setSectionFilter] = useState<string>('all');

  // Add / Edit Idea Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState<FutureHomeIdea | null>(null);
  const [formSection, setFormSection] = useState<FutureHomeSection>(
    FUTURE_HOME_SECTIONS[0]
  );
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [savingIdea, setSavingIdea] = useState(false);

  // Per-idea comment input drafts
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [sendingCommentFor, setSendingCommentFor] = useState<string | null>(
    null
  );

  // Wishlist add form
  const [wishTitle, setWishTitle] = useState('');
  const [wishSection, setWishSection] = useState<FutureHomeSection>(
    FUTURE_HOME_SECTIONS[0]
  );
  const [wishNotes, setWishNotes] = useState('');
  const [savingWish, setSavingWish] = useState(false);

  const hydrateIdeaUrl = useCallback(
    async (idea: FutureHomeIdea): Promise<FutureHomeIdea> => {
      if (!idea.image_path) return idea;
      try {
        const res = await fetch('/api/storage/signed-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bucket: 'future-home-images',
            path: idea.image_path,
          }),
        });
        if (!res.ok) return idea;
        const json = await res.json();
        return {
          ...idea,
          signed_image_url:
            typeof json.signedUrl === 'string' ? json.signedUrl : null,
        };
      } catch {
        return idea;
      }
    },
    []
  );

  // Realtime sync across ideas, comments, reactions, favorites, and wishlist
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`future-home-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_ideas',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        async (payload) => {
          if (payload.eventType === 'DELETE') {
            const removedId = (payload.old as { id?: string })?.id;
            if (!removedId) return;
            setIdeas((prev) => prev.filter((i) => i.id !== removedId));
            return;
          }
          const raw = payload.new as FutureHomeIdea;
          const hydrated = await hydrateIdeaUrl(raw);
          setIdeas((prev) => {
            const existing = prev.find((i) => i.id === hydrated.id);
            if (!existing) {
              return [
                { ...hydrated, comments: [], reactions: [], favorites: [] },
                ...prev,
              ];
            }
            return prev.map((i) =>
              i.id === hydrated.id
                ? {
                    ...existing,
                    ...hydrated,
                    signed_image_url:
                      hydrated.signed_image_url || existing.signed_image_url,
                  }
                : i
            );
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_idea_comments',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string; idea_id?: string };
            if (!oldRow.id) return;
            setIdeas((prev) =>
              prev.map((i) => ({
                ...i,
                comments: (i.comments ?? []).filter((c) => c.id !== oldRow.id),
              }))
            );
            return;
          }
          const c = payload.new as FutureHomeIdeaComment;
          setIdeas((prev) =>
            prev.map((i) => {
              if (i.id !== c.idea_id) return i;
              const existing = i.comments ?? [];
              if (existing.some((x) => x.id === c.id)) return i;
              return { ...i, comments: [...existing, c] };
            })
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_idea_reactions',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (!oldId) return;
            setIdeas((prev) =>
              prev.map((i) => ({
                ...i,
                reactions: (i.reactions ?? []).filter((r) => r.id !== oldId),
              }))
            );
            return;
          }
          const r = payload.new as FutureHomeIdeaReaction;
          setIdeas((prev) =>
            prev.map((i) => {
              if (i.id !== r.idea_id) return i;
              const existing = i.reactions ?? [];
              if (existing.some((x) => x.id === r.id)) return i;
              return { ...i, reactions: [...existing, r] };
            })
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_favorites',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (!oldId) return;
            setIdeas((prev) =>
              prev.map((i) => ({
                ...i,
                favorites: (i.favorites ?? []).filter((f) => f.id !== oldId),
              }))
            );
            return;
          }
          const f = payload.new as FutureHomeFavorite;
          setIdeas((prev) =>
            prev.map((i) => {
              if (i.id !== f.idea_id) return i;
              const existing = i.favorites ?? [];
              if (existing.some((x) => x.id === f.id)) return i;
              return { ...i, favorites: [...existing, f] };
            })
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_wishlist',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (!oldId) return;
            setWishlist((prev) => prev.filter((w) => w.id !== oldId));
            return;
          }
          const w = payload.new as FutureHomeWishlistItem;
          setWishlist((prev) => {
            const exists = prev.some((item) => item.id === w.id);
            return exists
              ? prev.map((item) => (item.id === w.id ? w : item))
              : [w, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, hydrateIdeaUrl]);

  const stats = useMemo(() => {
    const photosCount = ideas.filter((i) => Boolean(i.image_path)).length;
    const savedCount = ideas.filter((i) =>
      (i.favorites ?? []).some((f) => f.user_id === userId)
    ).length;
    const plannedOrDone = wishlist.filter(
      (w) => w.status === 'planned' || w.status === 'completed'
    ).length;
    return {
      totalIdeas: ideas.length,
      photosCount,
      savedCount,
      wishlistCount: wishlist.length,
      plannedOrDone,
    };
  }, [ideas, wishlist, userId]);

  const filteredIdeas = useMemo(() => {
    if (sectionFilter === 'all') return ideas;
    if (sectionFilter === 'favorites') {
      return ideas.filter((i) =>
        (i.favorites ?? []).some((f) => f.user_id === userId)
      );
    }
    return ideas.filter((i) => i.section === sectionFilter);
  }, [ideas, sectionFilter, userId]);

  function openNewIdeaModal() {
    setEditingIdea(null);
    setFormSection(
      FUTURE_HOME_SECTIONS.includes(sectionFilter as FutureHomeSection)
        ? (sectionFilter as FutureHomeSection)
        : FUTURE_HOME_SECTIONS[0]
    );
    setFormTitle('');
    setFormDescription('');
    setFormNotes('');
    setPhotoFile(null);
    setPhotoPreview(null);
    setModalOpen(true);
  }

  function openEditIdeaModal(idea: FutureHomeIdea) {
    setEditingIdea(idea);
    setFormSection(idea.section);
    setFormTitle(idea.title);
    setFormDescription(idea.description);
    setFormNotes(idea.personal_notes);
    setPhotoFile(null);
    setPhotoPreview(idea.signed_image_url ?? null);
    setModalOpen(true);
  }

  function handleSelectPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile('future-home-images', {
      type: file.type,
      size: file.size,
      name: file.name,
    });
    if (!check.valid) {
      toast(check.error, 'error');
      return;
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleSaveIdea(e: React.FormEvent) {
    e.preventDefault();
    if (savingIdea) return;
    if (!formTitle.trim()) {
      toast('Please enter an idea title.', 'error');
      return;
    }

    setSavingIdea(true);
    try {
      let imagePath = editingIdea?.image_path ?? null;

      if (photoFile) {
        const supabase = createClient();
        const safePath = buildSafeStoragePath(
          spaceId,
          photoFile.name,
          photoFile.type
        );
        const { error: uploadErr } = await supabase.storage
          .from('future-home-images')
          .upload(safePath, photoFile, {
            cacheControl: '3600',
            upsert: false,
            contentType: photoFile.type,
          });
        if (uploadErr) {
          toast(`Photo upload failed: ${uploadErr.message}`, 'error');
          setSavingIdea(false);
          return;
        }
        imagePath = safePath;
      }

      const url = editingIdea
        ? `/api/future-home/ideas/${editingIdea.id}`
        : '/api/future-home/ideas';
      const method = editingIdea ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: formSection,
          title: formTitle.trim(),
          description: formDescription.trim(),
          personalNotes: formNotes.trim(),
          imagePath,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not save Future Home idea.', 'error');
        return;
      }

      const saved = data.idea as FutureHomeIdea;
      setIdeas((prev) => {
        const exists = prev.some((i) => i.id === saved.id);
        if (!exists) return [saved, ...prev];
        return prev.map((i) =>
          i.id === saved.id
            ? {
                ...i,
                ...saved,
                comments: i.comments ?? [],
                reactions: i.reactions ?? [],
                favorites: i.favorites ?? [],
              }
            : i
        );
      });
      setModalOpen(false);
      toast(
        editingIdea
          ? 'Idea updated in Our Future Home.'
          : `Added to Our Future Home & notified ${partnerName} 🏡`,
        'success'
      );
    } catch {
      toast('Could not save idea. Please try again.', 'error');
    } finally {
      setSavingIdea(false);
    }
  }

  async function handleDeleteIdea(idea: FutureHomeIdea) {
    if (!confirm(`Delete "${idea.title}" from Our Future Home?`)) return;
    const prev = ideas;
    setIdeas((curr) => curr.filter((i) => i.id !== idea.id));
    try {
      const res = await fetch(`/api/future-home/ideas/${idea.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setIdeas(prev);
        toast('Could not delete idea.', 'error');
        return;
      }
      toast('Idea removed.', 'info');
    } catch {
      setIdeas(prev);
      toast('Failed to delete idea.', 'error');
    }
  }

  async function handleToggleFavorite(idea: FutureHomeIdea) {
    try {
      const res = await fetch(`/api/future-home/ideas/${idea.id}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_favorite' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not update favourite.', 'error');
        return;
      }
      setIdeas((prev) =>
        prev.map((i) => {
          if (i.id !== idea.id) return i;
          const favs = i.favorites ?? [];
          if (data.favorited && data.favorite) {
            return {
              ...i,
              favorites: favs.some((f) => f.user_id === userId)
                ? favs
                : [...favs, data.favorite as FutureHomeFavorite],
            };
          }
          return { ...i, favorites: favs.filter((f) => f.user_id !== userId) };
        })
      );
    } catch {
      toast('Failed to update favourite.', 'error');
    }
  }

  async function handleToggleReaction(
    idea: FutureHomeIdea,
    emoji: FutureHomeReactionEmoji
  ) {
    try {
      const res = await fetch(`/api/future-home/ideas/${idea.id}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_reaction', emoji }),
      });
      const data = await res.json();
      if (!res.ok) return;
      setIdeas((prev) =>
        prev.map((i) => {
          if (i.id !== idea.id) return i;
          const reacts = i.reactions ?? [];
          if (data.removedId) {
            return {
              ...i,
              reactions: reacts.filter((r) => r.id !== data.removedId),
            };
          }
          if (data.reaction) {
            const added = data.reaction as FutureHomeIdeaReaction;
            return {
              ...i,
              reactions: reacts.some((r) => r.id === added.id)
                ? reacts
                : [...reacts, added],
            };
          }
          return i;
        })
      );
    } catch {
      // ignore quietly
    }
  }

  async function handlePostComment(idea: FutureHomeIdea, e: React.FormEvent) {
    e.preventDefault();
    const text = (commentDrafts[idea.id] || '').trim();
    if (!text || sendingCommentFor) return;
    setSendingCommentFor(idea.id);
    try {
      const res = await fetch(`/api/future-home/ideas/${idea.id}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'comment', body: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not post comment.', 'error');
        return;
      }
      const created = data.comment as FutureHomeIdeaComment;
      setIdeas((prev) =>
        prev.map((i) => {
          if (i.id !== idea.id) return i;
          const existing = i.comments ?? [];
          return existing.some((c) => c.id === created.id)
            ? i
            : { ...i, comments: [...existing, created] };
        })
      );
      setCommentDrafts((prev) => ({ ...prev, [idea.id]: '' }));
    } catch {
      toast('Could not post comment.', 'error');
    } finally {
      setSendingCommentFor(null);
    }
  }

  async function handleDeleteComment(ideaId: string, commentId: string) {
    const res = await fetch(`/api/future-home/ideas/${ideaId}/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_comment', commentId }),
    });
    if (res.ok) {
      setIdeas((prev) =>
        prev.map((i) =>
          i.id === ideaId
            ? {
                ...i,
                comments: (i.comments ?? []).filter((c) => c.id !== commentId),
              }
            : i
        )
      );
    }
  }

  async function handleAddWishlist(e: React.FormEvent) {
    e.preventDefault();
    if (!wishTitle.trim() || savingWish) return;
    setSavingWish(true);
    try {
      const res = await fetch('/api/future-home/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: wishTitle.trim(),
          section: wishSection,
          notes: wishNotes.trim(),
          status: 'dreaming',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not add wishlist item.', 'error');
        return;
      }
      const item = data.item as FutureHomeWishlistItem;
      setWishlist((prev) =>
        prev.some((w) => w.id === item.id) ? prev : [item, ...prev]
      );
      setWishTitle('');
      setWishNotes('');
      toast(`Added to Future Home Wishlist & notified ${partnerName} ✨`, 'success');
    } catch {
      toast('Could not add wishlist item.', 'error');
    } finally {
      setSavingWish(false);
    }
  }

  async function handleUpdateWishStatus(
    item: FutureHomeWishlistItem,
    nextStatus: FutureHomeWishlistStatus
  ) {
    const prev = wishlist;
    setWishlist((curr) =>
      curr.map((w) => (w.id === item.id ? { ...w, status: nextStatus } : w))
    );
    const res = await fetch('/api/future-home/wishlist', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, status: nextStatus }),
    });
    if (!res.ok) {
      setWishlist(prev);
      toast('Could not update wishlist status.', 'error');
    }
  }

  async function handleDeleteWish(id: string) {
    const prev = wishlist;
    setWishlist((curr) => curr.filter((w) => w.id !== id));
    const res = await fetch('/api/future-home/wishlist', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) {
      setWishlist(prev);
      toast('Could not delete wishlist item.', 'error');
    }
  }

  const resolveAuthor = (uid: string) =>
    uid === userId ? `You (${myName})` : partnerName;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Collaborative Architectural Studio
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Our Future Home Designer
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Design rooms in 2D together, choose finishes and styles, save home
            versions, and keep all private inspiration photos and wishlist plans.
          </p>
        </div>

        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={openNewIdeaModal}
        >
          Add Inspiration Photo
        </Button>
      </div>

      {/* Visual Summary Dashboard (Warm Ivory, Mushroom Beige & Walnut Brown) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-gradient-to-br from-[#EDE6DB] to-[#FAF7F2] border border-[#C9B7A6] p-4 shadow-sm">
          <span className="font-label text-[10px] uppercase tracking-widest text-[#5E3A28] block">
            Studio Blueprint
          </span>
          <span className="font-headline text-headline-md text-[#2E231D] tabular-nums">
            {studioStats.roomCount} rooms · {studioStats.furnitureCount} pieces
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4">
          <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
            Inspiration &amp; Photos
          </span>
          <span className="font-headline text-headline-md text-heading tabular-nums">
            {stats.totalIdeas} ({stats.photosCount} photos)
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4">
          <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
            Saved Versions &amp; Pins
          </span>
          <span className="font-headline text-headline-md text-rose-accent tabular-nums">
            {studioStats.savedVersionsCount} plans · {stats.savedCount} pins
          </span>
        </div>
        <div className="rounded-xl bg-surface-container border border-champagne/30 p-4">
          <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-muted block">
            Wishlist ({stats.plannedOrDone}/{stats.wishlistCount})
          </span>
          <span className="font-headline text-headline-md text-sage-accent tabular-nums">
            {stats.wishlistCount} items
          </span>
        </div>
      </div>

      {migrationPending && (
        <div className="rounded-xl bg-warning/10 border border-warning/40 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-on-surface">
            Database migration{' '}
            <code className="font-mono text-xs">
              supabase/migrations/0009_new_couple_features.sql
            </code>{' '}
            has not been applied yet. Apply it in Supabase to enable Our Future Home boards and private inspiration photos.
          </p>
        </div>
      )}

      {designerMigrationPending && (
        <div className="rounded-xl bg-[#EFE7DA] border border-[#C9B7A6] p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#7D3B32] shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-[#2E231D]">
            Run{' '}
            <code className="font-mono text-xs">
              supabase/migrations/0010_dream_home_designer.sql
            </code>{' '}
            in your Supabase SQL Editor to persist multi-version 2D Dream Home
            designs, partner room votes, and collaborative comments across sessions.
            You can design live in the studio right now!
          </p>
        </div>
      )}

      {/* Main Mode Tabs: 2D Dream Home Studio / Inspiration Board / Shared Wishlist */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveView('studio')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-label text-label-md border transition-colors ${
            activeView === 'studio'
              ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28] shadow-sm'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
          }`}
        >
          <Paintbrush className="w-4 h-4" />
          <span>2D Dream Home Designer</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('rooms')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-label text-label-md border transition-colors ${
            activeView === 'rooms'
              ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28] shadow-sm'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>Inspiration &amp; Photos ({ideas.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('wishlist')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-label text-label-md border transition-colors ${
            activeView === 'wishlist'
              ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28] shadow-sm'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          <span>Shared Wishlist ({wishlist.length})</span>
        </button>
      </div>

      {activeView === 'studio' ? (
        <DreamHomeDesigner
          spaceId={spaceId}
          userId={userId}
          myName={myName}
          partnerName={partnerName}
          initialProjects={initialDesigns}
          initialComments={initialDesignComments}
          initialVotes={initialDesignVotes}
          designerMigrationPending={designerMigrationPending}
          onStatsChange={setStudioStats}
        />
      ) : activeView === 'rooms' ? (
        <>
          {/* Room / Section Filters */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSectionFilter('all')}
              className={`rounded-full px-3.5 py-1.5 font-label text-label-sm border transition-colors ${
                sectionFilter === 'all'
                  ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne'
              }`}
            >
              All Sections ({ideas.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionFilter('favorites')}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 font-label text-label-sm border transition-colors ${
                sectionFilter === 'favorites'
                  ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
                  : 'bg-surface-container text-[#7D3B32] border-[#C9B0A6] hover:border-[#7D3B32]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({stats.savedCount})</span>
            </button>
            {FUTURE_HOME_SECTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                className={`rounded-full px-3.5 py-1.5 font-label text-label-sm border transition-colors ${
                  sectionFilter === sec
                    ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                    : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne/60'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>

          {filteredIdeas.length === 0 ? (
            <EmptyState
              icon={<Home className="w-6 h-6" />}
              title="Start designing your dream home"
              description="Add room ideas, private inspiration photos, and heartfelt notes about the home you want to build together."
              action={
                <Button
                  type="button"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={openNewIdeaModal}
                >
                  Add First Home Idea
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {filteredIdeas.map((idea) => {
                const isMine = idea.created_by === userId;
                const isFav = (idea.favorites ?? []).some(
                  (f) => f.user_id === userId
                );
                const favCount = (idea.favorites ?? []).length;
                const comments = idea.comments ?? [];
                const reactions = idea.reactions ?? [];

                return (
                  <article
                    key={idea.id}
                    className="rounded-xl bg-surface-container border border-champagne/35 overflow-hidden shadow-lg flex flex-col justify-between"
                  >
                    {idea.signed_image_url && (
                      <div className="w-full aspect-[16/10] bg-[#E8E1D7] overflow-hidden border-b border-outline-variant">
                        <img
                          src={idea.signed_image_url}
                          alt={idea.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-5 flex flex-col gap-3.5 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#5E3A28] px-2.5 py-0.5 font-label text-[11px] text-[#FAF7F2]">
                            {idea.section}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-label text-[11px] border ${
                              isMine
                                ? 'bg-[#EFE7DA] text-[#5E3A28] border-[#C9B7A6]'
                                : 'bg-[#EAE3DD] text-[#7D3B32] border-[#C9B0A6]'
                            }`}
                          >
                            Added by {resolveAuthor(idea.created_by)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={isFav ? 'Remove from favourites' : 'Save to favourites'}
                            onClick={() => void handleToggleFavorite(idea)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 border text-xs transition-colors ${
                              isFav
                                ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
                                : 'bg-[#FAF7F2] text-[#5E3A28] border-[#C9B7A6] hover:border-[#7D3B32]'
                            }`}
                          >
                            <Bookmark
                              className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`}
                            />
                            {favCount > 0 && <span>{favCount}</span>}
                          </button>

                          {isMine && (
                            <>
                              <button
                                type="button"
                                aria-label={`Edit ${idea.title}`}
                                onClick={() => openEditIdeaModal(idea)}
                                className="p-1.5 rounded-full text-gold-accent hover:text-heading hover:bg-surface-container-high"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${idea.title}`}
                                onClick={() => void handleDeleteIdea(idea)}
                                className="p-1.5 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div>
                        <h2 className="font-headline text-headline-md text-heading">
                          {idea.title}
                        </h2>
                        {idea.description && (
                          <p className="font-body text-body-sm text-on-surface-variant mt-1 whitespace-pre-wrap">
                            {idea.description}
                          </p>
                        )}
                        {idea.personal_notes && (
                          <div className="mt-2.5 rounded-lg bg-[#EFE7DA] border border-[#C9B7A6] px-3.5 py-2.5">
                            <span className="font-label text-[10px] uppercase tracking-wider text-[#5E3A28] block">
                              Personal Note
                            </span>
                            <p className="font-quote italic text-body-sm text-[#2E231D] whitespace-pre-wrap">
                              “{idea.personal_notes}”
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Emoji Reactions Bar */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {FUTURE_HOME_REACTIONS.map((emoji) => {
                          const matches = reactions.filter(
                            (r) => r.emoji === emoji
                          );
                          const iReacted = matches.some(
                            (r) => r.user_id === userId
                          );
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleToggleReaction(idea, emoji)}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs border transition-colors ${
                                iReacted
                                  ? 'bg-[#5E3A28] border-[#5E3A28] text-[#FAF7F2]'
                                  : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-champagne/60'
                              }`}
                            >
                              <span>{emoji}</span>
                              {matches.length > 0 && (
                                <span className="font-label text-[11px] tabular-nums">
                                  {matches.length}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Comments Thread */}
                      <div className="pt-3 border-t border-outline-variant/60 flex flex-col gap-2.5">
                        <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-champagne">
                          <MessageCircle className="w-3.5 h-3.5" />
                          Comments ({comments.length})
                        </span>

                        {comments.length > 0 && (
                          <ul className="flex flex-col gap-2 max-h-44 overflow-y-auto pr-1">
                            {comments.map((c) => (
                              <li
                                key={c.id}
                                className="rounded-lg bg-surface-container-low border border-outline-variant/70 px-3 py-2 flex items-start justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-label text-champagne mr-1.5">
                                    {resolveAuthor(c.user_id)}:
                                  </span>
                                  <span className="font-body text-on-surface break-words">
                                    {c.body}
                                  </span>
                                  <span className="block text-[10px] text-on-surface-muted mt-0.5">
                                    {formatRelativeTime(c.created_at)}
                                  </span>
                                </div>
                                {c.user_id === userId && (
                                  <button
                                    type="button"
                                    aria-label="Delete comment"
                                    onClick={() =>
                                      void handleDeleteComment(idea.id, c.id)
                                    }
                                    className="p-1 rounded text-on-surface-muted hover:text-error shrink-0"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}

                        <form
                          onSubmit={(e) => void handlePostComment(idea, e)}
                          className="flex flex-wrap sm:flex-nowrap gap-2"
                        >
                          <input
                            type="text"
                            maxLength={1500}
                            value={commentDrafts[idea.id] || ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [idea.id]: e.target.value,
                              }))
                            }
                            placeholder={`Leave a comment for ${partnerName}...`}
                            className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-1.5 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            variant="secondary"
                            loading={sendingCommentFor === idea.id}
                            icon={<Send className="w-3.5 h-3.5" />}
                            className="shrink-0"
                          >
                            Send
                          </Button>
                        </form>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Shared Home Wishlist Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-xl bg-surface-container border border-champagne/40 p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-heading">
                Add to Our Home Wishlist
              </h2>
              <Sparkles className="w-4 h-4 text-champagne" />
            </div>

            <form onSubmit={handleAddWishlist} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-champagne">
                  What do we want in our future home?
                </span>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={wishTitle}
                  onChange={(e) => setWishTitle(e.target.value)}
                  placeholder="e.g., Floor-to-ceiling bookshelves, espresso bar, sunset balcony"
                  className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-champagne">
                  Room / Section
                </span>
                <select
                  value={wishSection}
                  onChange={(e) =>
                    setWishSection(e.target.value as FutureHomeSection)
                  }
                  className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
                >
                  {FUTURE_HOME_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-champagne">
                  Notes (Optional)
                </span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={wishNotes}
                  onChange={(e) => setWishNotes(e.target.value)}
                  placeholder="Colors, details, or why we want it..."
                  className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
                />
              </label>

              <Button type="submit" loading={savingWish} icon={<Plus className="w-4 h-4" />}>
                Add Wishlist Item
              </Button>
            </form>
          </section>

          <section className="lg:col-span-7 flex flex-col gap-3">
            {wishlist.length === 0 ? (
              <EmptyState
                icon={<ListChecks className="w-6 h-6" />}
                title="Our wishlist is waiting"
                description="List the details you dream of having in your shared home and mark them as planned or completed as you go."
              />
            ) : (
              wishlist.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl bg-surface-container border border-champagne/30 p-4 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="rounded-full bg-surface-container-low border border-champagne/35 px-2.5 py-0.5 font-label text-[11px] text-champagne">
                          {item.section}
                        </span>
                        <span className="font-label text-[11px] text-on-surface-muted">
                          Added by {resolveAuthor(item.created_by)}
                        </span>
                      </div>
                      <h3
                        className={`font-headline text-body-lg ${
                          item.status === 'completed'
                            ? 'line-through text-on-surface-muted'
                            : 'text-heading'
                        }`}
                      >
                        {item.title}
                      </h3>
                      {item.notes && (
                        <p className="font-body text-body-sm text-on-surface-variant mt-1">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    {item.created_by === userId && (
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => void handleDeleteWish(item.id)}
                        className="p-1.5 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/50">
                    {(
                      [
                        { key: 'dreaming', label: 'Dreaming' },
                        { key: 'planned', label: 'Planned' },
                        { key: 'completed', label: 'Completed' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.key}
                        type="button"
                        onClick={() => void handleUpdateWishStatus(item, st.key)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-label text-label-sm border transition-colors ${
                          item.status === st.key
                            ? st.key === 'completed'
                              ? 'bg-[#566345] text-[#FAF7F2] border-[#566345] font-semibold'
                              : st.key === 'planned'
                                ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32] font-semibold'
                                : 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                            : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:border-champagne/60'
                        }`}
                      >
                        {st.key === 'completed' && (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </article>
              ))
            )}
          </section>
        </div>
      )}

      {/* Add / Edit Idea Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingIdea ? 'Edit Home Idea' : 'Add Idea to Our Future Home'}
        subtitle="Photos are encrypted and stored privately in your Couple Space bucket."
      >
        <form onSubmit={handleSaveIdea} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Room / Section
              </span>
              <select
                value={formSection}
                onChange={(e) =>
                  setFormSection(e.target.value as FutureHomeSection)
                }
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              >
                {FUTURE_HOME_SECTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-champagne">
                Idea Title
              </span>
              <input
                type="text"
                required
                maxLength={160}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Cozy Burgundy Reading Nook"
                className="w-full min-w-0 rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Description
            </span>
            <textarea
              rows={3}
              maxLength={3000}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Describe the layout, lighting, furniture, or atmosphere..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Personal Notes (Optional)
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="e.g., Where we'll have morning coffee together every weekend..."
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface focus:outline-none focus:border-champagne resize-y"
            />
          </label>

          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-champagne">
              Private Inspiration Photo (Optional)
            </span>
            <label className="cursor-pointer rounded-xl border border-dashed border-champagne/45 bg-surface-container-low p-4 flex flex-col items-center justify-center gap-2 hover:border-champagne text-center">
              <ImagePlus className="w-6 h-6 text-champagne" />
              <span className="font-label text-label-sm text-heading">
                {photoFile ? photoFile.name : 'Choose JPG, PNG, WebP or HEIC photo'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                onChange={handleSelectPhoto}
                className="sr-only"
              />
            </label>
            {photoPreview && (
              <div className="rounded-lg overflow-hidden border border-champagne/30 max-h-48 bg-dark-wine">
                <img
                  src={photoPreview}
                  alt="Preview"
                  className="w-full h-44 object-cover"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={savingIdea}>
              {editingIdea ? 'Save Changes' : 'Save Idea'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
