'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock } from 'lucide-react';
import { AuthCardShell } from '@/components/auth/AuthCardShell';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { resetPasswordSchema } from '@/lib/validation';
import type { z } from 'zod';

type ResetValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
  });

  async function onSubmit(values: ResetValues) {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError('Supabase is not configured yet.');
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });
    if (error) {
      setServerError(error.message);
      return;
    }

    toast('Your password has been updated.', 'success');
    router.push('/dashboard');
    router.refresh();
  }

  return (
    <AuthCardShell
      title="Choose a New Password"
      subtitle="Keep your shared sanctuary safe and private."
    >
      {serverError && (
        <div className="rounded-lg bg-error/10 border border-error/40 p-3 text-body-sm text-error">
          {serverError}
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="password"
            className="font-label text-label-md text-heading"
          >
            New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="password"
              type="password"
              placeholder="At least 8 characters"
              {...register('password')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne focus:ring-1 focus:ring-champagne"
            />
          </div>
          {errors.password && (
            <p className="font-body text-label-sm text-error">
              {errors.password.message}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="confirmPassword"
            className="font-label text-label-md text-heading"
          >
            Confirm New Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="confirmPassword"
              type="password"
              placeholder="Re-enter new password"
              {...register('confirmPassword')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne focus:ring-1 focus:ring-champagne"
            />
          </div>
          {errors.confirmPassword && (
            <p className="font-body text-label-sm text-error">
              {errors.confirmPassword.message}
            </p>
          )}
        </div>

        <Button type="submit" loading={isSubmitting} className="w-full">
          Update Password
        </Button>
      </form>
    </AuthCardShell>
  );
}
