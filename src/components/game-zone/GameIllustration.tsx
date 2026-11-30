import React from 'react';
import type { GameId } from '@/lib/game-zone/catalog';

/** Custom Velvet Hour Dark Wine / Burgundy / Champagne SVG illustrations. */
export function GameIllustration({
  gameId,
  className = 'w-full h-36',
}: {
  gameId: GameId;
  className?: string;
}) {
  switch (gameId) {
    case 'tic-tac-toe':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#380508" />
          <g stroke="#D8B98B" strokeOpacity="0.45" strokeWidth="1.8">
            <line x1="95" y1="22" x2="95" y2="108" />
            <line x1="145" y1="22" x2="145" y2="108" />
            <line x1="55" y1="50" x2="185" y2="50" />
            <line x1="55" y1="80" x2="185" y2="80" />
          </g>
          {/* Dusty Rose & Velvet Crimson hearts */}
          <path
            d="M75 41c-3.5-3-7-5.5-7-8.2a3.8 3.8 0 0 1 7-2 3.8 3.8 0 0 1 7 2c0 2.7-3.5 5.2-7 8.2Z"
            fill="#D9C5BE"
          />
          <path
            d="M120 71c-3.5-3-7-5.5-7-8.2a3.8 3.8 0 0 1 7-2 3.8 3.8 0 0 1 7 2c0 2.7-3.5 5.2-7 8.2Z"
            fill="#7A161D"
            stroke="#D8B98B"
            strokeWidth="1.4"
          />
          <path
            d="M165 101c-3.5-3-7-5.5-7-8.2a3.8 3.8 0 0 1 7-2 3.8 3.8 0 0 1 7 2c0 2.7-3.5 5.2-7 8.2Z"
            fill="#D9C5BE"
          />
          {/* Champagne rings */}
          <circle cx="120" cy="36" r="8" stroke="#D8B98B" strokeWidth="2.2" />
          <circle cx="75" cy="94" r="8" stroke="#D8B98B" strokeWidth="2.2" />
          {/* Diagonal highlight */}
          <line
            x1="64"
            y1="26"
            x2="176"
            y2="104"
            stroke="#D8B98B"
            strokeOpacity="0.65"
            strokeWidth="1.8"
            strokeDasharray="4 4"
          />
        </svg>
      );

    case 'memory-match':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#4A080C" />
          {/* Fanned cards */}
          <rect
            x="52"
            y="26"
            width="52"
            height="76"
            rx="8"
            transform="rotate(-8 52 26)"
            fill="#380508"
            stroke="#D8B98B"
            strokeOpacity="0.6"
            strokeWidth="1.5"
          />
          <rect
            x="94"
            y="24"
            width="52"
            height="76"
            rx="8"
            fill="#7A161D"
            stroke="#D8B98B"
            strokeWidth="1.6"
          />
          <rect
            x="136"
            y="30"
            width="52"
            height="76"
            rx="8"
            transform="rotate(8 136 30)"
            fill="#FAF6F2"
            stroke="#D8B98B"
            strokeWidth="1.6"
          />
          {/* Wax seal heart on center card */}
          <circle cx="120" cy="62" r="14" fill="#380508" stroke="#D8B98B" strokeWidth="1.5" />
          <path
            d="M120 68c-4.5-3.8-8-6.4-8-9.5a4.4 4.4 0 0 1 8-2.4 4.4 4.4 0 0 1 8 2.4c0 3.1-3.5 5.7-8 9.5Z"
            fill="#D8B98B"
          />
          {/* Sparkle on revealed ivory card */}
          <path
            d="M160 54l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2 2.2-5.8Z"
            fill="#4A080C"
          />
        </svg>
      );

    case 'connect-four':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#380508" />
          <rect
            x="54"
            y="20"
            width="132"
            height="90"
            rx="12"
            fill="#4A080C"
            stroke="#D8B98B"
            strokeOpacity="0.65"
            strokeWidth="1.6"
          />
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3, 4].map((col) => {
              const cx = 74 + col * 23;
              const cy = 35 + row * 20;
              const isChampagne =
                (row === 3 && col === 1) ||
                (row === 2 && col === 2) ||
                (row === 1 && col === 3) ||
                (row === 0 && col === 4);
              const isRose =
                (row === 3 && col === 0) ||
                (row === 3 && col === 2) ||
                (row === 2 && col === 1) ||
                (row === 2 && col === 3);
              return (
                <circle
                  key={`${row}-${col}`}
                  cx={cx}
                  cy={cy}
                  r="7"
                  fill={isChampagne ? '#D8B98B' : isRose ? '#D9C5BE' : '#FAF6F2'}
                  stroke="#D8B98B"
                  strokeOpacity={isChampagne ? '0.95' : '0.45'}
                  strokeWidth="1.3"
                />
              );
            })
          )}
        </svg>
      );

    case 'couple-quiz':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#4A080C" />
          <rect
            x="64"
            y="24"
            width="112"
            height="82"
            rx="12"
            fill="#380508"
            stroke="#D8B98B"
            strokeOpacity="0.65"
            strokeWidth="1.6"
          />
          <circle cx="98" cy="54" r="14" fill="#7A161D" stroke="#D8B98B" strokeWidth="1.5" />
          <circle cx="142" cy="54" r="14" fill="#D9C5BE" stroke="#FAF6F2" strokeWidth="1.5" />
          <path
            d="M98 47.5c2.2 0 3.8 1.3 3.8 3.1 0 1.6-1.2 2.4-2.4 3.1-.8.5-1.1 1-1.1 1.8m0 3.2h.01"
            stroke="#FAF6F2"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M142 60c-3.2-2.7-6-4.7-6-7a3.2 3.2 0 0 1 6-1.7 3.2 3.2 0 0 1 6 1.7c0 2.3-2.8 4.3-6 7Z"
            fill="#4A080C"
          />
          <rect x="82" y="80" width="76" height="8" rx="4" fill="#D8B98B" fillOpacity="0.28" />
          <rect x="82" y="80" width="54" height="8" rx="4" fill="#D8B98B" />
        </svg>
      );

    case 'this-or-that':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#380508" />
          <rect
            x="44"
            y="26"
            width="64"
            height="78"
            rx="10"
            fill="#4A080C"
            stroke="#D8B98B"
            strokeWidth="1.5"
          />
          <rect
            x="132"
            y="26"
            width="64"
            height="78"
            rx="10"
            fill="#5D0E12"
            stroke="#D8B98B"
            strokeWidth="1.5"
          />
          <circle cx="120" cy="65" r="13" fill="#FAF6F2" stroke="#D8B98B" strokeWidth="1.5" />
          <text
            x="120"
            y="69"
            textAnchor="middle"
            fill="#380508"
            fontSize="10"
            fontFamily="serif"
            fontStyle="italic"
          >
            or
          </text>
          <circle cx="76" cy="58" r="10" fill="#D9C5BE" />
          <rect x="58" y="78" width="36" height="5" rx="2.5" fill="#FAF6F2" fillOpacity="0.8" />
          <circle cx="164" cy="58" r="10" fill="#D8B98B" />
          <rect x="146" y="78" width="36" height="5" rx="2.5" fill="#FAF6F2" fillOpacity="0.8" />
        </svg>
      );

    case 'draw-and-guess':
      return (
        <svg
          viewBox="0 0 240 130"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect width="240" height="130" rx="14" fill="#380508" />
          <rect
            x="52"
            y="22"
            width="136"
            height="86"
            rx="10"
            fill="#FAF6F2"
            stroke="#D8B98B"
            strokeWidth="1.8"
          />
          <path
            d="M78 76c14-24 28-24 40-4 10 16 24 14 40-12"
            stroke="#4A080C"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M156 58l18-18 6 6-18 18-8 2 2-8Z"
            fill="#D8B98B"
            stroke="#380508"
            strokeWidth="1.3"
          />
          <circle cx="88" cy="44" r="5" fill="#7A161D" />
        </svg>
      );
  }
}
