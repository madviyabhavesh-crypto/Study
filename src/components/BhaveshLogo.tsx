import React from 'react';

interface BhaveshLogoProps {
  ambientMotion: boolean;
}

export const BhaveshLogo: React.FC<BhaveshLogoProps> = ({ ambientMotion }) => {
  return (
    <div
      className={`relative flex h-13 w-14 shrink-0 items-center justify-center sm:h-15 sm:w-16 ${
        ambientMotion ? 'animate-float-slow' : ''
      }`}
    >
      {/* Ambient cyan radial aura behind robot mascot */}
      <div
        className="pointer-events-none absolute -inset-1 rounded-full blur-md"
        style={{
          background:
            'radial-gradient(circle, rgba(34, 211, 238, 0.72) 0%, rgba(0, 140, 255, 0.28) 55%, transparent 78%)',
        }}
      />

      <svg
        viewBox="0 0 100 100"
        className="relative h-full w-full overflow-visible drop-shadow-[0_0_14px_rgba(34,211,238,0.85)]"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="botShell" x1="20" y1="22" x2="80" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e0f9ff" />
            <stop offset="45%" stopColor="#67e8f9" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id="botScreen" x1="28" y1="34" x2="72" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#091d42" />
            <stop offset="100%" stopColor="#020817" />
          </linearGradient>
        </defs>

        {/* Top Glowing Antenna */}
        <line x1="50" y1="15" x2="50" y2="27" stroke="#a5f3fc" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="50" cy="12" r="5" fill="#e0faff" />
        <circle cx="50" cy="12" r="9" fill="#22d3ee" opacity="0.38" />

        {/* Left & Right Glowing Ear Pods */}
        <rect x="13" y="44" width="9" height="22" rx="4.5" fill="#67e8f9" stroke="#e0faff" strokeWidth="1.2" />
        <rect x="78" y="44" width="9" height="22" rx="4.5" fill="#67e8f9" stroke="#e0faff" strokeWidth="1.2" />

        {/* Glowing Cyan Robot Head Outer Rim */}
        <rect
          x="20"
          y="26"
          width="60"
          height="54"
          rx="22"
          fill="url(#botShell)"
          stroke="#e0faff"
          strokeWidth="2"
        />

        {/* Glossy Dark Visor Screen */}
        <rect
          x="27"
          y="33"
          width="46"
          height="40"
          rx="16"
          fill="url(#botScreen)"
          stroke="#38bdf8"
          strokeWidth="1.2"
        />

        {/* Crisp Vertical Pill Eyes */}
        <rect x="37" y="43" width="7.5" height="12.5" rx="3.75" fill="#e0faff" />
        <rect x="55.5" y="43" width="7.5" height="12.5" rx="3.75" fill="#e0faff" />

        {/* Friendly Smile */}
        <path
          d="M44 62.5 C47 65.8, 53 65.8, 56 62.5"
          stroke="#a5f3fc"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
