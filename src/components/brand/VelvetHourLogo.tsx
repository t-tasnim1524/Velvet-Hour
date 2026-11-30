import React from 'react';

interface VelvetHourLogoProps {
  size?: number;
  className?: string;
}

export function VelvetHourLogo({
  size = 36,
  className = 'text-champagne shrink-0',
}: VelvetHourLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="18"
        cy="18"
        r="16.5"
        stroke="currentColor"
        strokeOpacity="0.4"
        strokeWidth="1"
      />
      <path
        d="M21.5 9.5C16.8 10.2 13.5 14.3 13.5 19C13.5 23.7 16.8 27.8 21.5 28.5C15.9 29.1 10.8 24.8 10.8 19C10.8 13.2 15.9 8.9 21.5 9.5Z"
        fill="currentColor"
        fillOpacity="0.9"
      />
      <path
        d="M22.5 14.5L25 22L27.5 14.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
