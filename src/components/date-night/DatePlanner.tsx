'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Calendar,
  Plus,
  CheckSquare,
  Square,
  Trash2,
  Pencil,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { datePlanSchema } from '@/lib/validation';
import type { DateChecklistItem, DatePlan } from '@/types/database';
import type { z } from 'zod';

type PlanValues = z.infer<typeof datePlanSchema>;

export function DatePlanner({
  spaceId,
  userId,
  initialPlans,
}: {
  spaceId: string;
  userId: string;
  initialPlans: DatePlan[];
}) {
  const { toast } = useToast();
  const [plans, setPlans] = useState<DatePlan[]>(initialPlans);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<DatePlan | null>(null);
  const [checklistInputs, setChecklistInputs] = useState<
    Record<string, string>
  >({});
  const [addingChecklistId, setAddingChecklistId] = useState<string | null>(
    null
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PlanValues>({
    resolver: zodResolver(datePlanSchema),
    defaultValues: {
      title: '',
      description: '',
      scheduledAt: '',
    },
  });

  const fetchPlans = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('date_plans')
      .select('*, date_checklist_items(*)')
      .eq('couple_space_id', spaceId)
      .order('scheduled_at', { ascending: true });

    if (data) {
      const normalized = (
        data as Array<DatePlan & { date_checklist_items?: DateChecklistItem[] }>
      ).map((p) => ({
        ...p,
        checklist_items: [...(p.date_checklist_items ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order
        ),
      }));
      setPlans(normalized);
    }
  }, [spaceId]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`date-planner-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'date_plans',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          fetchPlans();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'date_checklist_items',
          filter: `couple_space_id=eq.${spaceId}`,
        },
        () => {
          fetchPlans();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, fetchPlans]);

  useEffect(() => {
    if (editingPlan) {
      reset({
        title: editingPlan.title,
        description: editingPlan.description,
        scheduledAt: editingPlan.scheduled_at.slice(0, 16),
      });
    } else {
      reset({
        title: '',
        description: '',
        scheduledAt: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
      });
    }
  }, [editingPlan, modalOpen, reset]);

  async function onSubmit(values: PlanValues) {
    const supabase = createClient();
    const isoDate = new Date(values.scheduledAt).toISOString();

    if (editingPlan) {
      const { error } = await supabase
        .from('date_plans')
        .update({
          title: values.title,
          description: values.description,
          scheduled_at: isoDate,
        })
        .eq('id', editingPlan.id);

      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Date plan updated.', 'success');
    } else {
      const { error } = await supabase.from('date_plans').insert({
        couple_space_id: spaceId,
        created_by: userId,
        title: values.title,
        description: values.description,
        scheduled_at: isoDate,
        status: 'planned',
      });

      if (error) {
        toast(error.message, 'error');
        return;
      }
      toast('Date plan added!', 'success');
    }

    setModalOpen(false);
    await fetchPlans();
  }

  async function addChecklistItem(plan: DatePlan) {
    const label = (checklistInputs[plan.id] || '').trim();
    if (!label || addingChecklistId === plan.id) return;

    const prevPlans = plans;
    const tempId = `temp-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const optimisticItem: DateChecklistItem = {
      id: tempId,
      date_plan_id: plan.id,
      couple_space_id: spaceId,
      label,
      is_completed: false,
      sort_order: plan.checklist_items?.length ?? 0,
      created_at: nowIso,
      updated_at: nowIso,
    };

    setAddingChecklistId(plan.id);
    setChecklistInputs((prev) => ({ ...prev, [plan.id]: '' }));
    setPlans((prev) =>
      prev.map((p) =>
        p.id === plan.id
          ? { ...p, checklist_items: [...(p.checklist_items ?? []), optimisticItem] }
          : p
      )
    );

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('date_checklist_items')
        .insert({
          date_plan_id: plan.id,
          couple_space_id: spaceId,
          label,
          is_completed: false,
          sort_order: plan.checklist_items?.length ?? 0,
        })
        .select('*')
        .single();

      if (error) {
        setPlans(prevPlans);
        setChecklistInputs((prev) => ({ ...prev, [plan.id]: label }));
        toast(error.message, 'error');
        return;
      }

      if (data) {
        const saved = data as DateChecklistItem;
        setPlans((prev) =>
          prev.map((p) =>
            p.id === plan.id
              ? {
                  ...p,
                  checklist_items: (p.checklist_items ?? []).map((item) =>
                    item.id === tempId ? saved : item
                  ),
                }
              : p
          )
        );
      }
    } finally {
      setAddingChecklistId(null);
    }
  }

  async function toggleChecklistItem(item: DateChecklistItem) {
    const prevPlans = plans;
    const nextCompleted = !item.is_completed;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === item.date_plan_id
          ? {
              ...p,
              checklist_items: (p.checklist_items ?? []).map((ci) =>
                ci.id === item.id ? { ...ci, is_completed: nextCompleted } : ci
              ),
            }
          : p
      )
    );
    const supabase = createClient();
    const { error } = await supabase
      .from('date_checklist_items')
      .update({ is_completed: nextCompleted })
      .eq('id', item.id);
    if (error) {
      setPlans(prevPlans);
      toast(error.message, 'error');
    }
  }

  async function togglePlanStatus(plan: DatePlan) {
    const prevPlans = plans;
    const nextStatus = plan.status === 'completed' ? 'planned' : 'completed';
    setPlans((prev) =>
      prev.map((p) => (p.id === plan.id ? { ...p, status: nextStatus } : p))
    );
    const supabase = createClient();
    const { error } = await supabase
      .from('date_plans')
      .update({ status: nextStatus })
      .eq('id', plan.id);
    if (error) {
      setPlans(prevPlans);
      toast(error.message, 'error');
    }
  }

  async function deletePlan(plan: DatePlan) {
    if (!confirm(`Delete "${plan.title}"?`)) return;
    const prevPlans = plans;
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    const supabase = createClient();
    const { error } = await supabase.from('date_plans').delete().eq('id', plan.id);
    if (error) {
      setPlans(prevPlans);
      toast(error.message, 'error');
      return;
    }
    toast('Date plan removed.', 'info');
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <span className="font-label text-label-sm text-gold-accent uppercase tracking-widest">
            Shared Checklist
          </span>
          <h2 className="font-headline text-headline-md text-heading">
            Upcoming Date Plans
          </h2>
        </div>
        <Button
          type="button"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => {
            setEditingPlan(null);
            setModalOpen(true);
          }}
        >
          Plan a Date
        </Button>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-6 h-6" />}
          title="No upcoming dates scheduled"
          description="Plan a virtual dinner, movie marathon, or weekend trip with a shared checklist."
          action={
            <Button
              type="button"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingPlan(null);
                setModalOpen(true);
              }}
            >
              Create First Date Plan
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {plans.map((plan) => (
            <article
              key={plan.id}
              className="rounded-xl bg-surface-container border border-champagne/30 shadow-sm p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => togglePlanStatus(plan)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-label text-label-sm border mb-1.5 ${
                        plan.status === 'completed'
                          ? 'bg-sage/15 border-sage/45 text-sage-accent'
                          : 'bg-dusty-rose/15 border-dusty-rose/40 text-rose-accent'
                      }`}
                    >
                      {plan.status === 'completed' ? 'Completed' : 'Planned'}
                    </button>
                    <h3 className="font-headline text-headline-md text-heading">
                      {plan.title}
                    </h3>
                    <span className="font-body text-body-sm text-gold-accent">
                      {new Date(plan.scheduled_at).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Edit date plan"
                      onClick={() => {
                        setEditingPlan(plan);
                        setModalOpen(true);
                      }}
                      className="p-2 rounded-full text-gold-accent hover:bg-muted-teal/10"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete date plan"
                      onClick={() => deletePlan(plan)}
                      className="p-2 rounded-full text-on-surface-muted hover:text-error hover:bg-error/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {plan.description && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {plan.description}
                  </p>
                )}

                {/* Shared Checklist */}
                <div className="pt-2 border-t border-champagne/20 flex flex-col gap-2">
                  <span className="font-label text-label-sm text-gold-accent uppercase tracking-wider">
                    Shared Checklist
                  </span>
                  {(plan.checklist_items ?? []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleChecklistItem(item)}
                      className="flex items-center gap-2.5 text-left py-1 text-body-sm text-on-surface-variant hover:text-heading"
                    >
                      {item.is_completed ? (
                        <CheckSquare className="w-4 h-4 text-sage-accent shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-gold-accent shrink-0" />
                      )}
                      <span
                        className={
                          item.is_completed
                            ? 'line-through text-on-surface-muted'
                            : ''
                        }
                      >
                        {item.label}
                      </span>
                    </button>
                  ))}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={checklistInputs[plan.id] || ''}
                      onChange={(e) =>
                        setChecklistInputs((prev) => ({
                          ...prev,
                          [plan.id]: e.target.value,
                        }))
                      }
                      placeholder="Add checklist step..."
                      className="flex-1 min-w-0 w-full rounded-lg bg-input-surface border border-outline-variant px-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={addingChecklistId === plan.id}
                      onClick={() => addChecklistItem(plan)}
                      className="shrink-0"
                    >
                      Add
                    </Button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        subtitle="Date Planner"
        title={editingPlan ? 'Edit Date Plan' : 'Plan a Special Evening'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Date Title
            </label>
            <input
              type="text"
              placeholder="e.g. Midnight Jazz & Pasta Night"
              {...register('title')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
            />
            {errors.title && (
              <p className="text-label-sm text-error">{errors.title.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Date &amp; Time
            </label>
            <input
              type="datetime-local"
              {...register('scheduledAt')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-heading">
              Description
            </label>
            <textarea
              rows={3}
              placeholder="Menu, dress code, or playlist notes..."
              {...register('description')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant px-4 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-muted focus:outline-none focus:border-champagne"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-champagne/20">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editingPlan ? 'Save Changes' : 'Save Date Plan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
