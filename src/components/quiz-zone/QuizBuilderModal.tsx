'use client';

import React, { useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { quizBuilderSchema } from '@/lib/validation';
import type { QuizCategory } from '@/types/database';

export const QUIZ_CATEGORIES: QuizCategory[] = [
  'How Well Do You Know Me?',
  'Who Is More Likely To?',
  'This or That',
  'Our Favorite Things',
  'Custom Couple Quiz',
];

interface DraftQuestion {
  questionText: string;
  options: Array<{ optionText: string; isCorrect: boolean }>;
}

export function QuizBuilderModal({
  open,
  onClose,
  spaceId,
  userId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  spaceId: string;
  userId: string;
  onCreated: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<QuizCategory>('Custom Couple Quiz');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    {
      questionText: '',
      options: [
        { optionText: '', isCorrect: true },
        { optionText: '', isCorrect: false },
      ],
    },
  ]);
  const [saving, setSaving] = useState(false);

  function addQuestion() {
    setQuestions((prev) => [
      ...prev,
      {
        questionText: '',
        options: [
          { optionText: '', isCorrect: true },
          { optionText: '', isCorrect: false },
        ],
      },
    ]);
  }

  function addOption(qIdx: number) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIdx && q.options.length < 5
          ? {
              ...q,
              options: [...q.options, { optionText: '', isCorrect: false }],
            }
          : q
      )
    );
  }

  function markCorrect(qIdx: number, oIdx: number) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIdx
          ? {
              ...q,
              options: q.options.map((opt, oi) => ({
                ...opt,
                isCorrect: oi === oIdx,
              })),
            }
          : q
      )
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsed = quizBuilderSchema.safeParse({
      title,
      category,
      description,
      questions,
    });

    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message || 'Check your quiz fields.', 'error');
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { data: quiz, error } = await supabase
        .from('quizzes')
        .insert({
          couple_space_id: spaceId,
          created_by: userId,
          title: parsed.data.title,
          category: parsed.data.category,
          description: parsed.data.description,
          is_default: false,
        })
        .select('id')
        .single();

      if (error || !quiz) {
        toast(error?.message || 'Could not create quiz.', 'error');
        return;
      }

      for (let qi = 0; qi < parsed.data.questions.length; qi++) {
        const q = parsed.data.questions[qi];
        const { data: qRow, error: qErr } = await supabase
          .from('quiz_questions')
          .insert({
            quiz_id: quiz.id,
            couple_space_id: spaceId,
            question_text: q.questionText,
            sort_order: qi + 1,
          })
          .select('id')
          .single();

        if (qErr || !qRow) continue;

        await supabase.from('quiz_options').insert(
          q.options.map((opt, oi) => ({
            question_id: qRow.id,
            couple_space_id: spaceId,
            option_text: opt.optionText,
            is_correct: opt.isCorrect,
            sort_order: oi + 1,
          }))
        );
      }

      toast('Custom couple quiz created!', 'success');
      setTitle('');
      setDescription('');
      setQuestions([
        {
          questionText: '',
          options: [
            { optionText: '', isCorrect: true },
            { optionText: '', isCorrect: false },
          ],
        },
      ]);
      await onCreated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      subtitle="Quiz Builder"
      title="Create a Custom Couple Quiz"
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSave} className="flex flex-col gap-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Quiz Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Our Tokyo Memories Trivia"
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as QuizCategory)}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-2 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            >
              {QUIZ_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-label text-label-md text-heading">
            Short Description
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="A little note before you begin..."
            className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
          />
        </div>

        <div className="flex flex-col gap-4">
          {questions.map((q, qIdx) => (
            <div
              key={qIdx}
              className="rounded-xl bg-surface-container-low border border-champagne/25 p-4 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-gold-accent uppercase tracking-wider">
                  Question {qIdx + 1}
                </span>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((prev) =>
                        prev.filter((_, idx) => idx !== qIdx)
                      )
                    }
                    className="text-on-surface-muted hover:text-error"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <input
                type="text"
                value={q.questionText}
                onChange={(e) =>
                  setQuestions((prev) =>
                    prev.map((item, idx) =>
                      idx === qIdx
                        ? { ...item, questionText: e.target.value }
                        : item
                    )
                  )
                }
                placeholder="Ask a question..."
                className="w-full rounded-lg bg-input-surface border border-outline-variant px-3.5 py-2 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
              />

              <div className="flex flex-col gap-2">
                {q.options.map((opt, oIdx) => (
                  <div key={oIdx} className="flex items-center gap-2">
                    <button
                      type="button"
                      title="Mark as correct answer"
                      onClick={() => markCorrect(qIdx, oIdx)}
                      className={`p-1.5 rounded-full border transition-colors ${
                        opt.isCorrect
                          ? 'bg-sage/20 border-sage text-sage-accent'
                          : 'border-outline-variant text-on-surface-muted hover:text-gold-accent'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      value={opt.optionText}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx
                              ? {
                                  ...item,
                                  options: item.options.map((o, oi) =>
                                    oi === oIdx
                                      ? { ...o, optionText: e.target.value }
                                      : o
                                  ),
                                }
                              : item
                          )
                        )
                      }
                      placeholder={`Option ${oIdx + 1}`}
                      className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
                    />
                  </div>
                ))}
                {q.options.length < 5 && (
                  <button
                    type="button"
                    onClick={() => addOption(qIdx)}
                    className="self-start text-label-sm font-label text-gold-accent hover:underline"
                  >
                    + Add Option
                  </button>
                )}
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            onClick={addQuestion}
            className="self-start"
          >
            Add Question
          </Button>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-champagne/20">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save Quiz
          </Button>
        </div>
      </form>
    </Modal>
  );
}
