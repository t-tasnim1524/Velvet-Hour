'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HelpCircle,
  Plus,
  Play,
  Sparkles,
  CheckCircle2,
  Trophy,
  ArrowLeft,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import {
  QuizBuilderModal,
  QUIZ_CATEGORIES,
} from '@/components/quiz-zone/QuizBuilderModal';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  CoupleMember,
  CoupleSpace,
  Quiz,
  QuizAnswer,
  QuizSession,
} from '@/types/database';

function getCompatibilityMessage(pct: number): {
  headline: string;
  note: string;
} {
  if (pct >= 90) {
    return {
      headline: `Soulmate Level: ${pct}%`,
      note: 'Practically reading each other’s minds over candlelight.',
    };
  }
  if (pct >= 70) {
    return {
      headline: `Velvet Harmony: ${pct}%`,
      note: 'Deeply in tune, with just enough mystery left to keep flirting.',
    };
  }
  if (pct >= 40) {
    return {
      headline: `Playful Opposites: ${pct}%`,
      note: 'Half twin flames, half delightful surprises—never a dull dinner.',
    };
  }
  return {
    headline: `Mysterious Sparks: ${pct}%`,
    note: 'A wonderful excuse for a long late-night conversation over tea!',
  };
}

interface QuizZoneClientProps {
  space: CoupleSpace;
  userId: string;
  members: CoupleMember[];
  initialQuizzes: Quiz[];
  initialSessions: QuizSession[];
}

export function QuizZoneClient({
  space,
  userId,
  members,
  initialQuizzes,
  initialSessions,
}: QuizZoneClientProps) {
  const { toast } = useToast();
  const [quizzes, setQuizzes] = useState<Quiz[]>(initialQuizzes);
  const [sessions, setSessions] = useState<QuizSession[]>(initialSessions);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [builderOpen, setBuilderOpen] = useState(false);

  const [activeSession, setActiveSession] = useState<QuizSession | null>(null);
  const [sessionAnswers, setSessionAnswers] = useState<QuizAnswer[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [startingQuizId, setStartingQuizId] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSession?.id ?? null;

  const partner1UserId =
    members.find((m) => m.role === 'partner_1')?.user_id ?? null;
  const partner2UserId =
    members.find((m) => m.role === 'partner_2')?.user_id ?? null;

  const refreshData = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const [{ data: qData }, { data: sData }] = await Promise.all([
      supabase
        .from('quizzes')
        .select('*, quiz_questions(*, quiz_options(*))')
        .eq('couple_space_id', space.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('quiz_sessions')
        .select('*')
        .eq('couple_space_id', space.id)
        .order('created_at', { ascending: false }),
    ]);

    if (qData) {
      const normalized = (
        qData as Array<
          Quiz & {
            quiz_questions?: Array<{
              id: string;
              quiz_id: string;
              couple_space_id: string;
              question_text: string;
              sort_order: number;
              created_at: string;
              updated_at: string;
              quiz_options?: Array<{
                id: string;
                question_id: string;
                couple_space_id: string;
                option_text: string;
                is_correct: boolean;
                sort_order: number;
                created_at: string;
                updated_at: string;
              }>;
            }>;
          }
        >
      ).map((qz) => ({
        ...qz,
        questions: [...(qz.quiz_questions ?? [])]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((q) => ({
            ...q,
            options: [...(q.quiz_options ?? [])].sort(
              (a, b) => a.sort_order - b.sort_order
            ),
          })),
      }));
      setQuizzes(normalized);
    }

    if (sData) {
      setSessions(sData as QuizSession[]);
      const currentId = activeSessionIdRef.current;
      if (currentId) {
        const updated = (sData as QuizSession[]).find(
          (s) => s.id === currentId
        );
        if (updated) setActiveSession(updated);
      }
    }
  }, [space.id]);

  const loadSessionAnswers = useCallback(async (sessionId: string) => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('quiz_answers')
      .select('*')
      .eq('session_id', sessionId);
    if (data) setSessionAnswers(data as QuizAnswer[]);
  }, []);

  useEffect(() => {
    if (activeSession?.id) {
      void loadSessionAnswers(activeSession.id);
    }
  }, [activeSession?.id, loadSessionAnswers]);

  // Realtime subscription for live two-player quiz sessions
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`quiz-zone-${space.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'quiz_sessions',
          filter: `couple_space_id=eq.${space.id}`,
        },
        () => {
          void refreshData();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'quiz_answers',
          filter: `couple_space_id=eq.${space.id}`,
        },
        () => {
          if (activeSessionIdRef.current) {
            void loadSessionAnswers(activeSessionIdRef.current);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [space.id, refreshData, loadSessionAnswers]);

  async function startQuizSession(quiz: Quiz) {
    if (startingQuizId) return;
    setStartingQuizId(quiz.id);
    try {
      const supabase = createClient();
      const totalQuestions = quiz.questions?.length ?? 0;
      const { data, error } = await supabase
        .from('quiz_sessions')
        .insert({
          quiz_id: quiz.id,
          couple_space_id: space.id,
          started_by: userId,
          status: 'in_progress',
          total_questions: totalQuestions,
        })
        .select('*')
        .single();

      if (error || !data) {
        toast(error?.message || 'Could not start quiz session.', 'error');
        return;
      }

      const otherMember = members.find((m) => m.user_id !== userId);
      if (otherMember) {
        void supabase.from('user_notifications').insert({
          user_id: otherMember.user_id,
          couple_space_id: space.id,
          type: 'quiz_invite',
          title: `Quiz Challenge: ${quiz.title}`,
          body: 'Your partner started a couple quiz session—join in to compare answers!',
          link: '/quiz-zone',
        });
      }

      const createdSession = data as QuizSession;
      setActiveSession(createdSession);
      setSessionAnswers([]);
      setSessions((prev) => [
        createdSession,
        ...prev.filter((s) => s.id !== createdSession.id),
      ]);
      toast('Quiz session started! Invite your partner to join.', 'success');
    } finally {
      setStartingQuizId(null);
    }
  }

  async function selectOption(questionId: string, optionId: string, isCorrect: boolean) {
    if (!activeSession || activeSession.status === 'completed') return;
    const prevAnswers = sessionAnswers;
    const existing = prevAnswers.find(
      (a) => a.question_id === questionId && a.user_id === userId
    );
    const nowIso = new Date().toISOString();
    const optimisticRow: QuizAnswer = {
      id: existing?.id ?? `temp-${questionId}-${userId}`,
      session_id: activeSession.id,
      question_id: questionId,
      couple_space_id: space.id,
      user_id: userId,
      selected_option_id: optionId,
      is_correct: isCorrect,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };

    setSessionAnswers((prev) => [
      ...prev.filter(
        (a) => !(a.question_id === questionId && a.user_id === userId)
      ),
      optimisticRow,
    ]);

    const supabase = createClient();
    const { data, error } = await supabase
      .from('quiz_answers')
      .upsert(
        {
          session_id: activeSession.id,
          question_id: questionId,
          couple_space_id: space.id,
          user_id: userId,
          selected_option_id: optionId,
          is_correct: isCorrect,
        },
        { onConflict: 'session_id,question_id,user_id' }
      )
      .select('*')
      .single();

    if (error) {
      setSessionAnswers(prevAnswers);
      toast(error.message, 'error');
      return;
    }

    if (data) {
      const saved = data as QuizAnswer;
      setSessionAnswers((prev) => [
        ...prev.filter(
          (a) => !(a.question_id === questionId && a.user_id === userId)
        ),
        saved,
      ]);
    }
  }

  async function handleFinalizeSession() {
    if (!activeSession) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/quizzes/sessions/${activeSession.id}/finalize`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not calculate results.', 'error');
        return;
      }
      setActiveSession(data.session as QuizSession);
      await refreshData();
      toast(
        data.session.status === 'completed'
          ? 'Both partners answered—compatibility calculated!'
          : 'Your answers are saved! Waiting for your partner to finish.',
        'success'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const filteredQuizzes = useMemo(() => {
    if (categoryFilter === 'all') return quizzes;
    return quizzes.filter((q) => q.category === categoryFilter);
  }, [quizzes, categoryFilter]);

  const activeQuiz = useMemo(
    () =>
      activeSession
        ? quizzes.find((q) => q.id === activeSession.quiz_id) ?? null
        : null,
    [activeSession, quizzes]
  );

  // Active Session View (Play or Results)
  if (activeSession && activeQuiz) {
    const questions = activeQuiz.questions ?? [];
    const myAnswers = sessionAnswers.filter((a) => a.user_id === userId);
    const partnerAnswers = sessionAnswers.filter((a) => a.user_id !== userId);
    const myDone = questions.length > 0 && myAnswers.length >= questions.length;
    const resultMsg = getCompatibilityMessage(
      activeSession.compatibility_percentage
    );

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveSession(null)}
            className="inline-flex items-center gap-2 font-label text-label-md text-gold-accent hover:text-heading"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Quiz Zone</span>
          </button>

          <div className="inline-flex items-center gap-2 rounded-full bg-sage/15 border border-sage/40 px-4 py-1.5 font-label text-label-sm text-sage-accent">
            <Users className="w-4 h-4" />
            <span>
              Your progress: {myAnswers.length}/{questions.length} • Partner:{' '}
              {partnerAnswers.length}/{questions.length}
            </span>
          </div>
        </div>

        {/* Result Banner when Completed */}
        {activeSession.status === 'completed' ? (
          <div className="rounded-2xl bg-gradient-to-br from-[#6D213B] via-[#7A2843] to-[#52182C] border border-[#DFB98A]/55 p-6 sm:p-8 text-center flex flex-col items-center gap-4 text-[#FAF1F4] shadow-xl">
            <Trophy className="w-10 h-10 text-[#DFB98A]" />
            <span className="font-label text-label-md text-[#DFB98A] uppercase tracking-widest">
              {activeQuiz.title} — Results
            </span>
            <h2 className="font-display text-display-md-mobile sm:text-display-md text-[#FAF1F4]">
              {resultMsg.headline}
            </h2>
            <p className="font-quote italic text-quote-md text-[#F4DFE6] max-w-lg">
              {resultMsg.note}
            </p>

            <div className="grid grid-cols-3 gap-3 sm:gap-4 w-full max-w-xl pt-4">
              <div className="rounded-xl bg-[#FAF1F4]/10 border border-[#DFB98A]/35 backdrop-blur-sm p-4">
                <span className="font-label text-label-sm text-[#F4DFE6]/90 block truncate">
                  {space.partner1_name}
                </span>
                <span className="font-display text-headline-md text-[#DFB98A] tabular-nums">
                  {activeSession.partner1_score}/{activeSession.total_questions}
                </span>
              </div>
              <div className="rounded-xl bg-[#FAF1F4]/15 border border-[#DFB98A]/50 backdrop-blur-sm p-4">
                <span className="font-label text-label-sm text-[#FAF1F4]/95 block">
                  Matched
                </span>
                <span className="font-display text-headline-md text-[#FAF1F4] tabular-nums">
                  {activeSession.matching_answers}/{activeSession.total_questions}
                </span>
              </div>
              <div className="rounded-xl bg-[#FAF1F4]/10 border border-[#DFB98A]/35 backdrop-blur-sm p-4">
                <span className="font-label text-label-sm text-[#F4DFE6]/90 block truncate">
                  {space.partner2_name}
                </span>
                <span className="font-display text-headline-md text-[#DFB98A] tabular-nums">
                  {activeSession.partner2_score}/{activeSession.total_questions}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-6">
            <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
              {activeQuiz.category}
            </span>
            <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-heading">
              {activeQuiz.title}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant mt-1">
              Answer every question below, then submit to compare answers with{' '}
              {space.partner1_name} &amp; {space.partner2_name}.
            </p>
          </div>
        )}

        {/* Questions List */}
        <div className="flex flex-col gap-5">
          {questions.map((q, qIdx) => {
            const myAnswer = myAnswers.find((a) => a.question_id === q.id);
            const partner1Answer = partner1UserId
              ? sessionAnswers.find(
                  (a) => a.question_id === q.id && a.user_id === partner1UserId
                )
              : null;
            const partner2Answer = partner2UserId
              ? sessionAnswers.find(
                  (a) => a.question_id === q.id && a.user_id === partner2UserId
                )
              : null;

            return (
              <div
                key={q.id}
                className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-5 flex flex-col gap-4"
              >
                <h3 className="font-headline text-headline-md text-heading">
                  {qIdx + 1}. {q.question_text}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(q.options ?? []).map((opt) => {
                    const selected = myAnswer?.selected_option_id === opt.id;
                    const p1Picked =
                      activeSession.status === 'completed' &&
                      partner1Answer?.selected_option_id === opt.id;
                    const p2Picked =
                      activeSession.status === 'completed' &&
                      partner2Answer?.selected_option_id === opt.id;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={activeSession.status === 'completed'}
                        onClick={() =>
                          selectOption(q.id, opt.id, opt.is_correct)
                        }
                        className={`text-left rounded-lg p-3.5 border transition-all flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-sage/20 border-champagne/65 text-heading shadow-sm'
                            : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-champagne/55'
                        }`}
                      >
                        <span className="font-body text-body-md">
                          {opt.option_text}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p1Picked && (
                            <span className="rounded-full bg-champagne text-deep-burgundy px-2 py-0.5 font-label text-[10px] font-semibold">
                              {space.partner1_name}
                            </span>
                          )}
                          {p2Picked && (
                            <span className="rounded-full bg-dusty-rose text-deep-burgundy px-2 py-0.5 font-label text-[10px] font-semibold">
                              {space.partner2_name}
                            </span>
                          )}
                          {selected && activeSession.status !== 'completed' && (
                            <CheckCircle2 className="w-4 h-4 text-sage-accent" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {activeSession.status !== 'completed' && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#7A2843] to-[#8C4A60] border border-[#DFB98A]/35 p-5 text-[#FAF1F4] shadow-md">
            <p className="font-body text-body-sm text-[#FAF1F4]/95">
              {myDone
                ? 'All your answers are recorded. Submit now or wait for your partner!'
                : `Select an option for all ${questions.length} questions before finalizing.`}
            </p>
            <Button
              type="button"
              loading={submitting}
              disabled={!myDone}
              icon={<Sparkles className="w-4 h-4" />}
              onClick={handleFinalizeSession}
            >
              Submit &amp; Compare Scores
            </Button>
          </div>
        )}
      </div>
    );
  }

  const inProgressSessions = sessions.filter((s) => s.status === 'in_progress');
  const completedSessions = sessions.filter((s) => s.status === 'completed');

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
            Playful Discovery
          </span>
          <h1 className="font-display text-headline-lg-mobile md:text-headline-lg text-heading">
            Quiz Zone
          </h1>
          <p className="font-quote italic text-quote-md text-on-surface-variant">
            Play live two-player rounds and compare how well you know each
            other.
          </p>
        </div>

        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => setBuilderOpen(true)}
        >
          Create Custom Quiz
        </Button>
      </div>

      {/* Active Shared Sessions */}
      {inProgressSessions.length > 0 && (
        <section className="rounded-xl bg-dusty-rose/12 border border-dusty-rose/40 p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-gold-accent" />
            <h2 className="font-headline text-body-lg text-heading">
              Live Sessions Waiting for Answers
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {inProgressSessions.map((s) => {
              const qz = quizzes.find((q) => q.id === s.quiz_id);
              return (
                <div
                  key={s.id}
                  className="rounded-lg bg-surface-container border border-champagne/30 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-headline text-body-md text-heading block">
                      {qz?.title || 'Couple Quiz'}
                    </span>
                    <span className="font-body text-label-sm text-sage-accent">
                      Started {new Date(s.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setActiveSession(s)}
                  >
                    Join Session
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[#7A2843] text-[#FAF1F4] border-[#7A2843] shadow-sm'
              : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne/55'
          }`}
        >
          All Categories
        </button>
        {QUIZ_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-4 py-1.5 font-label text-label-md border transition-colors ${
              categoryFilter === cat
                ? 'bg-[#8C4A60] text-[#FAF1F4] border-[#8C4A60] shadow-sm'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:border-champagne/55'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Quiz Cards */}
      {filteredQuizzes.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="w-6 h-6" />}
          title="No quizzes in this category yet"
          description="Create a custom quiz tailored to your memories and inside jokes."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setBuilderOpen(true)}
            >
              Create Custom Quiz
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredQuizzes.map((quiz) => (
            <article
              key={quiz.id}
              className="rounded-2xl bg-surface-container border border-outline-variant p-6 flex flex-col justify-between gap-5 shadow-[0_10px_26px_rgba(61,24,38,0.10)] hover:-translate-y-1 hover:border-[#8C4A60] transition-all duration-200"
            >
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-gold-accent uppercase tracking-wider">
                  {quiz.category}
                </span>
                <h2 className="font-headline text-headline-md text-heading">
                  {quiz.title}
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {quiz.description || 'Answer together and compare results.'}
                </p>
              </div>

              <div className="pt-3 border-t border-champagne/20 flex items-center justify-between">
                <span className="font-label text-label-sm text-rose-accent tabular-nums">
                  {quiz.questions?.length ?? 0} questions
                </span>
                <Button
                  type="button"
                  size="sm"
                  loading={startingQuizId === quiz.id}
                  disabled={startingQuizId !== null}
                  icon={<Play className="w-3.5 h-3.5" />}
                  onClick={() => startQuizSession(quiz)}
                >
                  Start Together
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Quiz History */}
      {completedSessions.length > 0 && (
        <section className="rounded-xl bg-surface-container border border-champagne/25 shadow-sm p-6 flex flex-col gap-4">
          <h2 className="font-headline text-headline-md text-heading">
            Quiz History
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {completedSessions.map((s) => {
              const qz = quizzes.find((q) => q.id === s.quiz_id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSession(s)}
                  className="text-left rounded-lg bg-surface-container-low border border-outline-variant hover:border-sage/65 p-4 flex items-center justify-between gap-4 transition-colors"
                >
                  <div>
                    <span className="font-headline text-body-lg text-heading block">
                      {qz?.title || 'Couple Quiz'}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      Matched {s.matching_answers}/{s.total_questions} answers
                    </span>
                  </div>
                  <span className="font-display text-headline-md text-gold-accent tabular-nums">
                    {s.compatibility_percentage}%
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <QuizBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        spaceId={space.id}
        userId={userId}
        onCreated={refreshData}
      />
    </div>
  );
}
