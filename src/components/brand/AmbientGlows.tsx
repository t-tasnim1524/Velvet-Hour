import React from 'react';

export function AmbientGlows() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      <div
        className="absolute -top-24 left-1/4 w-[28rem] h-[28rem] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgb(var(--vh-velvet-red-rgb) / 0.24) 0%, transparent 70%)',
        }}
      />
      <div
        className="absolute top-1/3 -right-24 w-[28rem] h-[28rem] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgb(var(--vh-champagne-rgb) / 0.12) 0%, transparent 70%)',
        }}
      />
      <div
        className="absolute bottom-0 left-1/3 w-[28rem] h-[28rem] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgb(var(--vh-burgundy-rgb) / 0.28) 0%, transparent 70%)',
        }}
      />
    </div>
  );
}
