'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  Grid3X3,
  Heart,
  Home,
  Layers,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Paintbrush,
  Palette,
  Plus,
  RotateCw,
  Save,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type {
  DreamHomeFloorMaterial,
  DreamHomePlacedItem,
  DreamHomeRoom,
  DreamHomeRoomType,
  DreamHomeStyleId,
  DreamHomeVoteTargetType,
  DreamHomeWallpaper,
  FutureHomeDesignComment,
  FutureHomeDesignProject,
  FutureHomeDesignVote,
} from '@/types/database';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  applyStylePresetToRooms,
  buildTemplateRooms,
  clampPlacedItemToRoom,
  DREAM_HOME_STYLES,
  FLOOR_MATERIAL_OPTIONS,
  FURNITURE_CATALOG,
  getFurnitureSpec,
  HOUSE_TEMPLATES,
  makePlacedItem,
  ROOM_CANVAS_HEIGHT,
  ROOM_CANVAS_WIDTH,
  ROOM_TYPES,
  WALL_COLOR_SWATCHES,
  WALLPAPER_OPTIONS,
  type FurnitureCategory,
} from '@/lib/future-home-designer';
import {
  FurnitureGlyph,
  getRoomFloorStyle,
  getRoomWallStyle,
} from '@/components/future-home/FurnitureGlyph';
import { RoomVisualPreview } from '@/components/future-home/RoomVisualPreview';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';

interface DreamHomeDesignerProps {
  spaceId: string;
  userId: string;
  myName: string;
  partnerName: string;
  initialProjects: FutureHomeDesignProject[];
  initialComments: FutureHomeDesignComment[];
  initialVotes: FutureHomeDesignVote[];
  designerMigrationPending: boolean;
  onStatsChange?: (stats: {
    roomCount: number;
    furnitureCount: number;
    savedVersionsCount: number;
  }) => void;
}

const CATALOG_CATEGORIES: Array<'All' | FurnitureCategory> = [
  'All',
  'Seating',
  'Bedroom & Storage',
  'Tables & Dining',
  'Kitchen & Bath',
  'Lighting & Rugs',
  'Plants & Decor',
];

function createFallbackProject(spaceId: string, userId: string): FutureHomeDesignProject {
  const now = new Date().toISOString();
  return {
    id: 'local-draft-home',
    couple_space_id: spaceId,
    created_by: userId,
    title: 'Our Parisian Dream Home (v1)',
    template_key: 'paris-apartment',
    style_key: 'Classic European',
    is_active: true,
    is_favorite: false,
    rooms: buildTemplateRooms('paris-apartment'),
    created_at: now,
    updated_at: now,
  };
}

export function DreamHomeDesigner({
  spaceId,
  userId,
  myName,
  partnerName,
  initialProjects,
  initialComments,
  initialVotes,
  designerMigrationPending,
  onStatsChange,
}: DreamHomeDesignerProps) {
  const { toast } = useToast();

  const [projects, setProjects] = useState<FutureHomeDesignProject[]>(() =>
    initialProjects.length > 0
      ? initialProjects
      : [createFallbackProject(spaceId, userId)]
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const active = initialProjects.find((p) => p.is_active) ?? initialProjects[0];
    return active ? active.id : 'local-draft-home';
  });
  const [comments, setComments] = useState<FutureHomeDesignComment[]>(initialComments);
  const [votes, setVotes] = useState<FutureHomeDesignVote[]>(initialVotes);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    () => activeProject?.rooms[0]?.id ?? 'room-living'
  );
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'studio' | 'preview' | 'house'>(
    'studio'
  );
  const [rightPanelTab, setRightPanelTab] = useState<
    'catalog' | 'materials' | 'styles' | 'collaborate'
  >('catalog');
  const [catalogCategory, setCatalogCategory] = useState<'All' | FurnitureCategory>(
    'All'
  );
  const [gridSnap, setGridSnap] = useState(true);
  const [fullScreenPreview, setFullScreenPreview] = useState(false);

  // Version & Room creation modals
  const [newVersionOpen, setNewVersionOpen] = useState(false);
  const [newVersionTitle, setNewVersionTitle] = useState('Summer Retreat Draft');
  const [newVersionTemplate, setNewVersionTemplate] = useState('paris-apartment');
  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('Sunlit Study');
  const [newRoomType, setNewRoomType] = useState<DreamHomeRoomType>('Living Room');

  // Collaboration input state
  const [commentText, setCommentText] = useState('');
  const [savingDesign, setSavingDesign] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(
    initialProjects.length === 0 && !designerMigrationPending
  );

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    itemId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  // Sync activeRoom cleanly when switching project or rooms
  const activeRoom = useMemo(() => {
    const rooms = activeProject?.rooms ?? [];
    return rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null;
  }, [activeProject, selectedRoomId]);

  const selectedItem = useMemo(
    () => activeRoom?.items.find((i) => i.id === selectedItemId) ?? null,
    [activeRoom, selectedItemId]
  );

  // Notify parent summary cards whenever room/furniture counts change
  useEffect(() => {
    if (!onStatsChange || !activeProject) return;
    const furnitureCount = activeProject.rooms.reduce(
      (sum, r) => sum + r.items.length,
      0
    );
    onStatsChange({
      roomCount: activeProject.rooms.length,
      furnitureCount,
      savedVersionsCount: projects.filter((p) => p.id !== 'local-draft-home').length,
    });
  }, [activeProject, projects, onStatsChange]);

  // Realtime sync across partners for collaborative designing
  useEffect(() => {
    if (!isSupabaseConfigured() || designerMigrationPending) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`dream-home-studio-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_projects',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = payload.new as FutureHomeDesignProject;
            setProjects((prev) =>
              prev.some((p) => p.id === added.id)
                ? prev
                : [added, ...prev.filter((p) => p.id !== 'local-draft-home')]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as FutureHomeDesignProject;
            setProjects((prev) =>
              prev.map((p) => (p.id === updated.id ? updated : p))
            );
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id: string };
            setProjects((prev) => prev.filter((p) => p.id !== removed.id));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_design_comments',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const c = payload.new as FutureHomeDesignComment;
            setComments((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]));
          } else if (payload.eventType === 'DELETE') {
            const c = payload.old as { id: string };
            setComments((prev) => prev.filter((x) => x.id !== c.id));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'future_home_design_votes',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const v = payload.new as FutureHomeDesignVote;
            setVotes((prev) => {
              const others = prev.filter((x) => x.id !== v.id);
              return [...others, v];
            });
          } else if (payload.eventType === 'DELETE') {
            const v = payload.old as { id: string };
            setVotes((prev) => prev.filter((x) => x.id !== v.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, designerMigrationPending]);

  const mutateActiveProject = useCallback(
    (updater: (prev: FutureHomeDesignProject) => FutureHomeDesignProject) => {
      setProjects((curr) =>
        curr.map((p) => (p.id === activeProject.id ? updater(p) : p))
      );
      setHasUnsavedChanges(true);
    },
    [activeProject?.id]
  );

  const mutateActiveRoom = useCallback(
    (updater: (room: DreamHomeRoom) => DreamHomeRoom) => {
      if (!activeRoom) return;
      mutateActiveProject((proj) => ({
        ...proj,
        rooms: proj.rooms.map((r) => (r.id === activeRoom.id ? updater(r) : r)),
      }));
    },
    [activeRoom, mutateActiveProject]
  );

  // Pointer drag / resize inside the 2D floorplan canvas
  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      const box = canvasRef.current?.getBoundingClientRect();
      if (!drag || !box || !activeRoom) return;

      const scaleX = ROOM_CANVAS_WIDTH / box.width;
      const scaleY = ROOM_CANVAS_HEIGHT / box.height;
      const dx = (e.clientX - drag.startClientX) * scaleX;
      const dy = (e.clientY - drag.startClientY) * scaleY;
      const snap = (val: number) => (gridSnap ? Math.round(val / 16) * 16 : val);

      mutateActiveRoom((room) => ({
        ...room,
        items: room.items.map((item) => {
          if (item.id !== drag.itemId) return item;
          if (drag.mode === 'move') {
            return clampPlacedItemToRoom({
              ...item,
              x: snap(drag.startX + dx),
              y: snap(drag.startY + dy),
            });
          }
          return clampPlacedItemToRoom({
            ...item,
            width: snap(drag.startW + dx),
            height: snap(drag.startH + dy),
          });
        }),
      }));
    },
    [activeRoom, gridSnap, mutateActiveRoom]
  );

  const handleCanvasPointerUp = useCallback(() => {
    dragStateRef.current = null;
  }, []);

  function addCatalogItemToRoom(
    catalogId: string,
    coords?: { x: number; y: number }
  ) {
    if (!activeRoom) return;
    const item = clampPlacedItemToRoom(
      makePlacedItem(catalogId, coords ? { x: coords.x, y: coords.y } : {})
    );
    mutateActiveRoom((room) => ({
      ...room,
      items: [...room.items, item],
    }));
    setSelectedItemId(item.id);
    if (workspaceMode === 'house') {
      setWorkspaceMode('studio');
    }
    toast(`Placed ${item.label} in ${activeRoom.name}.`, 'success');
  }

  function handleDropCatalogOnCanvas(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const catalogId = e.dataTransfer.getData('text/dream-home-catalog');
    const box = canvasRef.current?.getBoundingClientRect();
    if (!catalogId || !box) return;

    const spec = getFurnitureSpec(catalogId);
    const scaleX = ROOM_CANVAS_WIDTH / box.width;
    const scaleY = ROOM_CANVAS_HEIGHT / box.height;
    const rawX =
      (e.clientX - box.left) * scaleX - (spec?.defaultWidth ?? 60) / 2;
    const rawY =
      (e.clientY - box.top) * scaleY - (spec?.defaultHeight ?? 60) / 2;
    addCatalogItemToRoom(catalogId, { x: rawX, y: rawY });
  }

  function updateSelectedItem(patch: Partial<DreamHomePlacedItem>) {
    if (!selectedItemId) return;
    mutateActiveRoom((room) => ({
      ...room,
      items: room.items.map((it) =>
        it.id === selectedItemId ? clampPlacedItemToRoom({ ...it, ...patch }) : it
      ),
    }));
  }

  function removeSelectedItem() {
    if (!selectedItemId) return;
    mutateActiveRoom((room) => ({
      ...room,
      items: room.items.filter((it) => it.id !== selectedItemId),
    }));
    setSelectedItemId(null);
  }

  function duplicateSelectedItem() {
    if (!selectedItem) return;
    const copy = clampPlacedItemToRoom({
      ...selectedItem,
      id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      x: selectedItem.x + 24,
      y: selectedItem.y + 24,
    });
    mutateActiveRoom((room) => ({
      ...room,
      items: [...room.items, copy],
    }));
    setSelectedItemId(copy.id);
  }

  async function persistDesignChanges(projectToSave = activeProject) {
    if (!projectToSave) return;
    if (designerMigrationPending) {
      toast(
        'Apply supabase/migrations/0010_dream_home_designer.sql in Supabase to save designs to cloud.',
        'info'
      );
      return;
    }

    setSavingDesign(true);
    try {
      const isPersisted = projectToSave.id !== 'local-draft-home';
      const url = isPersisted
        ? `/api/future-home/designs/${projectToSave.id}`
        : '/api/future-home/designs';
      const method = isPersisted ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: projectToSave.title,
          templateKey: projectToSave.template_key,
          styleKey: projectToSave.style_key,
          rooms: projectToSave.rooms,
          isFavorite: projectToSave.is_favorite,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not save Dream Home design.', 'error');
        return;
      }

      const saved = data.project as FutureHomeDesignProject;
      setProjects((prev) => {
        const cleaned = prev.filter(
          (p) => p.id !== saved.id && p.id !== 'local-draft-home'
        );
        return [saved, ...cleaned];
      });
      setActiveProjectId(saved.id);
      setHasUnsavedChanges(false);
      toast('Dream Home design saved & synced!', 'success');
    } catch {
      toast('Network error while saving Dream Home design.', 'error');
    } finally {
      setSavingDesign(false);
    }
  }

  async function handleCreateNewVersion(e: React.FormEvent, cloneCurrent: boolean) {
    e.preventDefault();
    const title = newVersionTitle.trim();
    if (!title) return;

    const chosenTemplate = HOUSE_TEMPLATES.find((t) => t.key === newVersionTemplate);
    const roomsPayload = cloneCurrent
      ? activeProject.rooms
      : buildTemplateRooms(newVersionTemplate);
    const stylePayload: DreamHomeStyleId = cloneCurrent
      ? activeProject.style_key
      : chosenTemplate?.style ?? 'Classic European';

    if (designerMigrationPending) {
      const localProj: FutureHomeDesignProject = {
        ...createFallbackProject(spaceId, userId),
        id: `local-${Date.now().toString(36)}`,
        title,
        template_key: cloneCurrent ? activeProject.template_key : newVersionTemplate,
        style_key: stylePayload,
        rooms: roomsPayload,
      };
      setProjects((prev) => [localProj, ...prev]);
      setActiveProjectId(localProj.id);
      setSelectedRoomId(roomsPayload[0]?.id ?? '');
      setNewVersionOpen(false);
      toast(`Created local draft “${title}”.`, 'info');
      return;
    }

    setSavingDesign(true);
    try {
      const res = await fetch('/api/future-home/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          templateKey: cloneCurrent ? activeProject.template_key : newVersionTemplate,
          styleKey: stylePayload,
          rooms: roomsPayload,
          isFavorite: false,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not create new design version.', 'error');
        return;
      }
      const created = data.project as FutureHomeDesignProject;
      setProjects((prev) => [
        created,
        ...prev.filter((p) => p.id !== 'local-draft-home'),
      ]);
      setActiveProjectId(created.id);
      setSelectedRoomId(created.rooms[0]?.id ?? '');
      setHasUnsavedChanges(false);
      setNewVersionOpen(false);
      toast(`Saved new design version “${created.title}” ✨`, 'success');
    } finally {
      setSavingDesign(false);
    }
  }

  async function handleToggleFavoriteVersion() {
    if (!activeProject) return;
    const nextFav = !activeProject.is_favorite;
    mutateActiveProject((p) => ({ ...p, is_favorite: nextFav }));

    if (designerMigrationPending || activeProject.id === 'local-draft-home') {
      return;
    }
    const res = await fetch(`/api/future-home/designs/${activeProject.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavorite: nextFav }),
    });
    if (res.ok) {
      setHasUnsavedChanges(false);
      toast(
        nextFav ? 'Marked design as Favourite ★' : 'Removed Favourite star.',
        'info'
      );
    }
  }

  async function handleDeleteVersion(projectId: string) {
    if (projects.length <= 1) {
      toast('Keep at least one home layout in the studio.', 'info');
      return;
    }
    if (designerMigrationPending || projectId.startsWith('local-')) {
      const next = projects.filter((p) => p.id !== projectId);
      setProjects(next);
      setActiveProjectId(next[0].id);
      return;
    }
    const res = await fetch(`/api/future-home/designs/${projectId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const next = projects.filter((p) => p.id !== projectId);
      setProjects(next);
      setActiveProjectId(next[0].id);
      toast('Removed saved design version.', 'info');
    }
  }

  function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    const name = newRoomName.trim() || newRoomType;
    const idx = activeProject.rooms.length;
    const newRoom: DreamHomeRoom = {
      id: `room-${Date.now().toString(36)}`,
      name,
      type: newRoomType,
      width: ROOM_CANVAS_WIDTH,
      height: ROOM_CANVAS_HEIGHT,
      wallColor: newRoomType === 'Garden' ? '#DDE0D3' : '#FAF7F0',
      wallpaper: newRoomType === 'Garden' ? 'botanical' : 'smooth',
      floorMaterial: newRoomType === 'Garden' ? 'garden-lawn' : 'warm-oak',
      floorColor: newRoomType === 'Garden' ? '#7B8A66' : '#CFAF86',
      lightingMood: 'golden-hour',
      floorX: idx % 3,
      floorY: Math.floor(idx / 3),
      items: [],
    };
    mutateActiveProject((p) => ({
      ...p,
      rooms: [...p.rooms, newRoom],
    }));
    setSelectedRoomId(newRoom.id);
    setSelectedItemId(null);
    setWorkspaceMode('studio');
    setAddRoomOpen(false);
    toast(`Added room “${name}”.`, 'success');
  }

  function handleDeleteRoom(roomId: string) {
    if (activeProject.rooms.length <= 1) {
      toast('Your Dream Home needs at least one room.', 'info');
      return;
    }
    const remaining = activeProject.rooms.filter((r) => r.id !== roomId);
    mutateActiveProject((p) => ({ ...p, rooms: remaining }));
    setSelectedRoomId(remaining[0].id);
    setSelectedItemId(null);
  }

  async function handleCastVote(
    targetType: DreamHomeVoteTargetType,
    targetId: string,
    vote: 1 | -1
  ) {
    if (designerMigrationPending || activeProject.id === 'local-draft-home') {
      toast('Save the design to Supabase first to cast collaborative votes.', 'info');
      return;
    }

    const res = await fetch(
      `/api/future-home/designs/${activeProject.id}/collaborate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'vote',
          targetType,
          targetId,
          vote,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Could not record vote.', 'error');
      return;
    }
    if (data.removedId) {
      setVotes((prev) => prev.filter((v) => v.id !== data.removedId));
    } else if (data.voteRecord) {
      const rec = data.voteRecord as FutureHomeDesignVote;
      setVotes((prev) => [...prev.filter((v) => v.id !== rec.id), rec]);
    }
  }

  async function handlePostRoomComment(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    if (designerMigrationPending || activeProject.id === 'local-draft-home') {
      toast('Save the design to Supabase first to post room suggestions.', 'info');
      return;
    }

    const res = await fetch(
      `/api/future-home/designs/${activeProject.id}/collaborate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'comment',
          roomId: activeRoom?.id ?? null,
          body: trimmed,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Could not post note.', 'error');
      return;
    }
    const created = data.comment as FutureHomeDesignComment;
    setComments((prev) =>
      prev.some((c) => c.id === created.id) ? prev : [...prev, created]
    );
    setCommentText('');
  }

  function renderVoteBar(
    targetType: DreamHomeVoteTargetType,
    targetId: string,
    label?: string
  ) {
    const matching = votes.filter(
      (v) =>
        v.project_id === activeProject.id &&
        v.target_type === targetType &&
        v.target_id === targetId
    );
    const upVotes = matching.filter((v) => v.vote === 1).length;
    const downVotes = matching.filter((v) => v.vote === -1).length;
    const myVote = matching.find((v) => v.user_id === userId)?.vote ?? 0;

    return (
      <div className="inline-flex items-center gap-1.5">
        {label && (
          <span className="font-label text-[11px] text-on-surface-muted mr-1">
            {label}
          </span>
        )}
        <button
          type="button"
          onClick={() => void handleCastVote(targetType, targetId, 1)}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] border transition-colors ${
            myVote === 1
              ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-[#5E3A28]'
          }`}
        >
          <ThumbsUp className="w-3 h-3" />
          <span className="tabular-nums">{upVotes}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCastVote(targetType, targetId, -1)}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] border transition-colors ${
            myVote === -1
              ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-[#7D3B32]'
          }`}
        >
          <ThumbsDown className="w-3 h-3" />
          <span className="tabular-nums">{downVotes}</span>
        </button>
      </div>
    );
  }

  const filteredCatalog = useMemo(
    () =>
      catalogCategory === 'All'
        ? FURNITURE_CATALOG
        : FURNITURE_CATALOG.filter((item) => item.category === catalogCategory),
    [catalogCategory]
  );

  const projectComments = useMemo(
    () =>
      comments.filter(
        (c) =>
          c.project_id === activeProject.id &&
          (!activeRoom || !c.room_id || c.room_id === activeRoom.id)
      ),
    [comments, activeProject.id, activeRoom]
  );

  if (!activeProject || !activeRoom) return null;

  return (
    <div className="flex flex-col gap-5">
      {/* Studio Top Bar: Saved Versions, Interior Style & Actions */}
      <section className="rounded-2xl bg-gradient-to-br from-[#FAF7F2] via-[#EFE7DA] to-[#E5D9C6] border border-[#C9B7A6] p-4 sm:p-5 shadow-md flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
            <select
              aria-label="Select saved home design version"
              value={activeProject.id}
              onChange={(e) => {
                const chosen = projects.find((p) => p.id === e.target.value);
                if (chosen) {
                  setActiveProjectId(chosen.id);
                  setSelectedRoomId(chosen.rooms[0]?.id ?? '');
                  setSelectedItemId(null);
                  setHasUnsavedChanges(false);
                }
              }}
              className="max-w-xs rounded-lg bg-[#FFFFFF] border border-[#B09D8C] px-3 py-2 font-headline text-body-md text-[#2E231D] focus:outline-none focus:border-[#5E3A28]"
            >
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.is_favorite ? '★ ' : ''}
                  {proj.title} ({proj.rooms.length} rooms)
                </option>
              ))}
            </select>

            <input
              type="text"
              aria-label="Rename active home design"
              value={activeProject.title}
              maxLength={120}
              onChange={(e) =>
                mutateActiveProject((p) => ({ ...p, title: e.target.value }))
              }
              className="min-w-[180px] flex-1 max-w-sm rounded-lg bg-[#FFFFFF]/80 border border-[#D8CCC0] px-3 py-1.5 font-body text-body-sm text-[#2E231D] focus:outline-none focus:border-[#5E3A28]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFavoriteVersion()}
              title="Mark design as Favourite"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-sm border transition-colors ${
                activeProject.is_favorite
                  ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
                  : 'bg-[#FFFFFF]/85 text-[#5E3A28] border-[#C9B7A6] hover:border-[#7D3B32]'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  activeProject.is_favorite ? 'fill-current' : ''
                }`}
              />
              <span>{activeProject.is_favorite ? 'Favourite' : 'Star'}</span>
            </button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setNewVersionTitle(`${activeProject.title} — Next Revision`);
                setNewVersionOpen(true);
              }}
            >
              New Version / Layout
            </Button>

            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={savingDesign}
              icon={hasUnsavedChanges ? <Save className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              onClick={() => void persistDesignChanges()}
            >
              {hasUnsavedChanges ? 'Save Design' : 'Saved'}
            </Button>

            {projects.length > 1 && (
              <button
                type="button"
                aria-label="Delete saved design version"
                onClick={() => void handleDeleteVersion(activeProject.id)}
                className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Workspace View Mode & Room Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#C9B7A6]/60">
          {/* Room Pills + Add Room */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeProject.rooms.map((room) => {
              const isSelected = room.id === activeRoom.id && workspaceMode !== 'house';
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoomId(room.id);
                    setSelectedItemId(null);
                    if (workspaceMode === 'house') setWorkspaceMode('studio');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm border transition-colors ${
                    isSelected
                      ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28] shadow-sm'
                      : 'bg-[#FAF7F2] text-[#5C4A40] border-[#D8CCC0] hover:border-[#5E3A28]'
                  }`}
                >
                  <span>{room.name}</span>
                  <span className="opacity-70 text-[10px]">
                    ({room.items.length})
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setAddRoomOpen(true)}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 font-label text-label-sm border border-dashed border-[#7D3B32] text-[#7D3B32] hover:bg-[#7D3B32]/10"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Room</span>
            </button>
          </div>

          {/* Mode Toggle: 2D Studio / Visual Preview / Whole House */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'studio', label: '2D Floorplan Studio', icon: Paintbrush },
                { id: 'preview', label: 'Room Preview', icon: Eye },
                { id: 'house', label: 'Full House Map', icon: LayoutGrid },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setWorkspaceMode(mode.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-sm border transition-colors ${
                    workspaceMode === mode.id
                      ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32] shadow-sm'
                      : 'bg-[#FAF7F2] text-[#2E231D] border-[#C9B7A6] hover:border-[#7D3B32]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setFullScreenPreview(true)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-label text-label-sm border border-[#5E3A28] text-[#5E3A28] bg-[#FAF7F2] hover:bg-[#5E3A28] hover:text-[#FAF7F2] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Full Screen</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Studio Grid */}
      {workspaceMode === 'house' ? (
        /* WHOLE-HOUSE FLOORPLAN OVERVIEW */
        <section className="rounded-2xl bg-[#FAF7F2] border border-[#C9B7A6] p-5 sm:p-6 shadow-sm flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-label text-label-sm uppercase tracking-widest text-[#7D3B32]">
                Architectural Residence Overview · {activeProject.style_key}
              </span>
              <h2 className="font-headline text-headline-md text-[#2E231D]">
                {activeProject.title} ({activeProject.rooms.length} Rooms)
              </h2>
            </div>
            {renderVoteBar('style', activeProject.style_key, 'Style Vote:')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeProject.rooms.map((room) => (
              <article
                key={room.id}
                onClick={() => {
                  setSelectedRoomId(room.id);
                  setWorkspaceMode('studio');
                }}
                className="rounded-xl border border-[#C9B7A6] bg-[#FFFFFF] p-4 flex flex-col gap-3 cursor-pointer hover:border-[#5E3A28] hover:shadow-md transition-all"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-label text-[10px] uppercase tracking-wider text-[#7D3B32] block">
                      {room.type}
                    </span>
                    <h3 className="font-headline text-body-lg text-[#2E231D]">
                      {room.name}
                    </h3>
                  </div>
                  <span className="rounded-full bg-[#EFE7DA] px-2.5 py-0.5 font-label text-[11px] text-[#5E3A28]">
                    {room.items.length} pieces
                  </span>
                </div>

                {/* Scaled Live Blueprint Thumbnail */}
                <div
                  className="relative w-full aspect-[16/11] rounded-lg border-4 overflow-hidden shadow-inner"
                  style={{
                    borderColor: room.wallColor,
                    ...getRoomFloorStyle(room.floorMaterial, room.floorColor),
                  }}
                >
                  {room.items.map((it) => (
                    <div
                      key={it.id}
                      className="absolute pointer-events-none"
                      style={{
                        left: `${(it.x / ROOM_CANVAS_WIDTH) * 100}%`,
                        top: `${(it.y / ROOM_CANVAS_HEIGHT) * 100}%`,
                        width: `${(it.width / ROOM_CANVAS_WIDTH) * 100}%`,
                        height: `${(it.height / ROOM_CANVAS_HEIGHT) * 100}%`,
                        transform: `rotate(${it.rotation}deg)`,
                      }}
                    >
                      <FurnitureGlyph catalogId={it.catalogId} color={it.color} />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-on-surface-variant">
                  <span className="capitalize">
                    {room.wallpaper.replace('-', ' ')} • {room.floorMaterial.replace('-', ' ')}
                  </span>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0"
                  >
                    {renderVoteBar('room', room.id)}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT / MAIN CANVAS COLUMN */}
          <div className="xl:col-span-8 flex flex-col gap-4">
            {/* Room Header & Quick Controls */}
            <div className="rounded-2xl bg-[#FAF7F2] border border-[#C9B7A6] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="w-6 h-6 rounded-full border-2 border-[#5E3A28]"
                  style={{ backgroundColor: activeRoom.wallColor }}
                  title={`Wall colour: ${activeRoom.wallColor}`}
                />
                <div>
                  <h2 className="font-headline text-headline-md text-[#2E231D]">
                    {activeRoom.name}
                  </h2>
                  <p className="font-label text-[11px] text-on-surface-muted">
                    {activeRoom.type} • Style: {activeProject.style_key} •{' '}
                    {activeRoom.items.length} pieces placed
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {renderVoteBar('room', activeRoom.id, 'Room Vote:')}
                {workspaceMode === 'studio' && (
                  <button
                    type="button"
                    onClick={() => setGridSnap((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-label text-[11px] border ${
                      gridSnap
                        ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                        : 'bg-[#FFFFFF] text-[#5C4A40] border-[#D8CCC0]'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                    <span>Snap {gridSnap ? 'On' : 'Off'}</span>
                  </button>
                )}
                {activeProject.rooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRoom(activeRoom.id)}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-label text-[11px] border border-[#D8CCC0] text-error hover:bg-error/10"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove Room</span>
                  </button>
                )}
              </div>
            </div>

            {/* Interactive 2D Studio Canvas OR Visual Architectural Preview */}
            {workspaceMode === 'preview' ? (
              <RoomVisualPreview room={activeRoom} />
            ) : (
              <div className="rounded-2xl bg-[#EFE7DA] border border-[#C9B7A6] p-3 sm:p-5 shadow-inner flex flex-col gap-3">
                {/* Architectural Wall Elevation Strip (shows live Wall Color + Wallpaper) */}
                <div
                  className="h-10 rounded-t-xl border-2 border-[#5E3A28]/70 px-3 flex items-center justify-between"
                  style={getRoomWallStyle(activeRoom.wallpaper, activeRoom.wallColor)}
                >
                  <span className="rounded-full bg-[#FAF7F2]/85 px-2.5 py-0.5 font-label text-[10px] uppercase tracking-widest text-[#2E231D]">
                    North Wall: {activeRoom.wallpaper.replace('-', ' ')}
                  </span>
                  <span className="rounded-full bg-[#FAF7F2]/85 px-2.5 py-0.5 font-label text-[10px] uppercase tracking-widest text-[#5E3A28]">
                    Drag items to move • Drag corner to resize
                  </span>
                </div>

                {/* 2D Floorplan Drop & Drag Surface */}
                <div
                  ref={canvasRef}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDropCatalogOnCanvas}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      setSelectedItemId(null);
                    }
                  }}
                  className="relative w-full aspect-[16/11] rounded-b-xl border-[6px] shadow-xl overflow-hidden touch-none select-none"
                  style={{
                    borderColor: activeRoom.wallColor,
                    ...getRoomFloorStyle(
                      activeRoom.floorMaterial,
                      activeRoom.floorColor
                    ),
                  }}
                >
                  {gridSnap && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, rgba(46,35,29,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(46,35,29,0.06) 1px, transparent 1px)',
                        backgroundSize: `${(16 / ROOM_CANVAS_WIDTH) * 100}% ${(16 / ROOM_CANVAS_HEIGHT) * 100}%`,
                      }}
                    />
                  )}

                  {activeRoom.items.length === 0 && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center p-6">
                      <div className="rounded-2xl bg-[#FAF7F2]/90 border border-[#C9B7A6] px-5 py-4 max-w-sm shadow-md">
                        <Home className="w-6 h-6 text-[#5E3A28] mx-auto mb-2" />
                        <p className="font-headline text-body-lg text-[#2E231D]">
                          Your room canvas is ready
                        </p>
                        <p className="font-body text-body-sm text-on-surface-variant mt-1">
                          Select any piece from the Furniture Library on the right
                          (tap &ldquo;+ Place&rdquo; or drag it onto the floor) to start
                          designing together.
                        </p>
                      </div>
                    </div>
                  )}

                  {[...activeRoom.items]
                    .sort((a, b) => (a.zIndex ?? 5) - (b.zIndex ?? 5))
                    .map((item) => {
                      const isSel = item.id === selectedItemId;
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${item.label} (drag to move)`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setSelectedItemId(item.id);
                            dragStateRef.current = {
                              itemId: item.id,
                              mode: 'move',
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startX: item.x,
                              startY: item.y,
                              startW: item.width,
                              startH: item.height,
                            };
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Delete' || e.key === 'Backspace') {
                              removeSelectedItem();
                            }
                          }}
                          className={`absolute cursor-grab active:cursor-grabbing transition-shadow ${
                            isSel
                              ? 'ring-2 ring-[#7D3B32] shadow-[0_0_0_4px_rgba(250,247,242,0.7)]'
                              : 'hover:ring-2 hover:ring-[#5E3A28]/60'
                          }`}
                          style={{
                            left: `${(item.x / ROOM_CANVAS_WIDTH) * 100}%`,
                            top: `${(item.y / ROOM_CANVAS_HEIGHT) * 100}%`,
                            width: `${(item.width / ROOM_CANVAS_WIDTH) * 100}%`,
                            height: `${(item.height / ROOM_CANVAS_HEIGHT) * 100}%`,
                            transform: `rotate(${item.rotation}deg)`,
                            zIndex: isSel ? 40 : item.zIndex ?? 5,
                          }}
                        >
                          <FurnitureGlyph
                            catalogId={item.catalogId}
                            color={item.color}
                          />

                          {isSel && (
                            <>
                              <span className="pointer-events-none -top-6 left-0 absolute whitespace-nowrap rounded bg-[#2E231D] px-1.5 py-0.5 font-label text-[10px] text-[#FAF7F2] shadow">
                                {item.label}
                              </span>
                              {/* Corner Resize Handle */}
                              <div
                                title="Drag to resize"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  e.currentTarget.setPointerCapture(e.pointerId);
                                  dragStateRef.current = {
                                    itemId: item.id,
                                    mode: 'resize',
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    startX: item.x,
                                    startY: item.y,
                                    startW: item.width,
                                    startH: item.height,
                                  };
                                }}
                                className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-[#7D3B32] border-2 border-[#FAF7F2] cursor-nwse-resize shadow"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* SELECTED FURNITURE INSPECTOR BAR */}
            {selectedItem && (
              <section className="rounded-2xl bg-[#FAF7F2] border border-[#7D3B32]/45 p-4 shadow-sm flex flex-col gap-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-label text-[10px] uppercase tracking-widest text-[#7D3B32] block">
                      Selected Piece • {selectedItem.category}
                    </span>
                    <h3 className="font-headline text-body-lg text-[#2E231D]">
                      {selectedItem.label}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {renderVoteBar('item', selectedItem.id, 'Item Vote:')}
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<RotateCw className="w-3.5 h-3.5" />}
                      onClick={() =>
                        updateSelectedItem({
                          rotation: (selectedItem.rotation + 45) % 360,
                        })
                      }
                    >
                      Rotate 45°
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Layers className="w-3.5 h-3.5" />}
                      onClick={() =>
                        updateSelectedItem({
                          zIndex: (selectedItem.zIndex ?? 5) <= 2 ? 12 : 1,
                        })
                      }
                    >
                      {(selectedItem.zIndex ?? 5) <= 2 ? 'Bring Front' : 'Send Back'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Copy className="w-3.5 h-3.5" />}
                      onClick={duplicateSelectedItem}
                    >
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                      onClick={removeSelectedItem}
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                {/* Color Swatches + Sliders */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#D8CCC0]">
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Finish / Upholstery Colour
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        getFurnitureSpec(selectedItem.catalogId)?.colorSwatches ?? [
                          selectedItem.color,
                        ]
                      ).map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() => updateSelectedItem({ color: hex })}
                          className={`w-6 h-6 rounded-full border-2 ${
                            selectedItem.color.toLowerCase() === hex.toLowerCase()
                              ? 'border-[#2E231D] scale-110'
                              : 'border-[#FAF7F2]'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom piece color"
                        value={selectedItem.color}
                        onChange={(e) =>
                          updateSelectedItem({ color: e.target.value })
                        }
                        className="w-7 h-7 rounded cursor-pointer border border-[#C9B7A6]"
                      />
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Size (Width {selectedItem.width} × Depth {selectedItem.height})
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={getFurnitureSpec(selectedItem.catalogId)?.minWidth ?? 28}
                        max={getFurnitureSpec(selectedItem.catalogId)?.maxWidth ?? 320}
                        value={selectedItem.width}
                        onChange={(e) =>
                          updateSelectedItem({ width: Number(e.target.value) })
                        }
                        className="w-full accent-[#5E3A28]"
                      />
                      <input
                        type="range"
                        min={getFurnitureSpec(selectedItem.catalogId)?.minHeight ?? 20}
                        max={getFurnitureSpec(selectedItem.catalogId)?.maxHeight ?? 260}
                        value={selectedItem.height}
                        onChange={(e) =>
                          updateSelectedItem({ height: Number(e.target.value) })
                        }
                        className="w-full accent-[#7D3B32]"
                      />
                    </div>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Rotation Angle ({selectedItem.rotation}°)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={selectedItem.rotation}
                      onChange={(e) =>
                        updateSelectedItem({ rotation: Number(e.target.value) })
                      }
                      className="w-full accent-[#5E3A28]"
                    />
                  </label>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT INSPECTOR & CATALOGUE PANEL */}
          <aside className="xl:col-span-4 rounded-2xl bg-[#FAF7F2] border border-[#C9B7A6] p-4 shadow-sm flex flex-col gap-4">
            {/* Panel Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'catalog', label: 'Furniture & Decor', icon: Home },
                  { id: 'materials', label: 'Walls & Floors', icon: Paintbrush },
                  { id: 'styles', label: 'Home Styles', icon: Palette },
                  { id: 'collaborate', label: 'Discuss & Vote', icon: MessageSquare },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRightPanelTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 font-label text-[12px] border transition-colors ${
                      rightPanelTab === tab.id
                        ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                        : 'bg-[#FFFFFF] text-[#5C4A40] border-[#D8CCC0] hover:border-[#5E3A28]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {rightPanelTab === 'catalog' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {CATALOG_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatalogCategory(cat)}
                      className={`rounded-full px-2.5 py-1 font-label text-[11px] border ${
                        catalogCategory === cat
                          ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
                          : 'bg-[#FFFFFF] text-[#5C4A40] border-[#D8CCC0]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
                  {filteredCatalog.map((item) => {
                    const isRecommended = item.recommendedRooms.includes(
                      activeRoom.type
                    );
                    return (
                      <div
                        key={item.catalogId}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'text/dream-home-catalog',
                            item.catalogId
                          );
                        }}
                        className={`rounded-xl border p-2.5 bg-[#FFFFFF] flex flex-col justify-between gap-2 transition-colors ${
                          isRecommended
                            ? 'border-[#C9B7A6]'
                            : 'border-[#E5DDD2] opacity-90'
                        }`}
                      >
                        <div className="h-14 w-full flex items-center justify-center bg-[#F4EFE8] rounded-lg p-2 cursor-grab">
                          <FurnitureGlyph
                            catalogId={item.catalogId}
                            color={item.defaultColor}
                            className="max-h-full max-w-full"
                          />
                        </div>
                        <div>
                          <span className="font-headline text-xs text-[#2E231D] block leading-snug">
                            {item.label}
                          </span>
                          <span className="font-label text-[10px] text-on-surface-muted">
                            {item.category}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => addCatalogItemToRoom(item.catalogId)}
                          className="w-full rounded-lg bg-[#EFE7DA] hover:bg-[#5E3A28] hover:text-[#FAF7F2] text-[#5E3A28] py-1 font-label text-[11px] font-medium transition-colors"
                        >
                          + Place in Room
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {rightPanelTab === 'materials' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Room Name
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={activeRoom.name}
                      onChange={(e) =>
                        mutateActiveRoom((r) => ({ ...r, name: e.target.value }))
                      }
                      className="rounded-lg bg-[#FFFFFF] border border-[#D8CCC0] px-3 py-1.5 text-xs text-[#2E231D]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Room Type
                    </span>
                    <select
                      value={activeRoom.type}
                      onChange={(e) =>
                        mutateActiveRoom((r) => ({
                          ...r,
                          type: e.target.value as DreamHomeRoomType,
                        }))
                      }
                      className="rounded-lg bg-[#FFFFFF] border border-[#D8CCC0] px-3 py-1.5 text-xs text-[#2E231D]"
                    >
                      {ROOM_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {rt}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Wall Paint Colour */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Wall Colour
                    </span>
                    {renderVoteBar('material', `${activeRoom.id}-wall-${activeRoom.wallColor}`)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {WALL_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() =>
                          mutateActiveRoom((r) => ({ ...r, wallColor: sw.hex }))
                        }
                        className={`w-7 h-7 rounded-full border-2 ${
                          activeRoom.wallColor.toLowerCase() === sw.hex.toLowerCase()
                            ? 'border-[#2E231D] scale-110 shadow'
                            : 'border-[#FAF7F2]'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom wall colour"
                      value={activeRoom.wallColor}
                      onChange={(e) =>
                        mutateActiveRoom((r) => ({ ...r, wallColor: e.target.value }))
                      }
                      className="w-7 h-7 rounded cursor-pointer border border-[#C9B7A6]"
                    />
                  </div>
                </div>

                {/* Wallpaper Pattern */}
                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-[11px] text-[#5E3A28]">
                    Wallpaper &amp; Wall Texture
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {WALLPAPER_OPTIONS.map((wp) => (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() =>
                          mutateActiveRoom((r) => ({
                            ...r,
                            wallpaper: wp.id as DreamHomeWallpaper,
                          }))
                        }
                        className={`rounded-lg px-2.5 py-2 text-left font-label text-[11px] border ${
                          activeRoom.wallpaper === wp.id
                            ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                            : 'bg-[#FFFFFF] text-[#2E231D] border-[#D8CCC0]'
                        }`}
                      >
                        {wp.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Floor Material */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-[11px] text-[#5E3A28]">
                      Floor Material
                    </span>
                    {renderVoteBar(
                      'material',
                      `${activeRoom.id}-floor-${activeRoom.floorMaterial}`
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {FLOOR_MATERIAL_OPTIONS.map((fl) => (
                      <button
                        key={fl.id}
                        type="button"
                        onClick={() =>
                          mutateActiveRoom((r) => ({
                            ...r,
                            floorMaterial: fl.id as DreamHomeFloorMaterial,
                            floorColor: fl.defaultColor,
                          }))
                        }
                        className={`flex items-center justify-between rounded-lg px-3 py-2 font-label text-[11px] border ${
                          activeRoom.floorMaterial === fl.id
                            ? 'bg-[#7D3B32] text-[#FAF7F2] border-[#7D3B32]'
                            : 'bg-[#FFFFFF] text-[#2E231D] border-[#D8CCC0]'
                        }`}
                      >
                        <span>{fl.label}</span>
                        <span
                          className="w-4 h-4 rounded-full border border-white/60"
                          style={{ backgroundColor: fl.defaultColor }}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lighting Mood */}
                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-[11px] text-[#5E3A28]">
                    Ambient Lighting Mood (Preview)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'daylight', label: 'Daylight' },
                        { id: 'golden-hour', label: 'Golden Hour' },
                        { id: 'candlelit', label: 'Candlelit' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          mutateActiveRoom((r) => ({ ...r, lightingMood: m.id }))
                        }
                        className={`rounded-lg py-1.5 font-label text-[11px] border ${
                          activeRoom.lightingMood === m.id
                            ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                            : 'bg-[#FFFFFF] text-[#2E231D] border-[#D8CCC0]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {rightPanelTab === 'styles' && (
              <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
                <p className="font-body text-xs text-on-surface-variant">
                  Choose an interior aesthetic and apply its curated wall, floor,
                  and upholstery harmony to all rooms—or vote on your favourite.
                </p>
                {DREAM_HOME_STYLES.map((st) => {
                  const isCurrent = activeProject.style_key === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`rounded-xl border p-3.5 flex flex-col gap-2 ${
                        isCurrent
                          ? 'bg-[#EFE7DA] border-[#5E3A28]'
                          : 'bg-[#FFFFFF] border-[#D8CCC0]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-headline text-sm text-[#2E231D]">
                            {st.id}
                          </h3>
                          <p className="font-label text-[10px] text-[#7D3B32]">
                            {st.tagline}
                          </p>
                        </div>
                        {renderVoteBar('style', st.id)}
                      </div>
                      <p className="font-body text-xs text-on-surface-variant">
                        {st.description}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1">
                          {st.swatches.map((hex) => (
                            <span
                              key={hex}
                              className="w-4 h-4 rounded-full border border-[#2E231D]/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            mutateActiveProject((p) => ({
                              ...p,
                              style_key: st.id,
                              rooms: applyStylePresetToRooms(p.rooms, st.id),
                            }));
                            toast(`Applied ${st.id} across all rooms.`, 'success');
                          }}
                          className="rounded-full bg-[#5E3A28] hover:bg-[#7D3B32] text-[#FAF7F2] px-3 py-1 font-label text-[11px] transition-colors"
                        >
                          {isCurrent ? 'Re-Apply Style' : 'Apply to House'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {rightPanelTab === 'collaborate' && (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl bg-[#EFE7DA] border border-[#C9B7A6] p-3 text-xs text-[#2E231D]">
                  <span className="font-label text-[10px] uppercase tracking-widest text-[#7D3B32] block">
                    Live Couple Studio Sync
                  </span>
                  Designing with{' '}
                  <strong>
                    {myName} &amp; {partnerName}
                  </strong>
                  . Room notes and votes update in real time.
                </div>

                <div className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
                  {projectComments.length === 0 ? (
                    <p className="font-quote italic text-sm text-on-surface-muted py-4 text-center">
                      No notes on {activeRoom.name} yet—suggest a sofa, colour, or
                      layout change below.
                    </p>
                  ) : (
                    projectComments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg bg-[#FFFFFF] border border-[#D8CCC0] px-3 py-2 text-xs flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-[10px] text-[#5E3A28]">
                            {c.user_id === userId ? `You (${myName})` : partnerName}
                          </span>
                          <span className="text-[10px] text-on-surface-muted">
                            {new Date(c.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="font-body text-[#2E231D]">{c.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handlePostRoomComment} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={1500}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={`Note about ${activeRoom.name}...`}
                    className="flex-1 min-w-0 rounded-lg bg-[#FFFFFF] border border-[#D8CCC0] px-3 py-2 text-xs text-[#2E231D] focus:outline-none focus:border-[#5E3A28]"
                  />
                  <Button type="submit" size="sm">
                    Send
                  </Button>
                </form>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Save As New Version / Start From Template Modal */}
      <Modal
        open={newVersionOpen}
        onClose={() => setNewVersionOpen(false)}
        title="Save New Version or Start From Layout"
        subtitle="Keep multiple Dream Home versions to compare, star your favourites, and revisit anytime."
      >
        <form
          onSubmit={(e) => void handleCreateNewVersion(e, false)}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Design Version Title
            </span>
            <input
              type="text"
              required
              maxLength={160}
              value={newVersionTitle}
              onChange={(e) => setNewVersionTitle(e.target.value)}
              className="rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface"
            />
          </label>

          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-champagne">
              Choose Starting Blueprint
            </span>
            {HOUSE_TEMPLATES.map((tpl) => (
              <label
                key={tpl.key}
                className={`rounded-xl border p-3 cursor-pointer flex items-start gap-3 ${
                  newVersionTemplate === tpl.key
                    ? 'border-[#5E3A28] bg-[#EFE7DA]'
                    : 'border-outline-variant bg-surface-container'
                }`}
              >
                <input
                  type="radio"
                  name="templateKey"
                  value={tpl.key}
                  checked={newVersionTemplate === tpl.key}
                  onChange={() => setNewVersionTemplate(tpl.key)}
                  className="mt-1 accent-[#5E3A28]"
                />
                <div>
                  <span className="font-headline text-body-md text-heading block">
                    {tpl.name}
                  </span>
                  <span className="font-body text-xs text-on-surface-variant">
                    {tpl.subtitle}
                  </span>
                </div>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              icon={<Download className="w-4 h-4" />}
              loading={savingDesign}
              onClick={(e) => void handleCreateNewVersion(e, true)}
            >
              Clone Current Rooms as Version
            </Button>
            <Button type="submit" loading={savingDesign} icon={<Sparkles className="w-4 h-4" />}>
              Create Fresh From Template
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Room Modal */}
      <Modal
        open={addRoomOpen}
        onClose={() => setAddRoomOpen(false)}
        title="Add Room to Our Dream Home"
        subtitle="Expand your shared floorplan with a new custom room or garden terrace."
      >
        <form onSubmit={handleAddRoom} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Room Name
            </span>
            <input
              type="text"
              required
              maxLength={60}
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="e.g., Reading Veranda"
              className="rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-champagne">
              Room Category
            </span>
            <select
              value={newRoomType}
              onChange={(e) => setNewRoomType(e.target.value as DreamHomeRoomType)}
              className="rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-sm text-on-surface"
            >
              {ROOM_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {rt}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAddRoomOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" icon={<Plus className="w-4 h-4" />}>
              Add Room
            </Button>
          </div>
        </form>
      </Modal>

      {/* Full-Screen Architectural Room Preview Modal */}
      <Modal
        open={fullScreenPreview}
        onClose={() => setFullScreenPreview(false)}
        maxWidthClass="max-w-5xl"
        title={`${activeRoom.name} — Full Room Preview`}
        subtitle={`${activeProject.title} • Style: ${activeProject.style_key} • ${activeRoom.wallpaper.replace('-', ' ')} & ${activeRoom.floorMaterial.replace('-', ' ')}`}
      >
        <div className="flex flex-col gap-4">
          <RoomVisualPreview room={activeRoom} fullScreen />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {activeProject.rooms.map((rm) => (
                <button
                  key={rm.id}
                  type="button"
                  onClick={() => setSelectedRoomId(rm.id)}
                  className={`rounded-full px-3 py-1 font-label text-xs border ${
                    rm.id === activeRoom.id
                      ? 'bg-[#5E3A28] text-[#FAF7F2] border-[#5E3A28]'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant'
                  }`}
                >
                  {rm.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-[#7D3B32]" />
              {renderVoteBar('room', activeRoom.id, 'Partner Approval:')}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
