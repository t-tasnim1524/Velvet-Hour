import { describe, expect, it } from 'vitest';
import {
  applyStylePresetToRooms,
  buildTemplateRooms,
  clampPlacedItemToRoom,
  DREAM_HOME_STYLES,
  FURNITURE_CATALOG,
  makePlacedItem,
  ROOM_CANVAS_HEIGHT,
  ROOM_CANVAS_WIDTH,
} from '@/lib/future-home-designer';
import {
  dreamHomeCommentSchema,
  dreamHomeProjectCreateSchema,
  dreamHomeVoteSchema,
} from '@/lib/validation';

describe('Dream Home Designer helpers and validation', () => {
  it('provides all 6 required interior styles and non-empty furniture library', () => {
    expect(DREAM_HOME_STYLES.map((s) => s.id)).toEqual([
      'Classic European',
      'Modern Minimalist',
      'Scandinavian',
      'Luxury Contemporary',
      'Cozy Cottage',
      'Japandi',
    ]);
    expect(FURNITURE_CATALOG.length).toBeGreaterThanOrEqual(18);
  });

  it('builds both populated residence layouts and empty starter canvas', () => {
    const paris = buildTemplateRooms('paris-apartment');
    expect(paris.length).toBe(6);
    expect(paris.some((r) => r.type === 'Living Room')).toBe(true);
    expect(paris.some((r) => r.type === 'Garden')).toBe(true);
    expect(paris[0].items.length).toBeGreaterThan(0);

    const empty = buildTemplateRooms('empty');
    expect(empty).toHaveLength(1);
    expect(empty[0].items).toHaveLength(0);
  });

  it('clamps placed furniture items within canvas bounds and normalizes rotation', () => {
    const sofa = makePlacedItem('sectional-sofa', {
      x: -100,
      y: 9999,
      width: 500,
      rotation: -45,
    });
    const clamped = clampPlacedItemToRoom(sofa);
    expect(clamped.x).toBeGreaterThanOrEqual(4);
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(ROOM_CANVAS_WIDTH - 4);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(ROOM_CANVAS_HEIGHT - 4);
    expect(clamped.rotation).toBe(315);
  });

  it('applies an interior style across non-garden rooms without overwriting garden lawn', () => {
    const rooms = buildTemplateRooms('paris-apartment');
    const updated = applyStylePresetToRooms(rooms, 'Japandi');
    const living = updated.find((r) => r.type === 'Living Room');
    const garden = updated.find((r) => r.type === 'Garden');

    expect(living?.wallpaper).toBe('fluted-wood');
    expect(living?.floorMaterial).toBe('warm-oak');
    expect(garden?.floorMaterial).toBe('garden-lawn');
  });

  it('validates Dream Home project creation, room comments, and votes cleanly', () => {
    const rooms = buildTemplateRooms('paris-apartment');
    const validProject = dreamHomeProjectCreateSchema.safeParse({
      title: 'Autumn Villa Draft',
      templateKey: 'paris-apartment',
      styleKey: 'Scandinavian',
      rooms,
    });
    expect(validProject.success).toBe(true);

    const validVote = dreamHomeVoteSchema.safeParse({
      action: 'vote',
      targetType: 'style',
      targetId: 'Japandi',
      vote: 1,
    });
    expect(validVote.success).toBe(true);

    const invalidComment = dreamHomeCommentSchema.safeParse({
      action: 'comment',
      roomId: 'room-living',
      body: '   ',
    });
    expect(invalidComment.success).toBe(false);
  });
});
