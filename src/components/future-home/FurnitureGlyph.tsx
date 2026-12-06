'use client';

import React from 'react';
import type {
  DreamHomeFloorMaterial,
  DreamHomeWallpaper,
} from '@/types/database';

export function getRoomFloorStyle(
  material: DreamHomeFloorMaterial,
  floorColor: string
): React.CSSProperties {
  switch (material) {
    case 'warm-oak':
      return {
        backgroundColor: floorColor || '#CFAF86',
        backgroundImage:
          'repeating-linear-gradient(90deg, rgba(72,44,24,0.12) 0px, rgba(72,44,24,0.12) 1px, transparent 1px, transparent 36px), repeating-linear-gradient(0deg, rgba(72,44,24,0.06) 0px, rgba(72,44,24,0.06) 1px, transparent 1px, transparent 110px)',
      };
    case 'walnut-parquet':
      return {
        backgroundColor: floorColor || '#8B6242',
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(38,20,10,0.16) 0px, rgba(38,20,10,0.16) 1px, transparent 1px, transparent 22px), repeating-linear-gradient(-45deg, rgba(255,235,210,0.08) 0px, rgba(255,235,210,0.08) 1px, transparent 1px, transparent 22px)',
      };
    case 'travertine-stone':
      return {
        backgroundColor: floorColor || '#DFD6C7',
        backgroundImage:
          'linear-gradient(to right, rgba(94,78,62,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(94,78,62,0.12) 1px, transparent 1px)',
        backgroundSize: '48px 48px',
      };
    case 'terracotta-tile':
      return {
        backgroundColor: floorColor || '#B8745B',
        backgroundImage:
          'linear-gradient(to right, rgba(64,28,18,0.18) 1.5px, transparent 1.5px), linear-gradient(to bottom, rgba(64,28,18,0.18) 1.5px, transparent 1.5px)',
        backgroundSize: '34px 34px',
      };
    case 'charcoal-slate':
      return {
        backgroundColor: floorColor || '#564D4A',
        backgroundImage:
          'linear-gradient(to right, rgba(255,244,230,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,244,230,0.08) 1px, transparent 1px)',
        backgroundSize: '56px 56px',
      };
    case 'garden-lawn':
      return {
        backgroundColor: floorColor || '#7B8A66',
        backgroundImage:
          'radial-gradient(circle at 24% 32%, rgba(215,224,188,0.22) 0, transparent 28%), repeating-linear-gradient(45deg, rgba(36,52,24,0.06) 0px, rgba(36,52,24,0.06) 2px, transparent 2px, transparent 16px)',
      };
    case 'boucle-carpet':
    default:
      return {
        backgroundColor: floorColor || '#DDD2C2',
        backgroundImage:
          'radial-gradient(rgba(76,56,42,0.08) 1px, transparent 1px)',
        backgroundSize: '8px 8px',
      };
  }
}

export function getRoomWallStyle(
  wallpaper: DreamHomeWallpaper,
  wallColor: string
): React.CSSProperties {
  switch (wallpaper) {
    case 'wainscoting':
      return {
        backgroundColor: wallColor || '#F3ECE2',
        backgroundImage:
          'repeating-linear-gradient(90deg, rgba(68,42,30,0.07) 0px, rgba(68,42,30,0.07) 1px, transparent 1px, transparent 42px), linear-gradient(to bottom, transparent 58%, rgba(68,42,30,0.12) 59%, rgba(68,42,30,0.05) 61%, transparent 62%)',
      };
    case 'fluted-wood':
      return {
        backgroundColor: wallColor || '#E5D7C6',
        backgroundImage:
          'repeating-linear-gradient(90deg, rgba(62,36,22,0.11) 0px, rgba(62,36,22,0.11) 3px, rgba(255,248,238,0.16) 3px, rgba(255,248,238,0.16) 7px)',
      };
    case 'botanical':
      return {
        backgroundColor: wallColor || '#F4EAE0',
        backgroundImage:
          'radial-gradient(circle at 12px 12px, rgba(105,120,82,0.18) 3px, transparent 3.5px), radial-gradient(circle at 28px 26px, rgba(154,85,92,0.15) 2.5px, transparent 3px)',
        backgroundSize: '38px 38px',
      };
    case 'herringbone':
      return {
        backgroundColor: wallColor || '#FAF7F0',
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(84,64,52,0.08) 0 1px, transparent 1px 12px), repeating-linear-gradient(-45deg, rgba(84,64,52,0.08) 0 1px, transparent 1px 12px)',
      };
    case 'linen':
      return {
        backgroundColor: wallColor || '#FAF7F0',
        backgroundImage:
          'linear-gradient(to right, rgba(90,72,56,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(90,72,56,0.05) 1px, transparent 1px)',
        backgroundSize: '10px 10px',
      };
    case 'smooth':
    default:
      return {
        backgroundColor: wallColor || '#F5F2EC',
        backgroundImage:
          'radial-gradient(ellipse at 50% 0%, rgba(255,255,255,0.35), transparent 70%)',
      };
  }
}

interface FurnitureGlyphProps {
  catalogId: string;
  color: string;
  className?: string;
}

export function FurnitureGlyph({
  catalogId,
  color,
  className = 'w-full h-full',
}: FurnitureGlyphProps) {
  switch (catalogId) {
    case 'sectional-sofa':
      return (
        <svg viewBox="0 0 170 112" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="162" height="58" rx="10" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="4" y="54" width="70" height="54" rx="10" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="10" y="8" width="150" height="14" rx="5" fill="#2E231D" fillOpacity="0.22" />
          <line x1="60" y1="22" x2="60" y2="62" stroke="#2E231D" strokeOpacity="0.28" strokeWidth="1.5" />
          <line x1="112" y1="22" x2="112" y2="62" stroke="#2E231D" strokeOpacity="0.28" strokeWidth="1.5" />
          <rect x="18" y="24" width="22" height="14" rx="4" fill="#FAF7F2" fillOpacity="0.65" />
          <rect x="130" y="24" width="22" height="14" rx="4" fill="#FAF7F2" fillOpacity="0.65" />
        </svg>
      );

    case 'velvet-sofa':
      return (
        <svg viewBox="0 0 156 68" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="148" height="60" rx="10" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="10" y="8" width="136" height="15" rx="6" fill="#2E231D" fillOpacity="0.2" />
          <rect x="4" y="14" width="14" height="48" rx="6" fill="#2E231D" fillOpacity="0.16" />
          <rect x="138" y="14" width="14" height="48" rx="6" fill="#2E231D" fillOpacity="0.16" />
          <line x1="56" y1="23" x2="56" y2="62" stroke="#2E231D" strokeOpacity="0.28" strokeWidth="1.5" />
          <line x1="100" y1="23" x2="100" y2="62" stroke="#2E231D" strokeOpacity="0.28" strokeWidth="1.5" />
          <rect x="22" y="24" width="16" height="12" rx="3" fill="#FAF7F2" fillOpacity="0.65" />
          <rect x="118" y="24" width="16" height="12" rx="3" fill="#FAF7F2" fillOpacity="0.65" />
        </svg>
      );

    case 'accent-armchair':
      return (
        <svg viewBox="0 0 64 64" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="56" height="56" rx="14" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="10" y="8" width="44" height="13" rx="6" fill="#2E231D" fillOpacity="0.2" />
          <rect x="14" y="24" width="36" height="28" rx="8" fill="#FAF7F2" fillOpacity="0.22" />
        </svg>
      );

    case 'dining-chair':
      return (
        <svg viewBox="0 0 42 42" className={className} preserveAspectRatio="none">
          <rect x="6" y="4" width="30" height="8" rx="3" fill="#2E231D" fillOpacity="0.7" />
          <rect x="5" y="11" width="32" height="26" rx="6" fill={color} stroke="#2E231D" strokeWidth="2" />
        </svg>
      );

    case 'king-bed':
      return (
        <svg viewBox="0 0 154 170" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="146" height="162" rx="10" fill="#EAE2D7" stroke="#2E231D" strokeWidth="2.5" />
          <rect x="4" y="4" width="146" height="16" rx="6" fill="#5E3A28" />
          <rect x="14" y="24" width="56" height="32" rx="6" fill="#FAF7F2" stroke="#C9B7A6" strokeWidth="1.5" />
          <rect x="84" y="24" width="56" height="32" rx="6" fill="#FAF7F2" stroke="#C9B7A6" strokeWidth="1.5" />
          <rect x="8" y="64" width="138" height="96" rx="8" fill={color} fillOpacity="0.92" />
          <rect x="8" y="64" width="138" height="20" rx="4" fill="#FAF7F2" fillOpacity="0.45" />
        </svg>
      );

    case 'wardrobe':
      return (
        <svg viewBox="0 0 132 52" className={className} preserveAspectRatio="none">
          <rect x="3" y="4" width="126" height="44" rx="4" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <line x1="45" y1="5" x2="45" y2="47" stroke="#FAF7F2" strokeOpacity="0.35" strokeWidth="1.5" />
          <line x1="87" y1="5" x2="87" y2="47" stroke="#FAF7F2" strokeOpacity="0.35" strokeWidth="1.5" />
          <circle cx="40" cy="42" r="2.2" fill="#E5C896" />
          <circle cx="50" cy="42" r="2.2" fill="#E5C896" />
          <circle cx="92" cy="42" r="2.2" fill="#E5C896" />
        </svg>
      );

    case 'nightstand':
      return (
        <svg viewBox="0 0 46 44" className={className} preserveAspectRatio="none">
          <rect x="3" y="3" width="40" height="38" rx="6" fill={color} stroke="#2E231D" strokeWidth="2" />
          <circle cx="23" cy="22" r="9" fill="#F2E2BE" stroke="#B78C56" strokeWidth="1.5" />
          <circle cx="23" cy="22" r="3" fill="#B78C56" />
        </svg>
      );

    case 'coffee-table':
      return (
        <svg viewBox="0 0 102 58" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="94" height="50" rx="18" fill={color} stroke="#2E231D" strokeWidth="2.2" />
          <ellipse cx="42" cy="28" rx="12" ry="9" fill="#FFFFFF" fillOpacity="0.4" />
          <circle cx="68" cy="26" r="6" fill="#7D3B32" fillOpacity="0.7" />
        </svg>
      );

    case 'dining-table':
      return (
        <svg viewBox="0 0 164 92" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="156" height="84" rx="12" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="12" y="12" width="140" height="68" rx="8" fill="none" stroke="#FAF7F2" strokeOpacity="0.22" strokeWidth="1.5" />
          <circle cx="82" cy="46" r="14" fill="#FAF7F2" fillOpacity="0.45" stroke="#B78C56" strokeWidth="1.5" />
          <circle cx="82" cy="46" r="6" fill="#697A54" />
        </svg>
      );

    case 'kitchen-counter':
      return (
        <svg viewBox="0 0 196 58" className={className} preserveAspectRatio="none">
          <rect x="3" y="3" width="190" height="52" rx="4" fill={color} stroke="#2E231D" strokeWidth="2.2" />
          <rect x="14" y="10" width="52" height="38" rx="4" fill="#FAF7F2" fillOpacity="0.78" stroke="#463C36" strokeWidth="1.5" />
          <circle cx="40" cy="14" r="3" fill="#463C36" />
          <rect x="92" y="10" width="60" height="38" rx="4" fill="#2A221E" />
          <circle cx="108" cy="20" r="6.5" fill="none" stroke="#DFB98A" strokeWidth="2" />
          <circle cx="136" cy="20" r="5" fill="none" stroke="#DFB98A" strokeWidth="2" />
          <circle cx="108" cy="38" r="5" fill="none" stroke="#DFB98A" strokeWidth="2" />
          <circle cx="136" cy="38" r="6.5" fill="none" stroke="#DFB98A" strokeWidth="2" />
        </svg>
      );

    case 'kitchen-island':
      return (
        <svg viewBox="0 0 150 68" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="142" height="60" rx="6" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="12" y="10" width="126" height="48" rx="4" fill="#FAF7F2" fillOpacity="0.52" />
          <path d="M22 18 Q65 44 125 22" fill="none" stroke="#9C8F82" strokeOpacity="0.45" strokeWidth="1.5" />
        </svg>
      );

    case 'refrigerator':
      return (
        <svg viewBox="0 0 66 62" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="58" height="54" rx="6" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <line x1="33" y1="5" x2="33" y2="57" stroke="#2E231D" strokeOpacity="0.35" strokeWidth="1.5" />
          <line x1="28" y1="48" x2="28" y2="55" stroke="#2E231D" strokeWidth="2" />
          <line x1="38" y1="48" x2="38" y2="55" stroke="#2E231D" strokeWidth="2" />
        </svg>
      );

    case 'soaking-tub':
      return (
        <svg viewBox="0 0 136 70" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="128" height="62" rx="31" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="14" y="12" width="108" height="46" rx="23" fill="#D9CFC2" fillOpacity="0.65" stroke="#8C7E70" strokeWidth="1.5" />
          <circle cx="24" cy="35" r="4" fill="#B78C56" />
        </svg>
      );

    case 'bath-vanity':
      return (
        <svg viewBox="0 0 130 50" className={className} preserveAspectRatio="none">
          <rect x="3" y="3" width="124" height="44" rx="5" fill={color} stroke="#2E231D" strokeWidth="2.2" />
          <ellipse cx="38" cy="27" rx="18" ry="12" fill="#FAF7F2" stroke="#5E4A3E" strokeWidth="1.5" />
          <ellipse cx="92" cy="27" rx="18" ry="12" fill="#FAF7F2" stroke="#5E4A3E" strokeWidth="1.5" />
          <circle cx="38" cy="11" r="2.5" fill="#C99B58" />
          <circle cx="92" cy="11" r="2.5" fill="#C99B58" />
        </svg>
      );

    case 'area-rug':
      return (
        <svg viewBox="0 0 205 135" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="197" height="127" rx="4" fill={color} fillOpacity="0.88" stroke="#4F3C30" strokeOpacity="0.45" strokeWidth="2" />
          <rect x="15" y="14" width="175" height="107" rx="2" fill="none" stroke="#FAF7F2" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="102.5" cy="67.5" r="26" fill="none" stroke="#FAF7F2" strokeOpacity="0.4" strokeWidth="1.5" />
        </svg>
      );

    case 'chandelier-lamp':
      return (
        <svg viewBox="0 0 50 50" className={className} preserveAspectRatio="none">
          <circle cx="25" cy="25" r="22" fill="#F6DF9F" fillOpacity="0.28" />
          <circle cx="25" cy="25" r="14" fill={color} stroke="#5E3A28" strokeWidth="2" />
          <circle cx="25" cy="25" r="6" fill="#FFF8E8" />
        </svg>
      );

    case 'draped-curtain':
      return (
        <svg viewBox="0 0 130 24" className={className} preserveAspectRatio="none">
          <line x1="4" y1="5" x2="126" y2="5" stroke="#5E3A28" strokeWidth="3" strokeLinecap="round" />
          <path d="M8 6 Q24 22 40 6 Q56 22 72 6 Q88 22 104 6 Q116 20 124 6" fill={color} fillOpacity="0.92" stroke="#4E382D" strokeWidth="1.5" />
        </svg>
      );

    case 'olive-plant':
      return (
        <svg viewBox="0 0 48 48" className={className} preserveAspectRatio="none">
          <circle cx="24" cy="24" r="16" fill="#A67156" fillOpacity="0.25" />
          <circle cx="17" cy="18" r="9" fill={color} />
          <circle cx="31" cy="18" r="9" fill={color} />
          <circle cx="24" cy="30" r="10" fill={color} />
          <circle cx="24" cy="22" r="7" fill="#899C6E" />
          <circle cx="24" cy="24" r="3" fill="#4E3326" />
        </svg>
      );

    case 'wall-painting':
      return (
        <svg viewBox="0 0 92 22" className={className} preserveAspectRatio="none">
          <rect x="2" y="4" width="88" height="14" rx="2" fill="#5E3A28" stroke="#B78C56" strokeWidth="2" />
          <rect x="8" y="7" width="76" height="8" fill={color} />
        </svg>
      );

    case 'fireplace':
      return (
        <svg viewBox="0 0 124 42" className={className} preserveAspectRatio="none">
          <rect x="4" y="4" width="116" height="34" rx="4" fill={color} stroke="#2E231D" strokeWidth="2.5" />
          <rect x="26" y="4" width="72" height="22" rx="4" fill="#3B1A16" />
          <ellipse cx="62" cy="15" rx="16" ry="7" fill="#D47A3C" />
          <ellipse cx="62" cy="16" rx="8" ry="4" fill="#F2C87B" />
        </svg>
      );

    case 'patio-daybed':
    default:
      return (
        <svg viewBox="0 0 160 112" className={className} preserveAspectRatio="none">
          <rect x="6" y="6" width="148" height="100" rx="16" fill="#FAF7F0" stroke="#5E3A28" strokeWidth="2.5" />
          <rect x="14" y="14" width="132" height="84" rx="12" fill={color} fillOpacity="0.88" />
          <rect x="20" y="20" width="44" height="24" rx="6" fill="#FAF7F2" fillOpacity="0.7" />
          <rect x="96" y="20" width="44" height="24" rx="6" fill="#FAF7F2" fillOpacity="0.7" />
        </svg>
      );
  }
}
