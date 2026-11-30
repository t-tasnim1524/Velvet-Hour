'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Mail, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { AuthCardShell } from '@/components/auth/AuthCardShell';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { loginSchema } from '@/lib/validation';
import type { z } from 'zod';

type LoginValues = z.infer<typeof loginSchema>;

function LoginFormInner() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next');
  const setupRequired = searchParams.get('setup') === 'required';
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(values: LoginValues) {
    if (redirecting) return;
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError(
        'Supabase is not configured yet. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.'
      );
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    setRedirecting(true);
    toast('Welcome back to your sanctuary.', 'success');

    if (nextPath && nextPath.startsWith('/')) {
      window.location.assign(nextPath);
      return;
    }

    const { data: membership } = await supabase
      .from('couple_members')
      .select('couple_space_id')
      .eq('user_id', data.user.id)
      .maybeSingle();

    window.location.assign(membership ? '/dashboard' : '/onboarding');
  }

  return (
    <AuthCardShell
      title="Welcome Back"
      subtitle="Step back into your quiet little world."
      footer={
        <p className="font-body text-body-sm text-on-surface-variant">
          New to Velvet Hour?{' '}
          <Link
            href={nextPath ? `/signup?next=${encodeURIComponent(nextPath)}` : '/signup'}
            className="text-heading hover:text-champagne font-medium underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      }
    >
      {setupRequired && (
        <div className="rounded-lg bg-champagne/15 border border-champagne/45 p-3 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-gold-accent shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-on-surface">
            Connect your Supabase project in <code className="text-heading font-medium">.env.local</code> and sign in to access your private Couple Space.
          </p>
        </div>
      )}

      {serverError && (
        <div className="rounded-lg bg-error/10 border border-error/40 p-3 text-body-sm text-error">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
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
              autoComplete="email"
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

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="password"
              className="font-label text-label-md text-heading"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="font-label text-label-sm text-gold-accent hover:text-heading"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              {...register('password')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-12 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne focus:ring-1 focus:ring-champagne"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-md text-gold-accent hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="font-body text-label-sm text-error">
              {errors.password.message}
            </p>
          )}
        </div>

        <Button
          type="submit"
          loading={isSubmitting || redirecting}
          className="w-full mt-2"
        >
          {redirecting ? 'Opening Sanctuary...' : 'Sign In'}
        </Button>
      </form>
    </AuthCardShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <LoginFormInner />
    </Suspense>
  );
}
