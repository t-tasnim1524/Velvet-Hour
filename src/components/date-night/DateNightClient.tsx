'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Film, Sparkles, Gamepad2, Calendar } from 'lucide-react';
import { MovieRoom } from '@/components/date-night/MovieRoom';
import { IdeaWheel } from '@/components/date-night/IdeaWheel';
import { MiniGames } from '@/components/date-night/MiniGames';
import { DatePlanner } from '@/components/date-night/DatePlanner';
import type { DateIdea, DatePlan, DateRoom } from '@/types/database';

interface DateNightClientProps {
  spaceId: string;
  userId: string;
  userName: string;
  partnerName: string;
  initialRooms: DateRoom[];
  initialIdeas: DateIdea[];
  initialPlans: DatePlan[];
}

export function DateNightClient({
  spaceId,
  userId,
  userName,
  partnerName,
  initialRooms,
  initialIdeas,
  initialPlans,
}: DateNightClientProps) {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'movie' | 'wheel' | 'games' | 'planner'>(
    initialTab === 'planner' ||
      initialTab === 'wheel' ||
      initialTab === 'games'
      ? initialTab
      : 'movie'
  );
  const [selectedRoom, setSelectedRoom] = useState<DateRoom | null>(
    initialRooms[0] ?? null
  );

  const tabs = [
    { id: 'movie' as const, label: 'Movie Night', icon: Film },
    { id: 'wheel' as const, label: 'Date Idea Wheel', icon: Sparkles },
    { id: 'games' as const, label: 'Mini-Games & Doodle', icon: Gamepad2 },
    { id: 'planner' as const, label: 'Date Planner', icon: Calendar },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Fairy-Light Blanket Fort Cinema Header */}
      <div className="relative rounded-2xl bg-gradient-to-br from-[#3E2719]/94 via-[#29190F]/95 to-[#150C07]/96 border border-[#F6C87A]/45 ring-1 ring-inset ring-[#F6C87A]/15 p-6 sm:p-8 shadow-[0_22px_56px_rgba(12,7,4,0.74)] overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 right-12 w-72 h-72 rounded-full bg-[#F6C87A]/16 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#E88B4D]/14 blur-3xl"
        />
        {/* Decorative warm fairy-light sparks */}
        <div aria-hidden="true" className="pointer-events-none hidden sm:flex items-center gap-5 absolute top-5 right-8 opacity-85">
          {[1, 2, 3, 4, 5].map((dot) => (
            <span
              key={dot}
              className="w-2 h-2 rounded-full bg-[#FFE2A8] shadow-[0_0_12px_3px_rgba(246,200,122,0.7)]"
            />
          ))}
        </div>

        <span className="relative font-label text-label-sm text-[#FFE2A8] uppercase tracking-[0.22em] block mb-1.5">
          Blanket Fort Cinema · Candlelight for Two
        </span>
        <h1 className="relative font-display text-headline-lg-mobile md:text-headline-lg text-[#FFF7ED]">
          Virtual Date Night
        </h1>
        <p className="relative font-quote italic text-quote-md text-[#EAD5BE] mt-1">
          Cozy fairy lights, synchronized cinema, and candlelit late-night rituals
          under one shared canopy.
        </p>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-[#F6C87A]/20 pb-4">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2 font-label text-label-md border transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#F6C87A] to-[#E59B4E] text-[#241309] border-[#FFE2A8]/70 shadow-[0_8px_22px_rgba(246,200,122,0.22)]'
                  : 'bg-[#25170E]/90 text-[#EAD5BE] border-[#6B4930] hover:border-[#F6C87A]/60 hover:text-[#FFF7ED]'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-[#241309]' : 'text-[#F6C87A]'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'movie' && (
        <MovieRoom
          spaceId={spaceId}
          userId={userId}
          userName={userName}
          partnerName={partnerName}
          initialRooms={initialRooms}
          onRoomSelected={setSelectedRoom}
        />
      )}

      {tab === 'wheel' && (
        <IdeaWheel
          spaceId={spaceId}
          userId={userId}
          initialIdeas={initialIdeas}
        />
      )}

      {tab === 'games' && (
        <MiniGames
          spaceId={spaceId}
          userId={userId}
          roomId={selectedRoom?.id}
          initialGameState={selectedRoom?.game_state}
        />
      )}

      {tab === 'planner' && (
        <DatePlanner
          spaceId={spaceId}
          userId={userId}
          initialPlans={initialPlans}
        />
      )}
    </div>
  );
}
