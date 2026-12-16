import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { sounds } from '../game/audio';
import * as juiceAudio from '../game/juiceAudio';
import { getCosmeticDef } from '../game/loadoutData';
import {
  MAX_LEVEL,
  applyXp,
  levelProgress,
  rankForLevel,
  type XpLine,
} from '../game/progression';
import { getSkinSwatch } from '../game/visuals';
import { RankInsignia } from './RankInsignia';

export interface PostMatchProgressionProps {
  /** Total XP before this match */
  xpBefore: number;
  /** XP earned this match */
  xpGained: number;
  /** Itemised XP breakdown lines */
  breakdown: XpLine[];
  /** Optional store cosmetic IDs unlocked by this match */
  unlockedCosmetics?: string[];
  /** Optional quest IDs completed during this match */
  questsCompleted?: string[];
  onContinue?: () => void;
  className?: string;
}

const CSS = `
@keyframes pm-line { from { transform: translateX(-18px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes pm-pop { 0% { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.15); opacity: 1; } 100% { transform: scale(1); } }
@keyframes pm-banner { 0% { transform: scale(0.6); opacity: 0; letter-spacing: 0.45em; } 100% { transform: scale(1); opacity: 1; letter-spacing: 0.08em; } }
@keyframes pm-flash { 0% { opacity: 0.85; } 100% { opacity: 0; } }
@keyframes pm-weave { to { background-position-x: 52px; } }
@keyframes pm-rays { to { transform: translate(-50%, -50%) rotate(360deg); } }
@keyframes pm-card { from { transform: translateY(14px) scale(0.94); opacity: 0; } to { transform: none; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .pm-anim, .pm-anim * { animation: none !important; transition: none !important; } }
`;

export const PostMatchProgression: React.FC<PostMatchProgressionProps> = ({
  xpBefore,
  xpGained,
  breakdown,
  unlockedCosmetics = [],
  questsCompleted = [],
  onContinue,
  className = '',
}) => {
  const res = useMemo(() => applyXp(xpBefore, xpGained), [xpBefore, xpGained]);

  const [t, setT] = useState(0);
  const [done, setDone] = useState(false);
  const [levelPulse, setLevelPulse] = useState(0);
  const [showRankModal, setShowRankModal] = useState(false);

  const skipRef = useRef(false);
  const lastLevelRef = useRef<number>(res.levelBefore);
  const unlockPlayedRef = useRef(false);

  useEffect(() => {
    skipRef.current = false;
    unlockPlayedRef.current = false;
    lastLevelRef.current = res.levelBefore;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || res.xpAfter <= res.xpBefore) {
      setT(1);
      setDone(true);
      if (res.rankedUp) {
        setShowRankModal(true);
        juiceAudio.playRankUp();
      }
      if (res.newUnlocks.length > 0 || unlockedCosmetics.length > 0) {
        sounds.playUnlock();
      }
      return;
    }

    setT(0);
    setDone(false);
    let raf = 0;
    const delay = 420;
    const dur = Math.min(3200, 1300 + xpGained * 3);
    const t0 = performance.now();

    const step = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - t0 - delay) / dur));
      if (p >= 1 || skipRef.current) {
        setT(1);
        setDone(true);
        return;
      }
      setT(1 - Math.pow(1 - p, 3));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [res, xpGained, unlockedCosmetics.length]);

  const xpNow = res.xpBefore + (res.xpAfter - res.xpBefore) * t;
  const lp = levelProgress(xpNow);
  const shownRank = rankForLevel(lp.level);

  useEffect(() => {
    if (lp.level > lastLevelRef.current) {
      sounds.playLevelUp();
      setLevelPulse((n) => n + 1);
      lastLevelRef.current = lp.level;
    }
  }, [lp.level]);

  useEffect(() => {
    if (!done) return;
    if ((res.newUnlocks.length > 0 || unlockedCosmetics.length > 0) && !unlockPlayedRef.current) {
      unlockPlayedRef.current = true;
      sounds.playUnlock();
    }
    if (res.rankedUp) {
      setShowRankModal(true);
      juiceAudio.playRankUp();
    }
  }, [done, res.newUnlocks.length, res.rankedUp, unlockedCosmetics.length]);

  const hasVariantUnlocks = res.newUnlocks.length > 0;
  const hasCosmeticUnlocks = unlockedCosmetics.length > 0;

  return (
    <div
      className={`pm-anim bg-slate-900/65 border border-slate-800 rounded-xl p-4 sm:p-5 font-mono ${className}`}
      onClick={() => {
        skipRef.current = true;
      }}
    >
      <style>{CSS}</style>

      {/* Rank insignia + animated XP progress bar */}
      <div className="flex items-center gap-4">
        <div
          key={levelPulse}
          style={levelPulse > 0 ? { animation: 'pm-pop 0.45s cubic-bezier(0.16, 1, 0.3, 1)' } : undefined}
        >
          <RankInsignia tier={shownRank.id} size={72} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <div className="truncate">
              <span className="text-base font-black uppercase" style={{ color: shownRank.color }}>
                {shownRank.name}
              </span>
              <span className="text-[11px] text-slate-400 ml-2">
                {shownRank.english} · {shownRank.oduName}
              </span>
            </div>
            <span className="text-sm font-black text-white tabular-nums shrink-0">
              LV {lp.level}
            </span>
          </div>

          <div className="relative h-3 bg-slate-950 rounded-full overflow-hidden mt-2 border border-slate-800">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${lp.frac * 100}%`,
                background: `linear-gradient(90deg, ${shownRank.color}, #fbbf24)`,
              }}
            />
            {!done && (
              <div
                className="absolute inset-0 opacity-25 pointer-events-none"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(120deg, transparent 0 14px, rgba(255,255,255,0.45) 14px 26px, transparent 26px 52px)',
                  animation: 'pm-weave 0.8s linear infinite',
                }}
              />
            )}
          </div>

          <div className="flex justify-between text-[11px] text-slate-400 mt-1.5 tabular-nums">
            <span>
              {lp.level >= MAX_LEVEL
                ? 'MAX LEVEL REACHED'
                : `${Math.floor(lp.into).toLocaleString()} / ${lp.needed.toLocaleString()} XP`}
            </span>
            <span className="text-sky-300 font-bold">
              +{Math.round(xpGained * t).toLocaleString()} XP
            </span>
          </div>
        </div>
      </div>

      {/* Itemised XP breakdown */}
      {breakdown.length > 0 && (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[11px]">
          {breakdown.map((line, i) => (
            <div
              key={line.id}
              className="flex justify-between items-baseline border-b border-slate-800/70 py-1 opacity-0"
              style={{
                animation: 'pm-line 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                animationDelay: `${260 + i * 95}ms`,
              }}
              onAnimationStart={() => {
                if (i < 10) sounds.playXpTick(i);
              }}
            >
              <span className="text-slate-300 truncate pr-2">
                {line.label}
                {line.yoruba && (
                  <span className="text-amber-400/75 italic ml-1.5 text-[10px]">{line.yoruba}</span>
                )}
              </span>
              <span className="text-sky-300 font-bold tabular-nums shrink-0">
                +{line.amount}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Unlocks & completed missions reveal */}
      {done && (hasVariantUnlocks || hasCosmeticUnlocks || questsCompleted.length > 0) && (
        <div
          className="mt-4 pt-3 border-t border-slate-800/80 space-y-2.5"
          style={{ animation: 'pm-card 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
        >
          {hasVariantUnlocks && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {res.newUnlocks.map((skin) => {
                const swatch = getSkinSwatch(skin.id);
                return (
                  <div
                    key={skin.id}
                    className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-950/80 border border-amber-500/40"
                  >
                    <div className="flex items-center -space-x-1.5 shrink-0">
                      {swatch.map((col, idx) => (
                        <span
                          key={idx}
                          className="w-4 h-4 rounded-full border border-slate-950"
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">{skin.name}</div>
                      <div className="text-[10px] text-amber-400">
                        {skin.yoruba || 'Skin Variant'} · Level {skin.minLevel} Unlock
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(hasCosmeticUnlocks || questsCompleted.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
              {unlockedCosmetics.map((id) => (
                <span key={id} className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  Unlocked: {getCosmeticDef(id)?.name ?? id}
                </span>
              ))}
              {questsCompleted.length > 0 && (
                <span className="text-emerald-300 font-semibold">
                  {questsCompleted.length} mission{questsCompleted.length > 1 ? 's' : ''} ready to claim
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {onContinue && (
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContinue();
            }}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            Continue
          </button>
        </div>
      )}

      {/* Full-screen rank promotion celebration */}
      {showRankModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex flex-col items-center justify-center text-center px-6 font-mono"
          onClick={(e) => {
            e.stopPropagation();
            setShowRankModal(false);
          }}
        >
          <div
            className="fixed inset-0 bg-amber-400/20 pointer-events-none"
            style={{ animation: 'pm-flash 0.7s ease-out forwards' }}
          />
          <div className="relative flex items-center justify-center">
            <div
              className="absolute left-1/2 top-1/2 w-[420px] h-[420px] rounded-full opacity-40 pointer-events-none"
              style={{
                background: `conic-gradient(from 0deg, transparent, ${res.rankAfter.color}, transparent, ${res.rankAfter.color}, transparent, ${res.rankAfter.color}, transparent)`,
                animation: 'pm-rays 12s linear infinite',
                filter: 'blur(18px)',
              }}
            />
            <div style={{ animation: 'pm-pop 0.75s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}>
              <RankInsignia tier={res.rankAfter.id} size={184} />
            </div>
          </div>

          <div
            className="mt-8 relative z-10"
            style={{ animation: 'pm-card 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
          >
            <div className="text-xs tracking-[0.35em] text-amber-400 font-bold uppercase">
              Ìgbéga · Promotion
            </div>
            <h2
              className="text-3xl sm:text-5xl font-black italic uppercase mt-2"
              style={{
                color: res.rankAfter.color,
                textShadow: `0 0 28px ${res.rankAfter.glow}`,
                animation: 'pm-banner 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              }}
            >
              {res.rankAfter.name}
            </h2>
            <div className="text-sm text-slate-300 mt-1.5 tracking-wide">
              {res.rankAfter.english} · {res.rankAfter.oduName}
            </div>
            <p className="text-xs text-slate-400 mt-3 max-w-sm mx-auto italic">
              {res.rankAfter.blurb}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowRankModal(false);
              }}
              className="mt-6 min-h-[44px] px-8 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
