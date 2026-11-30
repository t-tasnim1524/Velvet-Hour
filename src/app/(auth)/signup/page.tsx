'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Mail, User, Eye, EyeOff } from 'lucide-react';
import { AuthCardShell } from '@/components/auth/AuthCardShell';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { signUpSchema } from '@/lib/validation';
import type { z } from 'zod';

type SignUpValues = z.infer<typeof signUpSchema>;

function SignUpFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next');
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
  });

  async function onSubmit(values: SignUpValues) {
    if (redirecting) return;
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError(
        'Supabase is not configured yet. Please configure .env.local before registering.'
      );
      return;
    }

    const supabase = createClient();
    const redirectBase =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const callbackUrl = nextPath
      ? `${redirectBase}/auth/callback?next=${encodeURIComponent(nextPath)}`
      : `${redirectBase}/auth/callback`;

    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        emailRedirectTo: callbackUrl,
        data: {
          full_name: values.fullName,
        },
      },
    });

    if (error) {
      setServerError(error.message);
      return;
    }

    setRedirecting(true);
    if (data.session) {
      toast('Account created! Let us prepare your space.', 'success');
      router.push(nextPath && nextPath.startsWith('/') ? nextPath : '/onboarding');
      router.refresh();
      return;
    }

    router.push(
      `/verify-email?email=${encodeURIComponent(values.email)}${
        nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
      }`
    );
  }

  return (
    <AuthCardShell
      title="Begin Your Story"
      subtitle="Create your account to unlock a space for two."
      footer={
        <p className="font-body text-body-sm text-on-surface-variant">
          Already have an account?{' '}
          <Link
            href={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login'}
            className="text-heading hover:text-champagne font-medium underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      }
    >
      {serverError && (
        <div className="rounded-lg bg-error/10 border border-error/40 p-3 text-body-sm text-error">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="fullName"
            className="font-label text-label-md text-heading"
          >
            Full Name
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="fullName"
              type="text"
              autoComplete="name"
              placeholder="Your full name"
              {...register('fullName')}
              className="w-full rounded-lg bg-input-surface border border-outline-variant pl-10 pr-4 py-2.5 text-body-md text-on-surface focus:outline-none focus:border-champagne focus:ring-1 focus:ring-champagne"
            />
          </div>
          {errors.fullName && (
            <p className="font-body text-label-sm text-error">
              {errors.fullName.message}
            </p>
          )}
        </div>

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
          <label
            htmlFor="password"
            className="font-label text-label-md text-heading"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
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

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="confirmPassword"
            className="font-label text-label-md text-heading"
          >
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-gold-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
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

        <Button
          type="submit"
          loading={isSubmitting || redirecting}
          className="w-full mt-2"
        >
          {redirecting ? 'Preparing Your Space...' : 'Create Account'}
        </Button>
      </form>
    </AuthCardShell>
  );
}

export default function SignUpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <SignUpFormInner />
    </Suspense>
  );
}
