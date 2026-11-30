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
      <div>
        <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
          Shared Living Room
        </span>
        <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
          Virtual Date Night
        </h1>
        <p className="font-quote italic text-quote-md text-on-surface-variant">
          Synchronized cinema, playful rituals, and planned evenings for two.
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
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2 font-label text-label-md border transition-colors ${
                active
                  ? 'bg-muted-teal text-warm-ivory border-champagne/55 shadow'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-sage/60 hover:text-heading'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-champagne' : 'text-gold-accent'}`} />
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
