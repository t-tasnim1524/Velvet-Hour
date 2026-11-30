# Velvet Hour

> *"Every moment has a place in our story."*

A private, luxury romantic multi-user couple sanctuary built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Supabase (Auth, PostgreSQL + RLS, Storage, Realtime)**, **GSAP**, and **Framer Motion**.

---

## Quick Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required variables:
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anonymous public key
- `SUPABASE_SERVICE_ROLE_KEY` — Your Supabase service role key (server-only, never exposed to client)
- `NEXT_PUBLIC_APP_URL` — Application base URL (e.g. `http://localhost:3000` or your Vercel domain)
- `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` *(Optional)* — Mapbox public token for Our Journey dark map tiles (falls back to interactive OpenStreetMap/CARTO tiles if left empty)

### 3. Apply Supabase Database Migrations

Run the SQL migrations in `supabase/migrations/` in order via the Supabase SQL Editor or Supabase CLI:

1. `supabase/migrations/0001_initial_schema.sql` — All 22 tables, indexes, and triggers
2. `supabase/migrations/0002_rls_and_rpcs.sql` — Row Level Security policies, date-lock enforcement, and transactional RPCs
3. `supabase/migrations/0003_storage_and_realtime.sql` — Private storage buckets (`profile-images`, `memory-photos`, `letter-images`, `letter-audio`) and Realtime publications

In Supabase Auth settings, add your callback URL to **Redirect URLs**:
- `http://localhost:3000/auth/callback`
- `https://your-production-domain.vercel.app/auth/callback`

### 4. Run Locally

```bash
npm run dev
```

### 5. Verify Build & Tests

```bash
npm run typecheck
npm run test
npm run build
```

---

## Implemented Modules

- **Landing Page (`/`)**: Candlelit Stitch design with floating Polaroids and editorial feature showcase.
- **Authentication (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`)**: Supabase Auth with email verification, password reset, and route protection middleware.
- **Couple Onboarding & Atomic Pairing (`/onboarding`, `/invite/[token]`)**: Single-use, expiring, unguessable SHA-256 hashed invite tokens and transactional pairing RPCs preventing duplicate joining or race conditions.
- **Couple Dashboard (`/dashboard`)**: Dynamic relationship day counter, upcoming anniversary countdown, recent activity feed, and real-time widget previews.
- **Our Memory Book (`/memories`)**: Two-page 3D scrapbook spread with drag/swipe flip, Polaroid frames, washi tape, Grid View, search/year/month filters, and multi-photo CRUD.
- **Open When... (`/letters`)**: Custom wax-sealed envelopes, browser `MediaRecorder` voice notes, photo attachments, animated wax-seal opening, and server-enforced date locks.
- **Our Journey (`/journey`)**: Interactive map with custom burgundy pins, place search, photo stories, and horizontal milestone timeline.
- **Virtual Date Night (`/date-night`)**: Synchronized YouTube movie rooms with live chat and floating emoji reactions, animated spinning date-idea wheel, real-time Tic-Tac-Toe & shared Doodle Canvas, and shared Date Planner checklists.
- **Quiz Zone (`/quiz-zone`)**: 5 quiz categories, custom quiz builder, live two-player sessions, and server-calculated real compatibility scores.
- **Our Space & Settings (`/our-space`, `/settings`)**: Profile management, 5 live-previewable romantic themes synced in real time, invitation manager, notification preferences, and privacy controls.
