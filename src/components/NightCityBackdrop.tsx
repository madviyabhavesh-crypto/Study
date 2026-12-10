import React, { useEffect, useRef } from 'react';

interface NightCityBackdropProps {
  ambientMotion: boolean;
  glowIntensity: 'standard' | 'high';
}

interface BuildingSpec {
  x: number; // percentage 0-100
  w: number; // percentage
  h: number; // percentage of skyline band
  layer: 'back' | 'front';
  spire?: boolean;
  slant?: 'left' | 'right';
  stepped?: boolean;
  hue: 'cyan' | 'white' | 'blue';
  seed: number;
}

const BUILDINGS: BuildingSpec[] = [
  // Back atmospheric layer
  { x: 2, w: 5.5, h: 48, layer: 'back', hue: 'blue', seed: 11 },
  { x: 11, w: 6, h: 58, layer: 'back', hue: 'cyan', seed: 23 },
  { x: 20, w: 7, h: 45, layer: 'back', hue: 'blue', seed: 37 },
  { x: 31, w: 6.5, h: 64, layer: 'back', hue: 'cyan', seed: 41 },
  { x: 42, w: 5.5, h: 72, layer: 'back', spire: true, hue: 'blue', seed: 53 },
  { x: 53, w: 6.5, h: 66, layer: 'back', hue: 'cyan', seed: 67 },
  { x: 63, w: 7, h: 54, layer: 'back', hue: 'blue', seed: 71 },
  { x: 73, w: 6, h: 62, layer: 'back', hue: 'cyan', seed: 83 },
  { x: 84, w: 7, h: 52, layer: 'back', hue: 'blue', seed: 97 },

  // Foreground detailed skyscrapers
  { x: 6, w: 5.2, h: 62, layer: 'front', spire: true, hue: 'white', seed: 101 },
  { x: 14, w: 7.4, h: 52, layer: 'front', slant: 'right', hue: 'cyan', seed: 113 },
  { x: 22.5, w: 4.8, h: 38, layer: 'front', hue: 'blue', seed: 127 },
  { x: 28, w: 7.8, h: 67, layer: 'front', stepped: true, hue: 'cyan', seed: 139 },
  { x: 36.5, w: 4.5, h: 36, layer: 'front', hue: 'white', seed: 149 },
  { x: 40.5, w: 5.6, h: 58, layer: 'front', hue: 'blue', seed: 163 },
  { x: 46.8, w: 5.8, h: 92, layer: 'front', spire: true, stepped: true, hue: 'cyan', seed: 179 },
  { x: 54, w: 4.2, h: 49, layer: 'front', hue: 'blue', seed: 191 },
  { x: 58.2, w: 5.2, h: 56, layer: 'front', hue: 'white', seed: 199 },
  { x: 65.5, w: 6.2, h: 43, layer: 'front', hue: 'cyan', seed: 211 },
  { x: 68.5, w: 4.4, h: 58, layer: 'front', spire: true, hue: 'white', seed: 223 },
  { x: 75.5, w: 4.8, h: 46, layer: 'front', hue: 'blue', seed: 239 },
  { x: 83.8, w: 5.4, h: 63, layer: 'front', stepped: true, hue: 'white', seed: 251 },
];

const STARS = Array.from({ length: 48 }, (_, i) => ({
  x: ((i * 73 + 19) % 98) + 1,
  y: ((i * 41 + 7) % 34) + 2,
  r: i % 5 === 0 ? 1.5 : i % 2 === 0 ? 1.05 : 0.75,
  delay: (i % 7) * 0.65,
  opacity: 0.35 + (i % 4) * 0.16,
}));

export const NightCityBackdrop: React.FC<NightCityBackdropProps> = ({
  ambientMotion,
  glowIntensity,
}) => {
  const waterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = waterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let time = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
    };

    resize();
    window.addEventListener('resize', resize);

    const drawWater = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Base bay water depth gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#041442');
      bg.addColorStop(0.28, '#041c5c');
      bg.addColorStop(0.68, '#031547');
      bg.addColorStop(1, '#010821');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const stripHeight = Math.max(2, Math.floor(h / 110));
      const glowBoost = glowIntensity === 'high' ? 1.2 : 0.95;

      // Vertical reflection pillars corresponding to buildings & bridge lamps
      const pillars = [
        { x: 0.085, w: 0.045, len: 0.72, color: [56, 210, 255] },
        { x: 0.17, w: 0.06, len: 0.64, color: [0, 175, 255] },
        { x: 0.31, w: 0.065, len: 0.76, color: [40, 215, 255] },
        { x: 0.41, w: 0.04, len: 0.58, color: [90, 200, 255] },
        { x: 0.495, w: 0.055, len: 0.85, color: [75, 235, 255] },
        { x: 0.6, w: 0.045, len: 0.66, color: [160, 235, 255] },
        { x: 0.7, w: 0.045, len: 0.68, color: [60, 205, 255] },
        { x: 0.855, w: 0.05, len: 0.72, color: [140, 225, 255] },
        { x: 0.94, w: 0.055, len: 0.52, color: [160, 130, 255] },
      ];

      // Warm bridge lamp reflection streaks
      const bridgeLamps = [0.06, 0.14, 0.22, 0.30, 0.38, 0.46, 0.54, 0.62, 0.70, 0.78, 0.86, 0.94];

      for (let y = 0; y < h; y += stripHeight) {
        const progress = y / h;
        const wave1 = Math.sin(progress * 26 + time * 1.6) * (2.5 + progress * 7);
        const wave2 = Math.cos(progress * 42 - time * 1.1) * (1.2 + progress * 3);
        const offset = wave1 + wave2;

        // Draw skyline reflection columns
        for (let i = 0; i < pillars.length; i++) {
          const p = pillars[i];
          if (progress > p.len) continue;
          const fade = Math.pow(1 - progress / p.len, 1.35) * 0.44 * glowBoost;
          const ripplePulse = 0.72 + 0.28 * Math.sin(progress * 55 + time * 2.1 + i);
          const alpha = Math.min(0.65, fade * ripplePulse);

          const px = p.x * w + offset * (0.6 + (i % 3) * 0.2);
          const pw = p.w * w * (1 + progress * 0.25);

          ctx.fillStyle = `rgba(${p.color[0]}, ${p.color[1]}, ${p.color[2]}, ${alpha.toFixed(3)})`;
          ctx.fillRect(px - pw / 2, y, pw, stripHeight + 0.5);
        }

        // Draw warm golden bridge streetlight streaks
        if (progress < 0.62) {
          for (let j = 0; j < bridgeLamps.length; j++) {
            const lx = bridgeLamps[j] * w + offset * 0.75;
            const lw = Math.max(2, w * 0.0055 * (1 + progress * 0.4));
            const fade = Math.pow(1 - progress / 0.62, 1.8) * 0.52;
            const flicker = 0.65 + 0.35 * Math.sin(progress * 70 - time * 2.8 + j * 1.7);
            ctx.fillStyle = `rgba(255, 224, 145, ${(fade * flicker).toFixed(3)})`;
            ctx.fillRect(lx - lw / 2, y, lw, stripHeight);
          }
        }

        // Subtle horizontal moonlight shimmer bands
        if (Math.sin(progress * 80 + time * 1.5) > 0.78) {
          const shimmerAlpha = (1 - progress) * 0.08;
          ctx.fillStyle = `rgba(145, 230, 255, ${shimmerAlpha.toFixed(3)})`;
          ctx.fillRect(0, y, w, 1);
        }
      }

      // Soft horizon shoreline glow blend
      const horizonGlow = ctx.createLinearGradient(0, 0, 0, h * 0.22);
      horizonGlow.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
      horizonGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, w, h * 0.22);

      // Deep bottom shadow vignette for clean contrast beneath bottom dock
      const bottomShadow = ctx.createLinearGradient(0, h * 0.55, 0, h);
      bottomShadow.addColorStop(0, 'rgba(1, 8, 30, 0)');
      bottomShadow.addColorStop(1, 'rgba(1, 6, 22, 0.92)');
      ctx.fillStyle = bottomShadow;
      ctx.fillRect(0, h * 0.55, w, h * 0.45);
    };

    const tick = () => {
      drawWater();
      if (ambientMotion && !prefersReducedMotion) {
        time += 0.028;
        animId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      window.removeEventListener('resize', resize);
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, [ambientMotion, glowIntensity]);

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* 1. Deep Futuristic Night Sky Gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #010618 0%, #03113a 22%, #05226a 44%, #0839a3 53%, #041545 56%, #01071f 100%)',
        }}
      />

      {/* 2. Starfield */}
      <div className="absolute inset-x-0 top-0 h-[44%]">
        {STARS.map((star, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-sky-100"
            style={{
              left: `${star.x}%`,
              top: `${star.y}%`,
              width: `${star.r * 2}px`,
              height: `${star.r * 2}px`,
              opacity: star.opacity,
              boxShadow: '0 0 6px rgba(186, 230, 253, 0.85)',
              animation: ambientMotion
                ? `twinkle ${3.2 + (idx % 4)}s ease-in-out ${star.delay}s infinite`
                : 'none',
            }}
          />
        ))}
      </div>

      {/* 3. Atmospheric Moonlit Clouds & Horizon Halo */}
      <div
        className="absolute inset-x-0 top-[20%] h-[34%] opacity-75"
        style={{
          background:
            'radial-gradient(ellipse 65% 45% at 78% 28%, rgba(56, 189, 248, 0.24) 0%, rgba(14, 72, 185, 0.14) 45%, transparent 75%), radial-gradient(ellipse 80% 40% at 35% 75%, rgba(0, 165, 255, 0.28) 0%, transparent 70%)',
        }}
      />

      {/* 4. Realistic Luminous Full Moon (Upper Right) */}
      <div className="absolute right-[7%] top-[16%] sm:right-[10%] sm:top-[15%]">
        <div
          className="relative h-14 w-14 rounded-full sm:h-20 sm:w-20"
          style={{
            background:
              'radial-gradient(circle at 38% 35%, #ffffff 0%, #eaf6ff 48%, #c7e5ff 78%, #9fd2ff 100%)',
            boxShadow:
              glowIntensity === 'high'
                ? '0 0 28px rgba(224, 244, 255, 0.92), 0 0 70px rgba(56, 189, 248, 0.65), 0 0 120px rgba(37, 99, 235, 0.4)'
                : '0 0 20px rgba(224, 244, 255, 0.8), 0 0 48px rgba(56, 189, 248, 0.45)',
          }}
        >
          {/* Subtle lunar maria/craters */}
          <span className="absolute left-[22%] top-[24%] h-3 w-3 rounded-full bg-sky-300/25 blur-[1px]" />
          <span className="absolute right-[24%] top-[36%] h-4 w-3.5 rounded-full bg-sky-300/20 blur-[1px]" />
          <span className="absolute bottom-[22%] left-[36%] h-2.5 w-3.5 rounded-full bg-sky-300/20 blur-[1px]" />
        </div>
      </div>

      {/* 5. Night Patrol Helicopter (Upper Left) */}
      <div
        className={`absolute left-[6%] top-[20%] sm:left-[9%] sm:top-[19%] ${
          ambientMotion ? 'animate-heli' : ''
        }`}
      >
        <svg
          viewBox="0 0 120 48"
          className="h-9 w-24 drop-shadow-[0_0_10px_rgba(56,189,248,0.55)] sm:h-11 sm:w-28"
          fill="none"
        >
          {/* Rotor blur disc */}
          <ellipse cx="52" cy="10" rx="44" ry="2.2" fill="url(#rotorGrad)" />
          <rect x="50.5" y="10" width="3" height="6" fill="#93c5fd" />
          {/* Tail boom */}
          <path d="M58 22 L106 19 L109 12 L113 12 L110 23 L60 28 Z" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="0.8" />
          {/* Fuselage */}
          <path
            d="M22 25 C22 17, 36 14, 52 15 C64 16, 68 22, 66 28 C64 33, 46 34, 30 32 C24 31, 22 29, 22 25 Z"
            fill="url(#heliBody)"
            stroke="#7dd3fc"
            strokeWidth="0.9"
          />
          {/* Cockpit glass */}
          <path
            d="M25 25 C26 19, 36 17, 45 18 L43 27 C34 28, 26 28, 25 25 Z"
            fill="#082f49"
            stroke="#38bdf8"
            strokeWidth="0.7"
          />
          {/* Skids */}
          <path d="M32 33 L30 39 M54 33 L56 39 M24 39 L62 39" stroke="#bae6fd" strokeWidth="1.4" strokeLinecap="round" />
          {/* Cockpit & tail lights */}
          <circle cx="24" cy="27" r="1.8" fill="#38bdf8" />
          <circle cx="111" cy="12" r="1.5" fill="#fbbf24" />
          <defs>
            <linearGradient id="rotorGrad" x1="8" y1="10" x2="96" y2="10" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
              <stop offset="50%" stopColor="#e0f2fe" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="heliBody" x1="22" y1="15" x2="64" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="55%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* 6. Metropolitan Skyline + Ferris Wheel + Bridge + Shoreline Trees */}
      <div className="absolute inset-x-0 top-[21%] h-[33%]">
        <svg
          viewBox="0 0 1000 340"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <defs>
            <linearGradient id="skylineGlow" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.45" />
              <stop offset="55%" stopColor="#1d4ed8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#020617" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="bldgBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0a2568" />
              <stop offset="100%" stopColor="#05133b" />
            </linearGradient>
            <linearGradient id="bldgFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0d3182" />
              <stop offset="55%" stopColor="#071d54" />
              <stop offset="100%" stopColor="#030d2e" />
            </linearGradient>
            <linearGradient id="spireTowerGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="30%" stopColor="#1d4ed8" />
              <stop offset="100%" stopColor="#04123b" />
            </linearGradient>
            <linearGradient id="bridgeDeckGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#93c5fd" />
              <stop offset="45%" stopColor="#1e40af" />
              <stop offset="100%" stopColor="#071642" />
            </linearGradient>
          </defs>

          {/* Horizon city bloom */}
          <rect x="0" y="95" width="1000" height="215" fill="url(#skylineGlow)" />

          {/* Glowing Ferris Wheel on Right Shoreline */}
          <g transform="translate(932, 232)">
            <g className={ambientMotion ? 'animate-ferris' : ''}>
              <circle cx="0" cy="0" r="46" stroke="#38bdf8" strokeWidth="2.4" fill="none" opacity="0.88" />
              <circle cx="0" cy="0" r="36" stroke="#a855f7" strokeWidth="1.5" fill="none" opacity="0.7" />
              <circle cx="0" cy="0" r="9" stroke="#7dd3fc" strokeWidth="2" fill="#0c4a6e" />
              {Array.from({ length: 12 }).map((_, i) => {
                const angle = (i * 30 * Math.PI) / 180;
                const x2 = Math.cos(angle) * 46;
                const y2 = Math.sin(angle) * 46;
                return (
                  <g key={i}>
                    <line x1="0" y1="0" x2={x2} y2={y2} stroke="#60a5fa" strokeWidth="1" opacity="0.7" />
                    <circle cx={x2} cy={y2} r="2.8" fill={i % 2 === 0 ? '#e0f2fe' : '#f472b6'} />
                  </g>
                );
              })}
            </g>
            {/* Support legs */}
            <line x1="0" y1="0" x2="-20" y2="56" stroke="#38bdf8" strokeWidth="2.5" opacity="0.8" />
            <line x1="0" y1="0" x2="20" y2="56" stroke="#38bdf8" strokeWidth="2.5" opacity="0.8" />
          </g>

          {/* Buildings */}
          {BUILDINGS.map((b, idx) => {
            const bx = b.x * 10;
            const bw = b.w * 10;
            const bh = (b.h / 100) * 265;
            const by = 288 - bh;
            const isFront = b.layer === 'front';
            const cols = Math.max(3, Math.floor(bw / 8));
            const rows = Math.max(6, Math.floor(bh / 8));
            const winColor =
              b.hue === 'white' ? '#e0f2fe' : b.hue === 'cyan' ? '#38bdf8' : '#60a5fa';

            return (
              <g key={idx}>
                {/* Spire if applicable */}
                {b.spire && (
                  <>
                    <line
                      x1={bx + bw / 2}
                      y1={by - 32}
                      x2={bx + bw / 2}
                      y2={by}
                      stroke="#7dd3fc"
                      strokeWidth={isFront ? 2 : 1.3}
                    />
                    <circle cx={bx + bw / 2} cy={by - 33} r="2" fill="#e0f2fe" />
                  </>
                )}

                {/* Stepped crown */}
                {b.stepped && (
                  <rect
                    x={bx + bw * 0.18}
                    y={by - 12}
                    width={bw * 0.64}
                    height={14}
                    fill={b.spire && isFront ? 'url(#spireTowerGrad)' : isFront ? 'url(#bldgFront)' : 'url(#bldgBack)'}
                    stroke="#38bdf8"
                    strokeOpacity="0.35"
                    strokeWidth="0.7"
                  />
                )}

                {/* Main tower body */}
                {b.slant === 'right' ? (
                  <polygon
                    points={`${bx},${by + 16} ${bx + bw},${by} ${bx + bw},288 ${bx},288`}
                    fill={isFront ? 'url(#bldgFront)' : 'url(#bldgBack)'}
                    stroke="#38bdf8"
                    strokeOpacity={isFront ? '0.42' : '0.18'}
                    strokeWidth="0.8"
                  />
                ) : (
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    fill={b.spire && b.h > 85 ? 'url(#spireTowerGrad)' : isFront ? 'url(#bldgFront)' : 'url(#bldgBack)'}
                    stroke="#38bdf8"
                    strokeOpacity={isFront ? '0.45' : '0.18'}
                    strokeWidth="0.8"
                  />
                )}

                {/* Neon vertical edge strip on tall foreground towers */}
                {isFront && b.h > 55 && (
                  <line
                    x1={bx + 2}
                    y1={by + 4}
                    x2={bx + 2}
                    y2={284}
                    stroke={winColor}
                    strokeWidth="1.2"
                    strokeOpacity="0.65"
                  />
                )}

                {/* Window light matrix */}
                {Array.from({ length: rows }).map((_, r) =>
                  Array.from({ length: cols }).map((__, c) => {
                    const hash = (b.seed * 31 + r * 17 + c * 13) % 11;
                    if (hash < (isFront ? 4 : 6)) return null;
                    const wx = bx + 4 + c * ((bw - 8) / cols);
                    const wy = by + 16 + r * ((bh - 22) / rows);
                    return (
                      <rect
                        key={`${r}-${c}`}
                        x={wx}
                        y={wy}
                        width={Math.max(2, (bw - 12) / cols - 2)}
                        height={3.2}
                        rx="0.5"
                        fill={hash === 9 ? '#ffffff' : winColor}
                        opacity={isFront ? 0.45 + (hash % 5) * 0.11 : 0.25 + (hash % 3) * 0.1}
                      />
                    );
                  })
                )}
              </g>
            );
          })}

          {/* Multi-Span Illuminated Highway Bridge */}
          <g>
            {/* Bridge Piers */}
            {[80, 210, 340, 470, 600, 730, 860, 960].map((px, i) => (
              <g key={i}>
                <rect x={px - 6} y="294" width="12" height="46" fill="#07194a" />
                <rect x={px - 2} y="295" width="4" height="45" fill="#1e40af" opacity="0.55" />
              </g>
            ))}

            {/* Arched Underside Spans */}
            <path
              d="M0 296 Q75 288 150 296 Q225 288 300 296 Q375 288 450 296 Q525 288 600 296 Q675 288 750 296 Q825 288 900 296 Q950 290 1000 296 L1000 286 L0 286 Z"
              fill="url(#bridgeDeckGrad)"
            />

            {/* Top Glowing Bridge Highway Rim */}
            <rect x="0" y="282" width="1000" height="7" fill="#bae6fd" opacity="0.92" />
            <rect x="0" y="284" width="1000" height="2.5" fill="#ffffff" />

            {/* Warm Golden Street Lamps Along Bridge */}
            {Array.from({ length: 24 }).map((_, i) => {
              const lx = 22 + i * 41.5;
              return (
                <g key={i}>
                  <line x1={lx} y1="274" x2={lx} y2="284" stroke="#93c5fd" strokeWidth="1" />
                  <circle cx={lx} cy="273" r="3.4" fill="#fde68a" opacity="0.35" />
                  <circle cx={lx} cy="273" r="1.6" fill="#fffbeb" />
                </g>
              );
            })}
          </g>

          {/* Left & Right Shoreline Lush Green Trees/Bushes */}
          <g>
            {[
              { cx: 18, cy: 296, rx: 18, ry: 28 },
              { cx: 48, cy: 292, rx: 20, ry: 32 },
              { cx: 82, cy: 298, rx: 17, ry: 26 },
              { cx: 118, cy: 295, rx: 19, ry: 29 },
              { cx: 152, cy: 300, rx: 15, ry: 22 },
              { cx: 182, cy: 304, rx: 13, ry: 18 },
              { cx: 824, cy: 302, rx: 14, ry: 20 },
              { cx: 858, cy: 297, rx: 18, ry: 27 },
              { cx: 898, cy: 293, rx: 20, ry: 31 },
              { cx: 938, cy: 296, rx: 19, ry: 29 },
              { cx: 978, cy: 292, rx: 21, ry: 32 },
            ].map((t, i) => (
              <g key={i}>
                <ellipse cx={t.cx} cy={t.cy} rx={t.rx} ry={t.ry} fill="#0b4624" />
                <ellipse cx={t.cx - 2} cy={t.cy - 4} rx={t.rx * 0.78} ry={t.ry * 0.78} fill="#15803d" opacity="0.92" />
                <ellipse cx={t.cx + 2} cy={t.cy - 9} rx={t.rx * 0.48} ry={t.ry * 0.48} fill="#4ade80" opacity="0.52" />
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* 7. Animated Realistic Water Surface & Reflections */}
      <div className="absolute inset-x-0 top-[52.5%] bottom-0">
        <canvas ref={waterCanvasRef} className="h-full w-full" />
      </div>

      {/* 8. Foreground Corner Foliage Framing (matching reference image) */}
      <svg
        viewBox="0 0 180 120"
        className="absolute bottom-[9%] left-0 h-22 w-28 opacity-95 sm:h-26 sm:w-36"
        aria-hidden="true"
      >
        <circle cx="18" cy="96" r="38" fill="#073d1e" />
        <circle cx="56" cy="105" r="30" fill="#15803d" />
        <circle cx="14" cy="74" r="24" fill="#16a34a" opacity="0.9" />
        <circle cx="46" cy="84" r="20" fill="#22c55e" opacity="0.78" />
        <circle cx="68" cy="96" r="14" fill="#4ade80" opacity="0.55" />
      </svg>

      <svg
        viewBox="0 0 180 120"
        className="absolute right-0 bottom-[9%] h-22 w-28 opacity-95 sm:h-26 sm:w-36"
        aria-hidden="true"
      >
        <circle cx="162" cy="96" r="38" fill="#073d1e" />
        <circle cx="124" cy="105" r="30" fill="#15803d" />
        <circle cx="166" cy="74" r="24" fill="#16a34a" opacity="0.9" />
        <circle cx="134" cy="84" r="20" fill="#22c55e" opacity="0.78" />
        <circle cx="112" cy="96" r="14" fill="#4ade80" opacity="0.55" />
      </svg>
    </div>
  );
};
