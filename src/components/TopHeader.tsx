import React from 'react';
import { Play } from 'lucide-react';
import { BhaveshLogo } from './BhaveshLogo';

interface TopHeaderProps {
  ambientMotion: boolean;
  onLogoClick: () => void;
  onMyAiClick: () => void;
  isMyAiActive: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  ambientMotion,
  onLogoClick,
  onMyAiClick,
  isMyAiActive,
}) => {
  return (
    <header className="relative z-20 mx-auto w-full max-w-xl px-3.5 pt-[max(1rem,env(safe-area-inset-top))] sm:px-5 sm:pt-5">
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Bhavesh AI Glowing Robot Mascot */}
        <button
          type="button"
          onClick={onLogoClick}
          aria-label="Bhavesh AI Home"
          className="group flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-2xl transition-transform duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
        >
          <BhaveshLogo ambientMotion={ambientMotion} />
        </button>

        {/* Center: Brand Title */}
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center text-center">
          <h1 className="font-display flex items-baseline justify-center gap-1.5 text-[1.65rem] leading-none font-extrabold tracking-tight italic whitespace-nowrap sm:text-[2.1rem]">
            <span className="neon-title-white text-white">Bhavesh</span>
            <span className="neon-title-cyan text-[#1ee3ff]">AI</span>
          </h1>

          {/* Luminous underline bar matching reference */}
          <span
            className="mt-1.5 h-[1.5px] w-36 rounded-full bg-gradient-to-r from-transparent via-cyan-300/90 to-transparent shadow-[0_0_10px_rgba(34,211,238,0.8)] sm:w-44"
            aria-hidden="true"
          />
        </div>

        {/* Right: Pill "My AI" Button matching reference */}
        <button
          type="button"
          onClick={onMyAiClick}
          aria-label="Open My AI"
          aria-pressed={isMyAiActive}
          className={`neon-box-glow flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold tracking-wide text-white whitespace-nowrap transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 sm:px-4 sm:text-sm ${
            isMyAiActive
              ? 'border-cyan-200 bg-cyan-500/35 shadow-[0_0_24px_rgba(34,211,238,0.8)]'
              : 'border-cyan-400/75 bg-[#04174c]/75 hover:border-cyan-300 hover:bg-[#07236b]/85'
          }`}
        >
          <Play
            className="h-3.5 w-3.5 shrink-0 fill-white text-white sm:h-4 sm:w-4"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>My AI</span>
        </button>
      </div>
    </header>
  );
};
