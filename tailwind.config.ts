import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Candlelit Velvet Wine Palette
        'oxblood': 'rgb(var(--vh-oxblood-rgb, 74 8 12) / <alpha-value>)',
        'oxblood-soft': 'rgb(var(--vh-oxblood-soft-rgb, 93 14 18) / <alpha-value>)',
        'midnight-plum': 'rgb(var(--vh-midnight-plum-rgb, 56 5 8) / <alpha-value>)',
        'warm-ivory': 'rgb(var(--vh-warm-ivory-rgb, 250 246 242) / <alpha-value>)',
        'soft-ivory': 'rgb(var(--vh-soft-ivory-rgb, 250 246 242) / <alpha-value>)',
        'champagne': 'rgb(var(--vh-champagne-rgb, 216 185 139) / <alpha-value>)',
        'dusty-rose': 'rgb(var(--vh-dusty-rose-rgb, 217 197 190) / <alpha-value>)',

        // Canonical Reference Color Tokens
        'deep-burgundy': 'rgb(var(--vh-deep-burgundy-rgb, 74 8 12) / <alpha-value>)',
        'burgundy': 'rgb(var(--vh-burgundy-rgb, 93 14 18) / <alpha-value>)',
        'velvet-red': 'rgb(var(--vh-velvet-red-rgb, 122 22 29) / <alpha-value>)',
        'dark-wine': 'rgb(var(--vh-dark-wine-rgb, 56 5 8) / <alpha-value>)',
        'warm-cream': 'rgb(var(--vh-warm-cream-rgb, 239 227 220) / <alpha-value>)',
        'sage': 'rgb(var(--vh-sage-rgb, 122 22 29) / <alpha-value>)',
        'muted-teal': 'rgb(var(--vh-muted-teal-rgb, 74 8 12) / <alpha-value>)',

        // Navigation Rail Tokens
        'rail': 'rgb(var(--vh-rail-bg-rgb, 56 5 8) / <alpha-value>)',
        'rail-card': 'rgb(var(--vh-rail-card-rgb, 74 8 12) / <alpha-value>)',
        'rail-border': 'rgb(var(--vh-rail-border-rgb, 126 50 54) / <alpha-value>)',
        'rail-text': 'rgb(var(--vh-rail-text-rgb, 250 246 242) / <alpha-value>)',
        'rail-muted': 'rgb(var(--vh-rail-muted-rgb, 230 213 206) / <alpha-value>)',

        // Adaptive Surfaces
        'surface': 'rgb(var(--vh-surface-rgb, 56 5 8) / <alpha-value>)',
        'surface-container-low':
          'rgb(var(--vh-surface-container-low-rgb, 74 8 12) / <alpha-value>)',
        'surface-container':
          'rgb(var(--vh-surface-container-rgb, 89 16 21) / <alpha-value>)',
        'surface-container-high':
          'rgb(var(--vh-surface-container-high-rgb, 107 22 28) / <alpha-value>)',
        'input-surface': 'rgb(var(--vh-input-bg-rgb, 74 8 12) / <alpha-value>)',

        // Accessible Typography & Accent Ink
        'on-surface': 'rgb(var(--vh-on-surface-rgb, 250 246 242) / <alpha-value>)',
        'on-surface-variant':
          'rgb(var(--vh-on-surface-variant-rgb, 230 213 206) / <alpha-value>)',
        'on-surface-muted':
          'rgb(var(--vh-on-surface-muted-rgb, 217 197 190) / <alpha-value>)',
        'heading': 'rgb(var(--vh-heading-rgb, 250 246 242) / <alpha-value>)',
        'gold-accent': 'rgb(var(--vh-champagne-text-rgb, 216 185 139) / <alpha-value>)',
        'sage-accent': 'rgb(var(--vh-sage-text-rgb, 216 185 139) / <alpha-value>)',
        'rose-accent': 'rgb(var(--vh-rose-text-rgb, 217 197 190) / <alpha-value>)',

        // Semantic Role Tokens
        'primary': 'rgb(var(--vh-primary-rgb, 250 246 242) / <alpha-value>)',
        'on-primary': 'rgb(var(--vh-on-primary-rgb, 56 5 8) / <alpha-value>)',
        'primary-container':
          'rgb(var(--vh-primary-container-rgb, 122 22 29) / <alpha-value>)',
        'on-primary-container':
          'rgb(var(--vh-on-primary-container-rgb, 250 246 242) / <alpha-value>)',
        'secondary': 'rgb(var(--vh-secondary-rgb, 217 197 190) / <alpha-value>)',
        'on-secondary':
          'rgb(var(--vh-on-secondary-rgb, 56 5 8) / <alpha-value>)',
        'tertiary': 'rgb(var(--vh-tertiary-rgb, 216 185 139) / <alpha-value>)',
        'on-tertiary': 'rgb(var(--vh-on-tertiary-rgb, 56 5 8) / <alpha-value>)',
        'outline': 'rgb(var(--vh-outline-rgb, 216 185 139) / <alpha-value>)',
        'outline-variant':
          'rgb(var(--vh-outline-variant-rgb, 126 50 54) / <alpha-value>)',
        'error': 'rgb(var(--vh-error-rgb, 255 137 125) / <alpha-value>)',
        'on-error': '#410002',
        'success': 'rgb(var(--vh-success-rgb, 168 213 186) / <alpha-value>)',
        'on-success': '#0E2E1C',
      },
      borderRadius: {
        'sm': '6px',
        'DEFAULT': '12px',
        'md': '16px',
        'lg': '20px',
        'xl': '28px',
        'full': '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        'section': '64px',
        'page-margin': '32px',
      },
      fontFamily: {
        'display': ['var(--font-dancing)', '"Dancing Script"', 'cursive'],
        'headline': ['var(--font-dancing)', '"Dancing Script"', 'cursive'],
        'title': ['var(--font-dancing)', '"Dancing Script"', 'cursive'],
        'quote': ['var(--font-cormorant)', '"Cormorant Garamond"', 'serif'],
        'body': ['var(--font-inter)', '"Inter"', 'sans-serif'],
        'label': ['var(--font-inter)', '"Inter"', 'sans-serif'],
        'handwritten': ['var(--font-dancing)', '"Dancing Script"', 'cursive'],
      },
      fontSize: {
        'display-lg': ['68px', { lineHeight: '78px', letterSpacing: '0px', fontWeight: '700' }],
        'display-lg-mobile': ['38px', { lineHeight: '44px', letterSpacing: '0px', fontWeight: '700' }],
        'display-md': ['52px', { lineHeight: '62px', letterSpacing: '0px', fontWeight: '700' }],
        'display-md-mobile': ['32px', { lineHeight: '38px', letterSpacing: '0px', fontWeight: '700' }],
        'headline-lg': ['40px', { lineHeight: '48px', letterSpacing: '0px', fontWeight: '700' }],
        'headline-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '0px', fontWeight: '700' }],
        'headline-md': ['28px', { lineHeight: '36px', letterSpacing: '0px', fontWeight: '600' }],
        'title-lg': ['28px', { lineHeight: '36px', letterSpacing: '0.2px', fontWeight: '500' }],
        'quote-md': ['20px', { lineHeight: '28px', letterSpacing: '0.2px', fontWeight: '400' }],
        'body-lg': ['18px', { lineHeight: '28px', letterSpacing: '0px', fontWeight: '400' }],
        'body-md': ['15px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '400' }],
        'body-sm': ['13px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.3px', fontWeight: '500' }],
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.4px', fontWeight: '500' }],
        'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.5px', fontWeight: '500' }],
      },
      transitionDuration: {
        'state-change': '180ms',
        'surface-enter': '320ms',
        'surface-exit': '200ms',
      },
      transitionTimingFunction: {
        'state-change': 'cubic-bezier(0.25, 0.1, 0.25, 1)',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
