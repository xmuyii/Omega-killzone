import React, { useEffect, useState } from 'react';
import { KillEvent } from '../types/game';
import { Skull, Crosshair, HeartPulse } from 'lucide-react';

interface KillBannerProps {
  lastKill: KillEvent | null;
  localPlayerId: string;
}

const CSS = `
@keyframes kb-in { 0% { transform: translateX(-50%) translateY(-14px) scale(1.15); opacity: 0; } 100% { transform: translateX(-50%) translateY(0) scale(1); opacity: 1; } }
@keyframes kb-out { to { transform: translateX(-50%) translateY(-10px); opacity: 0; } }
@keyframes kb-slash { 0% { transform: scaleX(0); } 100% { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .kb-anim, .kb-anim * { animation: none !important; } }
`;

/** Shows the local player's own eliminations with the points and XP they actually earned. */
export const KillBanner: React.FC<KillBannerProps> = ({ lastKill, localPlayerId }) => {
  const [activeKill, setActiveKill] = useState<KillEvent | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!lastKill || lastKill.killerId !== localPlayerId) return;
    setActiveKill(lastKill);
    setLeaving(false);
    const hold = lastKill.isHeadshot || lastKill.isClutch ? 2700 : 2100;
    const tLeave = setTimeout(() => setLeaving(true), hold - 280);
    const tClear = setTimeout(() => setActiveKill(null), hold);
    return () => {
      clearTimeout(tLeave);
      clearTimeout(tClear);
    };
  }, [lastKill, localPlayerId]);

  if (!activeKill) return null;

  const isHeadshot = Boolean(activeKill.isHeadshot);
  const isClutch = Boolean(activeKill.isClutch);
  const pts = activeKill.scoreAwarded ?? 25;
  const xp = activeKill.xpAwarded ?? (12 + (isHeadshot ? 10 : 0) + (isClutch ? 25 : 0));

  const accentBorder = isHeadshot
    ? 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.5)]'
    : isClutch
    ? 'border-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.45)]'
    : 'border-red-500/80 shadow-[0_0_25px_rgba(239,68,68,0.45)]';

  const iconBg = isHeadshot ? 'bg-amber-500 text-slate-950' : isClutch ? 'bg-emerald-500 text-slate-950' : 'bg-red-600 text-white';

  return (
    <>
      <style>{CSS}</style>
      <div
        className="kb-anim fixed top-20 left-1/2 z-40 pointer-events-none select-none"
        style={{
          animation: leaving ? 'kb-out 0.28s ease-in forwards' : 'kb-in 0.24s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        }}
      >
        <div className={`relative bg-slate-950/92 border ${accentBorder} rounded-xl px-4 py-2 backdrop-blur-md flex items-center gap-3 text-white font-mono overflow-hidden`}>
          <div
            className="absolute inset-x-0 bottom-0 h-0.5 origin-left"
            style={{
              background: isHeadshot
                ? 'linear-gradient(90deg, #fbbf24, #f97316, transparent)'
                : isClutch
                ? 'linear-gradient(90deg, #34d399, #38bdf8, transparent)'
                : 'linear-gradient(90deg, #ef4444, #f59e0b, transparent)',
              animation: 'kb-slash 0.35s ease-out forwards',
            }}
          />

          <div className={`w-8 h-8 rounded-lg ${iconBg} flex items-center justify-center shadow-md shrink-0`}>
            {isHeadshot ? <Crosshair className="w-4 h-4" /> : isClutch ? <HeartPulse className="w-4 h-4" /> : <Skull className="w-4 h-4" />}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-black">
              <span className={isHeadshot ? 'text-amber-300' : isClutch ? 'text-emerald-300' : 'text-red-300'}>
                {isHeadshot ? 'HEADSHOT ELIMINATION' : isClutch ? 'CLUTCH SURVIVAL' : 'ENEMY ELIMINATED'}
              </span>
              {isHeadshot && isClutch && (
                <span className="px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[9px]">
                  CLUTCH
                </span>
              )}
              {typeof activeKill.distance === 'number' && activeKill.distance > 0 && (
                <span className="text-slate-400 font-normal">• {Math.round(activeKill.distance / 20)}m</span>
              )}
            </div>

            <div className="text-sm font-black tracking-wide text-white flex items-center gap-2 flex-wrap">
              <span className="truncate max-w-[160px]">{activeKill.victimName}</span>
              <span className="text-amber-400 text-xs font-bold">+{pts} PTS</span>
              <span className="text-sky-300 text-xs font-bold">+{xp} XP</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
