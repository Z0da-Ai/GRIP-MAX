import React from 'react';
import { motion } from 'motion/react';
import { GripoMood } from '../types/grip';

export type OrbAccent = 'neutral' | 'cyan' | 'blue' | 'green' | 'orange' | 'yellow';

interface GripoMascotProps {
  mood?: GripoMood;
  size?: number;
  className?: string;
  animate?: boolean;
  /** See-through frosted-glass mode for the all-day floating screen companion */
  translucent?: boolean;
  /** 'circle' (default floating/header companion) or 'pill' (Live center talking squircle) */
  shape?: 'circle' | 'pill';
  /** Dynamic contextual color: gleaming silver-chrome pearl standalone, or vibrant blue/green/orange/yellow matching active tab */
  accent?: OrbAccent;
}

interface OrbPalette {
  surface: string;
  translucentSurface: string;
  coreMist: string;
  secondaryMist: string;
  rimBorder: string;
  shadow: string;
  outerGlow: string;
}

/**
 * Grip's Radiant Living Pearl Bubble (pure, glossy, vibrant & full of life):
 * - 'neutral' (Standalone floating on screen): Gleaming Silver-Chrome Pearl (luminous, sleek, never purple)
 * - 'blue'    (Tasks & Calendar): Electric Vivid Royal Blue
 * - 'green'   (Budget): Lush Alive Emerald Green
 * - 'orange'  (Momentum / الهمة): Blazing Fiery Sunset Orange
 * - 'yellow'  (Ideas / الأفكار): Radiant Warm Solar Yellow
 */
const ORB_PALETTES: Record<OrbAccent, OrbPalette> = {
  neutral: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #E2E8F0 38%, #94A3B8 74%, #475569 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.88) 0%, rgba(226,232,240,0.68) 42%, rgba(148,163,184,0.58) 76%, rgba(71,85,105,0.68) 100%)',
    coreMist: '#E2E8F0',
    secondaryMist: '#64748B',
    rimBorder: 'rgba(255, 255, 255, 0.72)',
    shadow: 'rgba(148, 163, 184, 0.42)',
    outerGlow: 'rgba(203, 213, 225, 0.30)',
  },
  cyan: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #67E8F9 34%, #06B6D4 72%, #0E7490 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.88) 0%, rgba(103,232,249,0.72) 38%, rgba(6,182,212,0.70) 74%, rgba(14,116,144,0.76) 100%)',
    coreMist: '#22D3EE',
    secondaryMist: '#0891B2',
    rimBorder: 'rgba(165, 243, 252, 0.85)',
    shadow: 'rgba(6, 182, 212, 0.56)',
    outerGlow: 'rgba(34, 211, 238, 0.42)',
  },
  blue: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #7CC4FF 34%, #2563FF 72%, #1E3A8A 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.88) 0%, rgba(124,196,255,0.72) 38%, rgba(37,99,255,0.70) 74%, rgba(30,58,138,0.76) 100%)',
    coreMist: '#38BDF8',
    secondaryMist: '#2563FF',
    rimBorder: 'rgba(191, 219, 254, 0.85)',
    shadow: 'rgba(37, 99, 255, 0.56)',
    outerGlow: 'rgba(56, 189, 248, 0.42)',
  },
  green: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #6EFFB0 34%, #00D86B 72%, #008A44 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.88) 0%, rgba(110,255,176,0.72) 38%, rgba(0,216,107,0.70) 74%, rgba(0,138,68,0.76) 100%)',
    coreMist: '#1EFF8E',
    secondaryMist: '#00C853',
    rimBorder: 'rgba(167, 243, 208, 0.85)',
    shadow: 'rgba(0, 216, 107, 0.54)',
    outerGlow: 'rgba(30, 255, 142, 0.40)',
  },
  orange: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #FFB067 32%, #FF5500 70%, #C22B00 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.88) 0%, rgba(255,176,103,0.74) 36%, rgba(255,85,0,0.72) 72%, rgba(194,43,0,0.78) 100%)',
    coreMist: '#FF8A2B',
    secondaryMist: '#FF3D00',
    rimBorder: 'rgba(254, 215, 170, 0.85)',
    shadow: 'rgba(255, 85, 0, 0.58)',
    outerGlow: 'rgba(255, 123, 41, 0.44)',
  },
  yellow: {
    surface:
      'radial-gradient(115% 115% at 32% 18%, #FFFFFF 0%, #FFF07C 32%, #FFCC00 70%, #E08200 100%)',
    translucentSurface:
      'radial-gradient(115% 115% at 32% 18%, rgba(255,255,255,0.90) 0%, rgba(255,240,124,0.76) 36%, rgba(255,204,0,0.74) 72%, rgba(224,130,0,0.78) 100%)',
    coreMist: '#FFE033',
    secondaryMist: '#FFA000',
    rimBorder: 'rgba(254, 243, 199, 0.90)',
    shadow: 'rgba(255, 204, 0, 0.56)',
    outerGlow: 'rgba(255, 224, 51, 0.44)',
  },
};

export const GripoMascot: React.FC<GripoMascotProps> = ({
  mood = 'happy',
  size = 64,
  className = '',
  animate = true,
  translucent = false,
  shape = 'circle',
  accent = 'neutral',
}) => {
  const palette = ORB_PALETTES[accent] || ORB_PALETTES.neutral;
  const isListening = mood === 'listening';
  const isReading = mood === 'reading';
  const isSleeping = mood === 'sleeping';
  const isPill = shape === 'pill';

  const width = isPill ? Math.round(size * 1.72) : size;
  const height = size;
  const blurRadius = Math.max(8, Math.round(size * 0.24));

  return (
    <motion.div
      whileHover={animate && size >= 44 ? { scale: 1.06 } : undefined}
      whileTap={animate && size >= 44 ? { scale: 0.93 } : undefined}
      transition={{ type: 'spring', stiffness: 360, damping: 24 }}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${className}`}
      style={{ width, height }}
      aria-hidden="true"
    >
      {/* Pure Vibrant Living Pearl Bubble */}
      <motion.div
        className="relative w-full h-full overflow-hidden flex items-center justify-center transition-[background,box-shadow,border-color] duration-500"
        style={{
          borderRadius: isPill ? `${Math.round(height / 2)}px` : '9999px',
          background: translucent ? palette.translucentSurface : palette.surface,
          backdropFilter: translucent ? 'blur(14px) saturate(160%)' : undefined,
          WebkitBackdropFilter: translucent ? 'blur(14px) saturate(160%)' : undefined,
          border: `1.5px solid ${palette.rimBorder}`,
          boxShadow: `
            inset 0 2px ${Math.max(5, Math.round(size * 0.16))}px rgba(255, 255, 255, 0.95),
            inset 0 -4px ${Math.max(6, Math.round(size * 0.22))}px ${palette.shadow},
            0 ${Math.max(5, Math.round(size * 0.14))}px ${Math.max(16, Math.round(size * 0.42))}px ${palette.shadow},
            0 0 ${Math.max(12, Math.round(size * 0.36))}px ${palette.outerGlow}
          `,
        }}
        animate={
          animate
            ? {
                scale: isListening
                  ? [1, 1.07, 0.97, 1.05, 1]
                  : isReading
                    ? [1, 1.035, 1]
                    : isSleeping
                      ? [1, 0.99, 1]
                      : [1, 1.025, 1],
              }
            : {}
        }
        transition={{
          duration: isListening ? 1.45 : isReading ? 2.0 : isSleeping ? 5.2 : 3.8,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      >
        {/* Radiant Drifting Inner Plasma Glow */}
        <motion.span
          className="absolute pointer-events-none rounded-full transition-[background] duration-500"
          style={{
            width: '122%',
            height: '86%',
            bottom: '-26%',
            left: '-11%',
            background: `radial-gradient(ellipse at 50% 56%, ${palette.coreMist} 0%, ${palette.secondaryMist} 54%, transparent 82%)`,
            filter: `blur(${blurRadius}px)`,
            opacity: translucent ? 0.78 : 0.96,
          }}
          animate={
            animate
              ? {
                  x: isListening ? ['-14%', '16%', '-10%', '0%'] : ['-7%', '8%', '-7%'],
                  y: isListening ? ['6%', '-14%', '4%', '6%'] : ['0%', '-7%', '0%'],
                  scale: isListening ? [1, 1.2, 0.94, 1.14, 1] : [1, 1.08, 1],
                }
              : {}
          }
          transition={{
            duration: isListening ? 1.8 : 5.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />

        {/* Delicate Voice Ripple Ring when Actively Listening */}
        {isListening && (
          <motion.span
            className="absolute inset-[16%] rounded-full border-2 border-white/75 pointer-events-none"
            animate={{ scale: [0.82, 1.28], opacity: [0.85, 0] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
          />
        )}

        {/* Crisp Glass Specular Top Crescent */}
        <span
          className="absolute inset-x-[12%] top-[5%] h-[40%] rounded-full pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.24) 62%, rgba(255,255,255,0) 100%)',
          }}
        />
      </motion.div>
    </motion.div>
  );
};
