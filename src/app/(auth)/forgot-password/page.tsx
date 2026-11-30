'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, CheckCircle2 } from 'lucide-react';
import { AuthCardShell } from '@/components/auth/AuthCardShell';
import { Button } from '@/components/ui/Button';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { forgotPasswordSchema } from '@/lib/validation';
import type { z } from 'zod';

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  async function onSubmit(values: ForgotValues) {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError('Supabase is not configured yet.');
      return;
    }
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo,
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    setSent(true);
  }

  return (
    <AuthCardShell
      title="Reset Password"
      subtitle="We will send a quiet reset link to your inbox."
      footer={
        <Link
          href="/login"
          className="font-body text-body-sm text-heading hover:text-champagne underline underline-offset-4"
        >
          Back to Sign In
        </Link>
      }
    >
      {sent ? (
        <div className="flex flex-col items-center text-center gap-3 py-4">
          <CheckCircle2 className="w-10 h-10 text-success" />
          <p className="font-body text-body-md text-on-surface">
            If an account exists for that email, a password reset link is on
            its way.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          {serverError && (
            <div className="rounded-lg bg-error/10 border border-error/40 p-3 text-body-sm text-error">
              {serverError}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="email"
              className="font-label text-label-md text-heading"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="email"
                type="email"
                placeholder="you@example.com"
                {...register('email')}
                className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne focus:ring-1 focus:ring-champagne"
              />
            </div>
            {errors.email && (
              <p className="font-body text-label-sm text-error">
                {errors.email.message}
              </p>
            )}
          </div>
          <Button type="submit" loading={isSubmitting} className="w-full">
            Send Reset Link
          </Button>
        </form>
      )}
    </AuthCardShell>
  );
}
