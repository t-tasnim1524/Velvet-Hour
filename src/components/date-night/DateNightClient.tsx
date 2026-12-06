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
      <div className="rounded-2xl bg-gradient-to-r from-[#F4EECA] via-[#F8E47A]/65 to-[#FEB25F]/45 border border-[#C0CA84] p-6 sm:p-7 shadow-[0_14px_38px_rgba(44,51,26,0.10)]">
        <span className="font-label text-label-md text-[#A8570E] uppercase tracking-widest">
          Sunlit Cinema &amp; Shared Living Room
        </span>
        <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-[#2C331A]">
          Virtual Date Night
        </h1>
        <p className="font-quote italic text-quote-md text-[#4A542F]">
          Synchronized cinema, playful rituals, and warm sunlit evenings planned for two.
        </p>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-champagne/25 pb-4">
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
                  ? 'bg-gradient-to-r from-[#C96E18] to-[#DF7224] text-[#FBF8E4] border-[#C96E18] shadow-sm'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-[#C96E18]/60 hover:text-heading'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-[#F8E47A]' : 'text-[#C96E18]'}`} />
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
