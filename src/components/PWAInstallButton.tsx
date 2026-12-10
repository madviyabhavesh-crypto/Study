import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'banner' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'card',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);

  // Never display install controls once running inside standalone PWA
  if (isInstalled) {
    return null;
  }

  // Subtle home-screen banner shown only when Chromium/Android fires beforeinstallprompt
  if (variant === 'banner') {
    if (!isInstallable || bannerDismissed) {
      return null;
    }

    return (
      <div className="pointer-events-none fixed inset-x-0 top-[max(4.75rem,calc(env(safe-area-inset-top)+4rem))] z-30 flex justify-center px-3 sm:top-[5.25rem]">
        <div className="neon-box-glow pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-cyan-300/65 bg-[#051a54]/92 px-3.5 py-2 text-white shadow-lg backdrop-blur-md">
          <Smartphone className="h-4 w-4 shrink-0 text-cyan-300" />
          <span className="text-xs font-medium text-sky-100">
            Install Bhavesh AI
          </span>
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/70 bg-cyan-500/30 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-cyan-500/45 active:scale-95"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </button>
          <button
            type="button"
            aria-label="Dismiss install prompt"
            onClick={() => setBannerDismissed(true)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-sky-200/75 transition-colors hover:bg-cyan-500/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Card variant inside Settings / My AI
  return (
    <>
      <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone className="h-4 w-4 shrink-0 text-cyan-300" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                Install Bhavesh AI App
              </p>
              <p className="text-xs text-sky-200/75">
                {isInstallable
                  ? 'Add to your home screen for full-screen launch'
                  : isIOS
                    ? 'Add to iPhone / iPad home screen via Safari'
                    : isAndroid
                      ? 'Install as a standalone Android app'
                      : 'Install for quick desktop & mobile access'}
              </p>
            </div>
          </div>

          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/70 bg-cyan-500/30 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-cyan-500/45 active:scale-95"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/30 active:scale-95"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isIOS ? 'Install on iOS' : 'How to Install'}</span>
            </button>
          )}
        </div>
      </div>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#010514]/80 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="neon-box-glow w-full max-w-sm rounded-3xl border border-cyan-300/60 bg-gradient-to-b from-[#071f5c] to-[#020b28] p-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {isIOS
                  ? 'Install on iPhone / iPad'
                  : 'Install Bhavesh AI on Android'}
              </h3>
              <button
                type="button"
                aria-label="Close installation guide"
                onClick={() => setShowGuide(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-sky-100/90">
                <li>
                  1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  3. Tap <strong>Add</strong> to launch Bhavesh AI full-screen.
                </li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-sky-100/90">
                <li>
                  1. Open this app directly in <strong>Chrome</strong> (outside any preview frame).
                </li>
                <li>
                  2. Tap the <strong>⋮ Menu</strong> in the top-right corner of Chrome.
                </li>
                <li>
                  3. Tap <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full cursor-pointer rounded-xl border border-cyan-300/50 bg-cyan-500/25 py-2 text-xs font-semibold text-white transition-colors hover:bg-cyan-500/40"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
