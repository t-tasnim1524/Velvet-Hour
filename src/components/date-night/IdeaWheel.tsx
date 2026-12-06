'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Heart, Plus, Shuffle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { DateIdea } from '@/types/database';

const WHEEL_COLORS = [
  '#4E2C1B',
  '#381E12',
  '#693A22',
  '#874D2C',
  '#5B321E',
  '#784326',
];

export function IdeaWheel({
  spaceId,
  userId,
  initialIdeas,
}: {
  spaceId: string;
  userId: string;
  initialIdeas: DateIdea[];
}) {
  const { toast } = useToast();
  const [ideas, setIdeas] = useState<DateIdea[]>(initialIdeas);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [pickedIdea, setPickedIdea] = useState<DateIdea | null>(null);
  const [newIdeaTitle, setNewIdeaTitle] = useState('');
  const [addingIdea, setAddingIdea] = useState(false);
  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`ideas-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'date_ideas',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        async () => {
          const { data } = await supabase
            .from('date_ideas')
            .select('*')
            .eq('couple_space_id', spaceId)
            .order('created_at', { ascending: true });
          if (data) setIdeas(data as DateIdea[]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId]);

  const wheelItems = ideas.slice(0, 8);

  function spinWheel() {
    if (wheelItems.length === 0 || spinning) return;
    setSpinning(true);
    const chosenIndex = Math.floor(Math.random() * wheelItems.length);
    const segmentAngle = 360 / wheelItems.length;
    const targetSegmentCenter = chosenIndex * segmentAngle + segmentAngle / 2;
    const extraSpins = 360 * 5;
    const nextRotation =
      rotation - (rotation % 360) + extraSpins + (360 - targetSegmentCenter);

    setRotation(nextRotation);
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    spinTimerRef.current = setTimeout(() => {
      setSpinning(false);
      setPickedIdea(wheelItems[chosenIndex]);
    }, 1900);
  }

  function pickRandomQuick() {
    if (ideas.length === 0) return;
    const chosen = ideas[Math.floor(Math.random() * ideas.length)];
    setPickedIdea(chosen);
  }

  async function toggleFavorite(idea: DateIdea) {
    const supabase = createClient();
    const prevIdeas = ideas;
    const prevPicked = pickedIdea;
    const nextVal = !idea.is_favorite;
    setIdeas((prev) =>
      prev.map((i) => (i.id === idea.id ? { ...i, is_favorite: nextVal } : i))
    );
    if (pickedIdea?.id === idea.id) {
      setPickedIdea({ ...idea, is_favorite: nextVal });
    }
    const { error } = await supabase
      .from('date_ideas')
      .update({ is_favorite: nextVal })
      .eq('id', idea.id);
    if (error) {
      setIdeas(prevIdeas);
      setPickedIdea(prevPicked);
      toast(error.message, 'error');
      return;
    }
    toast(nextVal ? 'Saved to favorite date ideas!' : 'Removed from favorites.', 'info');
  }

  async function addCustomIdea(e: React.FormEvent) {
    e.preventDefault();
    if (!newIdeaTitle.trim() || addingIdea) return;
    setAddingIdea(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('date_ideas')
        .insert({
          couple_space_id: spaceId,
          created_by: userId,
          title: newIdeaTitle.trim(),
          category: 'Custom',
          is_favorite: false,
          is_custom: true,
        })
        .select('*')
        .single();

      if (error || !data) {
        toast(error?.message || 'Could not add idea.', 'error');
        return;
      }
      setNewIdeaTitle('');
      setIdeas((prev) => [...prev, data as DateIdea]);
      toast('Added to the date wheel!', 'success');
    } finally {
      setAddingIdea(false);
    }
  }

  async function deleteIdea(id: string) {
    const prevIdeas = ideas;
    setIdeas((prev) => prev.filter((i) => i.id !== id));
    const supabase = createClient();
    const { error } = await supabase.from('date_ideas').delete().eq('id', id);
    if (error) {
      setIdeas(prevIdeas);
      toast(error.message, 'error');
    }
  }

  const favorites = ideas.filter((i) => i.is_favorite);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Wheel Column */}
      <div className="lg:col-span-6 rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col items-center gap-6">
        <div className="text-center">
          <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
            Spin For Inspiration
          </span>
          <h2 className="font-headline text-headline-md text-heading">
            Date Night Wheel
          </h2>
        </div>

        <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
          {/* Pointer */}
          <div
            aria-hidden="true"
            className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-r-[12px] border-t-[20px] border-l-transparent border-r-transparent border-t-champagne drop-shadow"
          />

          <svg
            viewBox="0 0 200 200"
            className="w-full h-full rounded-full border-4 border-champagne/75 shadow-2xl"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? 'transform 1.9s cubic-bezier(0.15, 0.85, 0.2, 1)'
                : 'none',
            }}
          >
            {wheelItems.map((item, index) => {
              const count = wheelItems.length;
              const angle = 360 / count;
              const startAngle = index * angle - 90;
              const endAngle = startAngle + angle;
              const startRad = (startAngle * Math.PI) / 180;
              const endRad = (endAngle * Math.PI) / 180;
              const x1 = 100 + 100 * Math.cos(startRad);
              const y1 = 100 + 100 * Math.sin(startRad);
              const x2 = 100 + 100 * Math.cos(endRad);
              const y2 = 100 + 100 * Math.sin(endRad);
              const largeArc = angle > 180 ? 1 : 0;
              const midAngle = startAngle + angle / 2;

              return (
                <g key={item.id}>
                  <path
                    d={`M100,100 L${x1},${y1} A100,100 0 ${largeArc},1 ${x2},${y2} Z`}
                    fill={WHEEL_COLORS[index % WHEEL_COLORS.length]}
                    stroke="#F6C87A"
                    strokeOpacity="0.45"
                    strokeWidth="0.8"
                  />
                  <text
                    x="100"
                    y="100"
                    fill="#FFF7ED"
                    fontSize="6.8"
                    fontFamily="Inter, sans-serif"
                    textAnchor="middle"
                    transform={`rotate(${midAngle + 90}, 100, 100) translate(0, -64)`}
                  >
                    {item.title.length > 18
                      ? `${item.title.slice(0, 16)}…`
                      : item.title}
                  </text>
                </g>
              );
            })}
            <circle
              cx="100"
              cy="100"
              r="14"
              fill="#241309"
              stroke="#F6C87A"
              strokeWidth="2"
            />
          </svg>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Button
            type="button"
            disabled={spinning || wheelItems.length === 0}
            icon={<Sparkles className="w-4 h-4" />}
            onClick={spinWheel}
          >
            {spinning ? 'Spinning...' : 'Spin Wheel'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            icon={<Shuffle className="w-4 h-4" />}
            onClick={pickRandomQuick}
          >
            Random Idea
          </Button>
        </div>

        {pickedIdea && (
          <div className="w-full rounded-xl bg-muted-teal border border-champagne/50 p-4 flex items-center justify-between gap-4 text-warm-ivory shadow-sm">
            <div>
              <span className="font-label text-label-sm text-champagne uppercase tracking-wider">
                Tonight&apos;s Pick
              </span>
              <p className="font-headline text-body-lg text-warm-ivory">
                {pickedIdea.title}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={
                <Heart
                  className={`w-4 h-4 ${
                    pickedIdea.is_favorite ? 'fill-current text-dusty-rose' : ''
                  }`}
                />
              }
              onClick={() => toggleFavorite(pickedIdea)}
            >
              {pickedIdea.is_favorite ? 'Saved' : 'Save'}
            </Button>
          </div>
        )}
      </div>

      {/* Saved & All Ideas Column */}
      <div className="lg:col-span-6 flex flex-col gap-6">
        <div className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col gap-4">
          <h3 className="font-headline text-headline-md text-heading">
            Add Custom Date Idea
          </h3>
          <form onSubmit={addCustomIdea} className="flex gap-2">
            <input
              type="text"
              value={newIdeaTitle}
              onChange={(e) => setNewIdeaTitle(e.target.value)}
              placeholder="e.g. Stargaze on the balcony with hot cocoa"
              className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
            />
            <Button type="submit" size="sm" icon={<Plus className="w-4 h-4" />} className="shrink-0">
              Add
            </Button>
          </form>
        </div>

        <div className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6 flex flex-col gap-3">
          <h3 className="font-headline text-headline-md text-heading">
            Saved Favorites ({favorites.length})
          </h3>
          {favorites.length === 0 ? (
            <p className="font-body text-body-sm text-on-surface-variant">
              Tap the heart on any idea to save your favorites here.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {favorites.map((idea) => (
                <li
                  key={idea.id}
                  className="rounded-lg bg-sage/12 border border-sage/35 px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <span className="font-body text-body-md text-heading">
                    {idea.title}
                  </span>
                  <button
                    type="button"
                    aria-label="Unfavorite"
                    onClick={() => toggleFavorite(idea)}
                    className="text-error"
                  >
                    <Heart className="w-4 h-4 fill-current" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-surface-container border border-champagne/25 shadow-sm p-6 flex flex-col gap-3">
          <h3 className="font-headline text-body-lg text-heading">
            All Wheel Ideas ({ideas.length})
          </h3>
          <ul className="flex flex-col gap-2 max-h-60 overflow-y-auto">
            {ideas.map((idea) => (
              <li
                key={idea.id}
                className="rounded-lg bg-surface-container-low border border-outline-variant/60 px-3.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="font-body text-body-sm text-on-surface-variant">
                  {idea.title}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Toggle favorite"
                    onClick={() => toggleFavorite(idea)}
                    className={
                      idea.is_favorite
                        ? 'text-error'
                        : 'text-on-surface-muted hover:text-gold-accent'
                    }
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        idea.is_favorite ? 'fill-current' : ''
                      }`}
                    />
                  </button>
                  {idea.is_custom && (
                    <button
                      type="button"
                      aria-label="Delete idea"
                      onClick={() => deleteIdea(idea.id)}
                      className="text-on-surface-muted hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
