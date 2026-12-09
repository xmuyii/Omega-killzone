import React from 'react';
import { RankTierId } from '../types/game';
import { getRankTier } from '../game/loadoutData';

/** Odù glyph: two columns of four marks. '1' = single bar, '2' = double bar. */
export const OduGlyph: React.FC<{ pattern: string; size?: number; color?: string; glow?: string; className?: string }> = ({
  pattern,
  size = 40,
  color = '#d9b26a',
  glow,
  className,
}) => {
  const cols = [16, 44];
  return (
    <svg
      viewBox="0 0 60 70"
      width={size}
      height={(size * 70) / 60}
      className={className}
      style={glow ? { filter: `drop-shadow(0 0 4px ${glow})` } : undefined}
      aria-hidden
    >
      {pattern.split('').map((c, i) => {
        const y = 8 + i * 16;
        return cols.map((cx) =>
          c === '1' ? (
            <rect key={`${i}-${cx}`} x={cx - 9} y={y} width={18} height={6} rx={3} fill={color} />
          ) : (
            <g key={`${i}-${cx}`}>
              <rect x={cx - 9} y={y} width={7.5} height={6} rx={3} fill={color} />
              <rect x={cx + 1.5} y={y} width={7.5} height={6} rx={3} fill={color} />
            </g>
          )
        );
      })}
    </svg>
  );
};

export const RankInsignia: React.FC<{ tier: RankTierId; size?: number; className?: string }> = ({ tier, size = 56, className = '' }) => {
  const t = getRankTier(tier);
  return (
    <div
      className={`rounded-full border-2 flex items-center justify-center shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: t.color,
        boxShadow: `0 0 ${Math.round(size / 4)}px ${t.glow}, inset 0 0 ${Math.round(size / 6)}px ${t.color}33`,
        background: `radial-gradient(circle at 50% 35%, ${t.color}33, #05070f 72%)`,
      }}
      title={`${t.name} — ${t.english} · ${t.oduName}`}
    >
      <OduGlyph pattern={t.oduPattern} size={size * 0.46} color={t.color} />
    </div>
  );
};
