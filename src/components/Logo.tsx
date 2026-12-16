import React from "react";

interface LogoProps {
  className?: string;
}

export function Logo({ className = "h-9 w-9" }: LogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="56 56 400 400"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Architectural Tapered Crosshair Grid */}
      <path
        fill="var(--muted-foreground)"
        opacity="0.4"
        d="M256 76 C262 76 264 110 264 256 C264 402 262 436 256 436 C250 436 248 402 248 256 C248 110 250 76 256 76 Z"
      />
      <path
        fill="var(--muted-foreground)"
        opacity="0.4"
        d="M76 256 C76 250 110 248 256 248 C402 248 436 250 436 256 C436 262 402 264 256 264 C110 264 76 262 76 256 Z"
      />

      {/* Sculptural Serif X */}
      <g fill="var(--accent-x)">
        <path d="M106 106 L146 106 C140 112 142 118 148 126 L210 202 C216 210 220 212 226 214 L186 214 C192 208 190 202 184 194 L122 118 C116 110 112 108 106 106 Z" />
        <path d="M194 106 L224 106 C216 110 212 114 204 124 L138 196 C130 204 128 208 134 214 L104 214 C112 210 116 206 124 196 L190 124 C198 114 200 110 194 106 Z" />
      </g>

      {/* Sculptural Serif O */}
      <path
        fill="var(--accent-o)"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M352 292 C390 292 416 318 416 356 C416 394 390 420 352 420 C314 420 288 394 288 356 C288 318 314 292 352 292 Z M352 308 C329 308 316 327 316 356 C316 385 329 404 352 404 C375 404 388 385 388 356 C388 327 375 308 352 308 Z"
      />

      {/* Subtle Sculptural Balance Dots */}
      <circle fill="var(--muted-foreground)" opacity="0.55" cx="352" cy="160" r="10" />
      <circle fill="var(--muted-foreground)" opacity="0.55" cx="160" cy="356" r="10" />
    </svg>
  );
}
