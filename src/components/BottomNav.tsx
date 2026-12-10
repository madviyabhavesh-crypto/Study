import React from 'react';
import { History, Settings, Star } from 'lucide-react';
import type { NavDestination } from '../types/assistant';

interface BottomNavProps {
  activeTab: NavDestination | null;
  onSelectTab: (tab: Exclude<NavDestination, 'my-ai'>) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  const items: Array<{
    id: Exclude<NavDestination, 'my-ai'>;
    label: string;
    Icon: React.FC<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'history', label: 'History', Icon: History },
    { id: 'settings', label: 'Settings', Icon: Settings },
    { id: 'features', label: 'Features', Icon: Star },
  ];

  return (
    <nav
      aria-label="Primary Navigation"
      className="relative z-20 mx-auto w-full max-w-xl px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-4"
    >
      <div className="neon-dock-glow relative grid grid-cols-3 items-stretch overflow-hidden rounded-[26px] border border-cyan-400/75 bg-gradient-to-b from-[#062268]/90 via-[#04164a]/94 to-[#020c2e]/98 backdrop-blur-md">
        {/* Top luminous cyan edge glow */}
        <div
          className="pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r from-cyan-400/30 via-cyan-200/95 to-cyan-400/30"
          aria-hidden="true"
        />

        {items.map((item, idx) => {
          const isActive = activeTab === item.id;
          const IconComponent = item.Icon;

          return (
            <React.Fragment key={item.id}>
              {idx > 0 && (
                <div
                  className="pointer-events-none absolute top-3.5 bottom-3.5 w-[1px] bg-gradient-to-b from-transparent via-cyan-400/50 to-transparent"
                  style={{ left: `${(idx * 100) / 3}%` }}
                  aria-hidden="true"
                />
              )}

              <button
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative flex min-h-[66px] cursor-pointer flex-col items-center justify-center gap-1 px-2 py-2.5 transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-cyan-300 sm:min-h-[72px] ${
                  isActive
                    ? 'bg-cyan-400/18 text-cyan-200'
                    : 'text-white/95 hover:bg-cyan-400/10 hover:text-cyan-100'
                }`}
              >
                <IconComponent
                  className={`h-6 w-6 transition-transform duration-150 group-hover:-translate-y-0.5 sm:h-6 sm:w-6 ${
                    isActive
                      ? 'text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.85)]'
                      : 'text-white drop-shadow-[0_0_8px_rgba(56,189,248,0.45)]'
                  }`}
                  strokeWidth={2}
                />
                <span className="text-xs font-semibold tracking-wide whitespace-nowrap sm:text-sm">
                  {item.label}
                </span>

                {isActive && (
                  <span
                    className="absolute bottom-1 h-1 w-8 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    </nav>
  );
};
