import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  ArrowRight,
  Film,
  Compass,
  MapPin,
  HelpCircle,
} from 'lucide-react';
import { VelvetHourLogo } from '@/components/brand/VelvetHourLogo';
import { AmbientGlows } from '@/components/brand/AmbientGlows';

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-dark-wine via-deep-burgundy to-dark-wine relative overflow-x-hidden">
      <AmbientGlows />

      {/* Top Navigation */}
      <header className="relative z-20 w-full border-b border-champagne/15 bg-dark-wine/75 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin py-4 flex items-center justify-between gap-4">
          <Link
            href="#top"
            className="flex items-center gap-3 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne rounded"
          >
            <VelvetHourLogo size={36} className="text-champagne shrink-0" />
            <div className="flex flex-col">
              <span className="font-headline text-body-lg text-soft-ivory tracking-wide leading-tight">
                Velvet Hour
              </span>
              <span className="font-quote italic text-body-sm text-champagne/85 leading-tight">
                Made for two
              </span>
            </div>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-8">
            <a
              href="#story"
              className="font-label text-label-lg text-on-surface-variant hover:text-heading transition-colors duration-state-change"
            >
              The Story
            </a>
            <a
              href="#memories"
              className="font-label text-label-lg text-on-surface-variant hover:text-heading transition-colors duration-state-change"
            >
              Memories
            </a>
            <a
              href="#letters"
              className="font-label text-label-lg text-on-surface-variant hover:text-heading transition-colors duration-state-change"
            >
              Open When
            </a>
            <a
              href="#date-night"
              className="font-label text-label-lg text-on-surface-variant hover:text-heading transition-colors duration-state-change"
            >
              Date Night
            </a>
            <a
              href="#journey"
              className="font-label text-label-lg text-on-surface-variant hover:text-heading transition-colors duration-state-change"
            >
              Journey
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/login"
              className="hidden sm:inline-flex font-label text-label-lg text-champagne hover:text-soft-ivory px-4 py-2 transition-colors duration-state-change"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-on-primary border border-soft-ivory shadow-lg shadow-dark-wine/60 transition-[background-color,box-shadow,opacity] duration-75 ease-out hover:bg-warm-cream active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-ivory shrink-0"
            >
              <span className="font-label text-label-lg">Get Started</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10 flex-1">
        {/* HERO SECTION */}
        <section className="relative max-w-7xl mx-auto px-gutter-lg lg:px-page-margin pt-12 pb-20 lg:pt-20 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Hero Editorial Copy */}
            <div className="lg:col-span-7 flex flex-col items-start gap-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-surface-container/80 border border-champagne/30 px-4 py-1.5">
                <Sparkles className="w-4 h-4 text-champagne" aria-hidden="true" />
                <span className="font-label text-label-md text-champagne tracking-wider uppercase">
                  Private Couple Sanctuary
                </span>
              </div>

              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-soft-ivory text-balance">
                A little world, made for two.
              </h1>

              <p className="font-body text-body-lg text-warm-cream/95 max-w-prose text-pretty">
                Your memories, letters, adventures and everything that makes
                your story yours. A quiet, candlelit digital diary crafted
                exclusively for the two of you.
              </p>

              <p className="font-quote italic text-quote-md text-champagne">
                “Every moment has a place in our story.”
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  href="/signup"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-on-primary border border-soft-ivory shadow-xl shadow-dark-wine/70 transition-[background-color,box-shadow,opacity] duration-75 ease-out hover:bg-warm-cream active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-ivory"
                >
                  <span className="font-label text-label-lg">
                    Create Your Space
                  </span>
                </Link>

                <a
                  href="#story"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-dark-wine/60 px-6 py-3 text-warm-cream border border-warm-cream/40 transition-[background-color,color,border-color,filter] duration-100 ease-out hover:bg-primary hover:text-on-primary active:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-ivory"
                >
                  <span className="font-label text-label-lg">
                    Explore the Experience
                  </span>
                </a>
              </div>

              <div className="flex items-center gap-6 pt-4 border-t border-soft-ivory/15 w-full max-w-lg">
                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-headline-md text-champagne tabular-nums">
                    100%
                  </span>
                  <span className="font-body text-body-sm text-warm-cream/85">
                    Private encrypted space
                  </span>
                </div>
                <div className="h-8 w-px bg-soft-ivory/20" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-headline-md text-champagne">
                    2 Souls
                  </span>
                  <span className="font-body text-body-sm text-warm-cream/85">
                    Connected by one invite link
                  </span>
                </div>
              </div>
            </div>

            {/* Hero Visual Composition with Floating Polaroids */}
            <div className="lg:col-span-5 relative flex items-center justify-center min-h-[460px]">
              <div className="relative w-full max-w-md rounded-xl overflow-hidden border border-champagne/50 shadow-2xl shadow-deep-burgundy/20 bg-surface-container">
                <img
                  src="/images/hero-evening.jpg"
                  alt="Couple sharing a quiet candlelit evening together"
                  className="w-full h-72 sm:h-96 object-cover opacity-95"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-dark-wine via-dark-wine/50 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <span className="font-label text-label-sm text-champagne uppercase tracking-widest">
                      Chapter IV
                    </span>
                    <p className="font-quote italic text-quote-md text-soft-ivory">
                      Evening espresso &amp; rain
                    </p>
                  </div>
                  <span className="font-label text-label-md text-warm-ivory/90 tabular-nums">
                    Day 1,096
                  </span>
                </div>
              </div>

              <figure className="polaroid-float-a hidden sm:flex flex-col gap-2 bg-soft-ivory p-2.5 pb-4 rounded-sm shadow-xl shadow-deep-burgundy/20 border border-champagne/50 w-40 absolute -top-4 -left-4 lg:-left-8">
                <img
                  src="/images/paris-walk.jpg"
                  alt="Evening walk under warm streetlamps"
                  className="w-full h-36 object-cover rounded-sm"
                />
                <figcaption className="font-quote italic text-body-sm text-deep-burgundy text-center">
                  Paris, Nov 12
                </figcaption>
              </figure>

              <figure className="polaroid-float-b hidden sm:flex flex-col gap-2 bg-soft-ivory p-2.5 pb-4 rounded-sm shadow-xl shadow-deep-burgundy/20 border border-champagne/50 w-40 absolute -bottom-6 -right-2 lg:-right-6">
                <img
                  src="/images/kyoto-lanterns.svg"
                  alt="Lanterns and autumn leaves"
                  className="w-full h-36 object-cover rounded-sm"
                />
                <figcaption className="font-quote italic text-body-sm text-deep-burgundy text-center">
                  Kyoto lanterns
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* SECTION 1: THE STORY BEGINS */}
        <section
          id="story"
          className="border-y border-champagne/15 bg-deep-burgundy/60 py-section text-soft-ivory"
        >
          <div className="max-w-5xl mx-auto px-gutter-lg lg:px-page-margin text-center flex flex-col items-center gap-6">
            <span className="font-label text-label-md text-champagne uppercase tracking-widest">
              The Story Begins
            </span>
            <h2 className="font-display text-display-md-mobile md:text-display-md text-soft-ivory text-balance">
              An intimate sanctuary, away from the noise.
            </h2>
            <p className="font-body text-body-lg text-warm-ivory/90 max-w-2xl text-pretty">
              Social feeds fade, and camera rolls bury your favorite evenings.
              Velvet Hour gives every couple a dedicated private space—part
              heirloom scrapbook, part letterbox, part shared living room.
            </p>
          </div>
        </section>

        {/* SECTION 2: OUR MEMORIES */}
        <section
          id="memories"
          className="py-section max-w-7xl mx-auto px-gutter-lg lg:px-page-margin"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 grid grid-cols-2 gap-3.5 sm:gap-6 items-center">
              <figure className="bg-soft-ivory p-2 sm:p-3 pb-3.5 sm:pb-6 rounded-sm shadow-xl shadow-deep-burgundy/15 border border-champagne/40 -rotate-2">
                <img
                  src="/images/big-sur.svg"
                  alt="Coastal cliff at golden hour"
                  className="w-full aspect-square sm:aspect-[4/3] lg:h-48 lg:aspect-auto object-cover rounded-sm"
                />
                <figcaption className="font-quote italic text-body-sm sm:text-quote-md text-deep-burgundy pt-2 sm:pt-3 text-center leading-snug">
                  Big Sur, Golden Hour
                </figcaption>
              </figure>
              <figure className="bg-soft-ivory p-2 sm:p-3 pb-3.5 sm:pb-6 rounded-sm shadow-xl shadow-deep-burgundy/15 border border-champagne/40 rotate-2">
                <img
                  src="/images/paris-walk.jpg"
                  alt="Cobblestone walk at dusk"
                  className="w-full aspect-square sm:aspect-[4/3] lg:h-48 lg:aspect-auto object-cover rounded-sm"
                />
                <figcaption className="font-quote italic text-body-sm sm:text-quote-md text-deep-burgundy pt-2 sm:pt-3 text-center leading-snug">
                  Midnight Rue Cler
                </figcaption>
              </figure>
            </div>
            <div className="lg:col-span-6 flex flex-col items-start gap-5">
              <span className="font-label text-label-md text-sage-accent uppercase tracking-widest">
                Our Memory Book
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-heading text-balance">
                Turn photographs and quiet notes into a living scrapbook.
              </h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty">
                Flip through two-page spreads with Polaroid frames, handwritten
                captions, dates, and locations—or switch to a searchable archive
                organized by year and season.
              </p>
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 font-label text-label-lg text-champagne hover:text-soft-ivory transition-colors duration-state-change"
              >
                <span>Preview the Memory Book</span>
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 3: OPEN WHEN... */}
        <section
          id="letters"
          className="border-y border-champagne/15 bg-surface-container-low/70 py-section"
        >
          <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 flex flex-col items-start gap-5 order-2 lg:order-1">
              <span className="font-label text-label-md text-champagne uppercase tracking-widest">
                Open When...
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-soft-ivory text-balance">
                Wax-sealed letters waiting for the exact moment they are needed.
              </h2>
              <p className="font-body text-body-md text-warm-cream/85 max-w-prose text-pretty">
                Write letters for rainy afternoons, anniversaries, or
                long-distance nights. Attach voice notes, photographs, and
                date-locks that keep each envelope sealed until the right day
                arrives.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <span className="rounded-full bg-surface-container/90 border border-champagne/25 px-4 py-1.5 font-label text-label-md text-warm-cream">
                  Open when you miss me
                </span>
                <span className="rounded-full bg-surface-container/90 border border-champagne/25 px-4 py-1.5 font-label text-label-md text-warm-cream">
                  Open on our anniversary
                </span>
                <span className="rounded-full bg-surface-container/90 border border-champagne/25 px-4 py-1.5 font-label text-label-md text-warm-cream">
                  Open when you need courage
                </span>
              </div>
            </div>
            <div className="lg:col-span-6 order-1 lg:order-2">
              <div className="rounded-xl overflow-hidden border border-champagne/50 shadow-2xl shadow-deep-burgundy/15 bg-[#29030C]">
                <img
                  src="/images/wax-envelope.svg"
                  alt="Cream paper envelope with deep burgundy wax seal"
                  className="w-full aspect-[8/5] object-contain"
                />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: VIRTUAL DATE NIGHT & OUR JOURNEY & QUIZ PREVIEW */}
        <section
          id="date-night"
          className="py-section max-w-7xl mx-auto px-gutter-lg lg:px-page-margin"
        >
          <div className="flex flex-col gap-10">
            <div className="flex flex-col items-center text-center gap-3">
              <span className="font-label text-label-md text-gold-accent uppercase tracking-widest">
                Shared Rituals
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-heading text-balance">
                Evenings together, milestones mapped, and playful discovery.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4 h-full">
                <img
                  src="/images/movie-night.svg"
                  alt="Cozy virtual movie night setting"
                  className="w-full h-44 object-cover rounded"
                />
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-md text-heading">
                    Virtual Date Night
                  </h3>
                  <Film className="w-5 h-5 text-gold-accent" aria-hidden="true" />
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  Synchronized cinema, live chat reactions, a spinning
                  date-idea wheel, and shared doodle canvases.
                </p>
              </article>

              <article
                id="journey"
                className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4 h-full"
              >
                <div className="w-full h-44 rounded bg-deep-burgundy border border-champagne/25 flex flex-col items-center justify-center gap-2 p-4">
                  <Compass
                    className="w-8 h-8 text-champagne"
                    aria-hidden="true"
                  />
                  <span className="font-quote italic text-quote-md text-warm-cream">
                    14 places pinned together
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-md text-heading">
                    Our Journey
                  </h3>
                  <MapPin
                    className="w-5 h-5 text-champagne"
                    aria-hidden="true"
                  />
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  Pin every city, café, and milestone along an interactive map
                  and horizontal relationship timeline.
                </p>
              </article>

              <article className="rounded-lg bg-surface-container border border-champagne/40 p-gutter-lg shadow-lg shadow-deep-burgundy/10 flex flex-col gap-4 h-full">
                <div className="w-full h-44 rounded bg-gradient-to-br from-deep-burgundy to-burgundy border border-champagne/45 flex flex-col items-center justify-center gap-1 p-4">
                  <span className="font-display text-display-md-mobile md:text-display-md text-champagne tabular-nums">
                    98%
                  </span>
                  <span className="font-label text-label-md text-dusty-rose uppercase tracking-widest">
                    Soulmate Level
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-md text-heading">
                    Love Is A Little Game
                  </h3>
                  <HelpCircle
                    className="w-5 h-5 text-rose-accent"
                    aria-hidden="true"
                  />
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  Play “How Well Do You Know Me?”, “This or That”, and custom
                  couple quizzes with playful comparisons.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section
          id="create-space"
          className="border-t border-champagne/20 bg-gradient-to-b from-deep-burgundy to-dark-wine py-section text-soft-ivory"
        >
          <div className="max-w-4xl mx-auto px-gutter-lg lg:px-page-margin text-center flex flex-col items-center gap-6">
            <span className="font-quote italic text-title-lg text-champagne">
              Made for just the two of you.
            </span>
            <h2 className="font-display text-display-md-mobile md:text-display-md text-soft-ivory text-balance">
              Create Your Own Little World
            </h2>
            <p className="font-body text-body-lg text-warm-cream/85 max-w-xl text-pretty">
              Set up your private Couple Space in under two minutes and invite
              your partner with a single secret link.
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link
                href="/signup"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-on-primary border border-soft-ivory shadow-xl shadow-dark-wine/70 transition-[background-color,box-shadow,filter] duration-100 ease-out hover:bg-warm-cream active:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-ivory"
              >
                <span className="font-label text-label-lg font-semibold">
                  Create Your Space
                </span>
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-dark-wine/70 px-6 py-3 text-warm-cream border border-champagne/45 transition-colors hover:bg-primary hover:text-on-primary"
              >
                <span className="font-label text-label-lg">
                  Sign In to Existing Space
                </span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="relative z-10 border-t border-champagne/15 bg-dark-wine py-10 text-soft-ivory">
        <div className="max-w-7xl mx-auto px-gutter-lg lg:px-page-margin flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <VelvetHourLogo size={28} className="text-champagne shrink-0" />
            <span className="font-headline text-body-md text-soft-ivory">
              Velvet Hour
            </span>
            <span className="font-quote italic text-body-sm text-champagne">
              — Every moment has a place in our story.
            </span>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-6">
            <a
              href="#story"
              className="font-body text-body-sm text-warm-ivory/80 hover:text-champagne"
            >
              Experience
            </a>
            <Link
              href="/login"
              className="font-body text-body-sm text-warm-ivory/80 hover:text-champagne"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="font-body text-body-sm text-warm-ivory/80 hover:text-champagne"
            >
              Create Space
            </Link>
          </nav>

          <p className="font-body text-body-sm text-warm-ivory/70">
            © 2026 Velvet Hour. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
