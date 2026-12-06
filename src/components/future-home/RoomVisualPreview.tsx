'use client';

import React from 'react';
import type { DreamHomeRoom } from '@/types/database';
import { ROOM_CANVAS_HEIGHT, ROOM_CANVAS_WIDTH } from '@/lib/future-home-designer';
import {
  FurnitureGlyph,
  getRoomFloorStyle,
  getRoomWallStyle,
} from '@/components/future-home/FurnitureGlyph';

interface RoomVisualPreviewProps {
  room: DreamHomeRoom;
  fullScreen?: boolean;
}

export function RoomVisualPreview({
  room,
  fullScreen = false,
}: RoomVisualPreviewProps) {
  const sortedItems = [...room.items].sort(
    (a, b) => (a.zIndex ?? 5) - (b.zIndex ?? 5)
  );

  const moodTint =
    room.lightingMood === 'candlelit'
      ? 'bg-gradient-to-b from-[#3A1614]/35 via-[#D49B63]/10 to-[#240B0C]/30'
      : room.lightingMood === 'golden-hour'
        ? 'bg-gradient-to-br from-[#E6B87A]/25 via-transparent to-[#9E5D43]/12'
        : 'bg-gradient-to-b from-[#FFFFFF]/20 via-transparent to-transparent';

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[#C9B7A6] shadow-xl ${
        fullScreen ? 'h-[70vh] min-h-[420px]' : 'h-[360px] sm:h-[440px]'
      }`}
    >
      {/* Back Architectural Elevation Wall */}
      <div
        className="relative h-[44%] w-full border-b-4 border-[#5E3A28]/70 overflow-hidden"
        style={getRoomWallStyle(room.wallpaper, room.wallColor)}
      >
        {/* Architectural Window / Light Fixture Accent */}
        <div className="absolute inset-x-0 top-4 flex justify-center gap-12 px-8 pointer-events-none">
          <div className="w-24 sm:w-32 h-24 sm:h-28 rounded-t-full border-4 border-[#5E3A28]/45 bg-gradient-to-b from-[#FAF5EA] to-[#E6D7C2] shadow-inner flex items-end justify-center overflow-hidden opacity-85">
            <div className="w-full h-1/2 border-t-2 border-[#5E3A28]/30 bg-white/30" />
          </div>
          {room.items.some((i) => i.catalogId === 'wall-painting') && (
            <div className="hidden sm:flex w-28 h-20 mt-4 rounded-sm border-4 border-[#5E3A28] bg-gradient-to-br from-[#C4977E] via-[#9A555C] to-[#5E3A28] shadow-md items-center justify-center">
              <div className="w-20 h-12 border border-[#FAF7F2]/60" />
            </div>
          )}
        </div>

        <div className="absolute bottom-2 left-4 rounded-full bg-[#FAF7F2]/85 border border-[#C9B7A6] px-3 py-0.5 font-label text-[10px] uppercase tracking-widest text-[#5E3A28] backdrop-blur-sm">
          {room.name} · {room.type}
        </div>
      </div>

      {/* Floor Plane & Furniture Spatial Arrangement */}
      <div
        className="relative h-[56%] w-full overflow-hidden"
        style={getRoomFloorStyle(room.floorMaterial, room.floorColor)}
      >
        {/* Baseboard Depth Shadow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-7 bg-gradient-to-b from-[#2E231D]/25 to-transparent"
        />

        {sortedItems.map((item) => {
          const leftPct = (item.x / ROOM_CANVAS_WIDTH) * 100;
          const topPct = (item.y / ROOM_CANVAS_HEIGHT) * 100;
          const widthPct = (item.width / ROOM_CANVAS_WIDTH) * 100;
          const heightPct = (item.height / ROOM_CANVAS_HEIGHT) * 100;
          return (
            <div
              key={item.id}
              title={item.label}
              className="absolute drop-shadow-[0_6px_10px_rgba(38,24,18,0.28)]"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
                transform: `rotate(${item.rotation}deg)`,
                zIndex: item.zIndex ?? 5,
              }}
            >
              <FurnitureGlyph catalogId={item.catalogId} color={item.color} />
            </div>
          );
        })}
      </div>

      {/* Lighting Mood Atmospheric Wash */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${moodTint}`}
      />
    </div>
  );
}
