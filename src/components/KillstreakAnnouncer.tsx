import React, { useEffect, useState, useRef } from 'react';
import { StreakEvent } from '../types/game';
import { sounds } from '../game/audio';
import { streakXp } from '../game/progression';
import {
  Skull,
  Flame,
  Zap,
  Crown,
  ShieldAlert,
  Swords,
  Trophy,
  Crosshair,
  HeartPulse,
  Sparkles,
} from 'lucide-react';

interface KillstreakAnnouncerProps {
  streak: StreakEvent | null;
  localPlayerId: string;
}

interface TierStyle {
  color: string;
  bg: string;
  border: string;
  shadow: string;
  iconBg: string;
  iconBorder: string;
  iconColor: string;
  accentText: string;
  titleColor: string;
  holdMs: number;
}

const TIERS: Record<string, TierStyle> = {
  headshot: {
    color: '#fbbf24',
    bg: 'bg-amber-950/92',
    border: 'border-amber-400',
    shadow: 'shadow-[0_0_28px_rgba(251,191,36,0.5)]',
    iconBg: 'bg-amber-500',
    iconBorder: 'border-amber-200',
    iconColor: 'text-slate-950',
    accentText: 'text-amber-300',
    titleColor: 'text-amber-200',
    holdMs: 2100,
  },
  clutch: {
    color: '#34d399',
    bg: 'bg-emerald-950/92',
    border: 'border-emerald-400',
    shadow: 'shadow-[0_0_32px_rgba(52,211,153,0.55)]',
    iconBg: 'bg-emerald-600',
    iconBorder: 'border-emerald-200',
    iconColor: 'text-emerald-50',
    accentText: 'text-emerald-300',
    titleColor: 'text-emerald-200',
    holdMs: 2400,
  },
  double_kill: {
    color: '#f59e0b',
    bg: 'bg-amber-950/90',
    border: 'border-amber-400',
    shadow: 'shadow-[0_0_30px_rgba(245,158,11,0.5)]',
    iconBg: 'bg-amber-600',
    iconBorder: 'border-amber-300',
    iconColor: 'text-amber-100',
    accentText: 'text-amber-400',
    titleColor: 'text-amber-300',
    holdMs: 2400,
  },
  triple_kill: {
    color: '#f97316',
    bg: 'bg-orange-950/90',
    border: 'border-orange-500',
    shadow: 'shadow-[0_0_35px_rgba(249,115,22,0.6)]',
    iconBg: 'bg-orange-600',
    iconBorder: 'border-orange-300',
    iconColor: 'text-orange-100',
    accentText: 'text-orange-400',
    titleColor: 'text-orange-300',
    holdMs: 2500,
  },
  killing_spree: {
    color: '#f97316',
    bg: 'bg-orange-950/90',
    border: 'border-orange-500',
    shadow: 'shadow-[0_0_35px_rgba(249,115,22,0.6)]',
    iconBg: 'bg-orange-600',
    iconBorder: 'border-orange-300',
    iconColor: 'text-orange-100',
    accentText: 'text-orange-400',
    titleColor: 'text-orange-300',
    holdMs: 2500,
  },
  quad_kill: {
    color: '#ef4444',
    bg: 'bg-red-950/95',
    border: 'border-red-500',
    shadow: 'shadow-[0_0_40px_rgba(239,68,68,0.7)]',
    iconBg: 'bg-red-600',
    iconBorder: 'border-red-300',
    iconColor: 'text-red-100',
    accentText: 'text-red-400',
    titleColor: 'text-red-400',
    holdMs: 2700,
  },
  rampage: {
    color: '#ef4444',
    bg: 'bg-red-950/95',
    border: 'border-red-500',
    shadow: 'shadow-[0_0_40px_rgba(239,68,68,0.7)]',
    iconBg: 'bg-red-600',
    iconBorder: 'border-red-300',
    iconColor: 'text-red-100',
    accentText: 'text-red-400',
    titleColor: 'text-red-400',
    holdMs: 2700,
  },
  dominating: {
    color: '#fb923c',
    bg: 'bg-red-950/95',
    border: 'border-amber-500',
    shadow: 'shadow-[0_0_40px_rgba(251,146,60,0.7)]',
    iconBg: 'bg-amber-600',
    iconBorder: 'border-amber-200',
    iconColor: 'text-amber-50',
    accentText: 'text-amber-300',
    titleColor: 'text-amber-200',
    holdMs: 2700,
  },
  mega_kill: {
    color: '#a855f7',
    bg: 'bg-purple-950/95',
    border: 'border-purple-400',
    shadow: 'shadow-[0_0_45px_rgba(168,85,247,0.8)]',
    iconBg: 'bg-purple-600',
    iconBorder: 'border-purple-300',
    iconColor: 'text-purple-100',
    accentText: 'text-purple-300',
    titleColor: 'text-purple-200',
    holdMs: 2900,
  },
  unstoppable: {
    color: '#a855f7',
    bg: 'bg-purple-950/95',
    border: 'border-purple-400',
    shadow: 'shadow-[0_0_45px_rgba(168,85,247,0.8)]',
    iconBg: 'bg-purple-600',
    iconBorder: 'border-purple-300',
    iconColor: 'text-purple-100',
    accentText: 'text-purple-300',
    titleColor: 'text-purple-200',
    holdMs: 2900,
  },
  godlike: {
    color: '#c084fc',
    bg: 'bg-purple-950/95',
    border: 'border-fuchsia-400',
    shadow: 'shadow-[0_0_50px_rgba(192,132,252,0.85)]',
    iconBg: 'bg-fuchsia-600',
    iconBorder: 'border-fuchsia-200',
    iconColor: 'text-fuchsia-50',
    accentText: 'text-fuchsia-300',
    titleColor: 'text-fuchsia-200',
    holdMs: 3000,
  },
  shutdown: {
    color: '#06b6d4',
    bg: 'bg-cyan-950/95',
    border: 'border-cyan-400',
    shadow: 'shadow-[0_0_35px_rgba(6,182,212,0.6)]',
    iconBg: 'bg-cyan-600',
    iconBorder: 'border-cyan-200',
    iconColor: 'text-cyan-100',
    accentText: 'text-cyan-400',
    titleColor: 'text-cyan-300',
    holdMs: 2600,
  },
  first_blood: {
    color: '#e11d48',
    bg: 'bg-rose-950/90',
    border: 'border-rose-500',
    shadow: 'shadow-[0_0_30px_rgba(244,63,94,0.5)]',
    iconBg: 'bg-rose-600',
    iconBorder: 'border-rose-300',
    iconColor: 'text-rose-100',
    accentText: 'text-rose-400',
    titleColor: 'text-rose-300',
    holdMs: 2500,
  },
};

function getTierTheme(type: string): TierStyle {
  return TIERS[type] || TIERS.first_blood;
}

function StreakIcon({ type, colorClass }: { type: string; colorClass: string }) {
  switch (type) {
    case 'headshot':
      return <Crosshair className={`w-6 h-6 ${colorClass}`} />;
    case 'clutch':
      return <HeartPulse className={`w-6 h-6 ${colorClass} animate-pulse`} />;
    case 'double_kill':
      return <Swords className={`w-6 h-6 ${colorClass}`} />;
    case 'triple_kill':
    case 'killing_spree':
      return <Flame className={`w-6 h-6 ${colorClass} animate-bounce`} />;
    case 'quad_kill':
    case 'rampage':
    case 'dominating':
      return <Zap className={`w-6 h-6 ${colorClass} animate-pulse`} />;
    case 'mega_kill':
    case 'unstoppable':
    case 'godlike':
      return <Crown className={`w-6 h-6 ${colorClass} animate-pulse`} />;
    case 'shutdown':
      return <ShieldAlert className={`w-6 h-6 ${colorClass}`} />;
    case 'first_blood':
      return <Sparkles className={`w-6 h-6 ${colorClass}`} />;
    default:
      return <Skull className={`w-6 h-6 ${colorClass}`} />;
  }
}

export const KillstreakAnnouncer: React.FC<KillstreakAnnouncerProps> = ({ streak, localPlayerId }) => {
  const [currentStreak, setCurrentStreak] = useState<StreakEvent | null>(null);
  const [screenFlashColor, setScreenFlashColor] = useState<string | null>(null);
  const queueRef = useRef<StreakEvent[]>([]);
  const isProcessingRef = useRef<boolean>(false);
  const lastProcessedIdRef = useRef<string>('');
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  const processNextInQueue = () => {
    if (queueRef.current.length === 0) {
      isProcessingRef.current = false;
      setCurrentStreak(null);
      setScreenFlashColor(null);
      return;
    }

    isProcessingRef.current = true;
    const next = queueRef.current.shift()!;
    setCurrentStreak(next);

    const isLocal = next.killerId === localPlayerId;
    const tier = getTierTheme(next.streakType);

    setScreenFlashColor(tier.color);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setScreenFlashColor(null), 420);

    sounds.playStreak(next.streakType);

    let speechPhrase = next.title.replace(/!/g, '');
    if (!isLocal) {
      if (next.streakType === 'rampage' || next.streakType === 'dominating' || next.streakType === 'unstoppable') {
        speechPhrase = `Enemy on a ${speechPhrase}`;
      } else if (next.streakType === 'shutdown') {
        speechPhrase = 'Enemy shut down';
      } else {
        speechPhrase = `${next.killerName} scored ${speechPhrase}`;
      }
    }
    sounds.speakAnnouncer(speechPhrase);

    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      processNextInQueue();
    }, tier.holdMs);
  };

  useEffect(() => {
    if (!streak || streak.id === lastProcessedIdRef.current) return;
    lastProcessedIdRef.current = streak.id;
    queueRef.current.push(streak);

    if (!isProcessingRef.current) {
      processNextInQueue();
    }
  }, [streak]);

  if (!currentStreak) {
    return screenFlashColor ? (
      <div
        className="fixed inset-0 pointer-events-none z-30 transition-opacity duration-300"
        style={{
          boxShadow: `inset 0 0 100px 20px ${screenFlashColor}`,
          opacity: 0.85,
        }}
      />
    ) : null;
  }

  const isLocal = currentStreak.killerId === localPlayerId;
  const theme = getTierTheme(currentStreak.streakType);
  const tierColor = theme.color;
  const xpBonus = streakXp(currentStreak.streakType);

  return (
    <>
      <div
        className="fixed inset-0 pointer-events-none z-30 transition-opacity duration-300"
        style={{
          boxShadow: `inset 0 0 120px 30px ${tierColor}`,
          opacity: screenFlashColor ? 0.9 : 0.22,
        }}
      />

      <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex flex-col items-center select-none animate-in zoom-in-90 fade-in duration-200">
        <div
          className="absolute -inset-4 rounded-3xl blur-xl opacity-60 transition-all duration-500 animate-pulse"
          style={{ background: tierColor }}
        />

        <div
          className={`relative px-5 py-2.5 rounded-2xl border-2 shadow-2xl backdrop-blur-xl flex items-center gap-3.5 text-white font-mono transition-all ${theme.bg} ${theme.border} ${theme.shadow}`}
        >
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center border shadow-lg relative overflow-hidden ${theme.iconBg} ${theme.iconBorder}`}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />
            <StreakIcon type={currentStreak.streakType} colorClass={theme.iconColor} />
          </div>

          <div className="flex flex-col items-start pr-1">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-black">
              <span className={theme.accentText}>
                {isLocal ? '✦ TACTICAL CALLOUT ✦' : '⚠️ ARENA COMBAT ALERT'}
              </span>
              <span className="text-slate-400 font-normal">
                {isLocal ? 'LOCAL OPERATIVE' : currentStreak.killerName}
              </span>
            </div>

            <div
              className={`text-lg sm:text-2xl font-black italic tracking-wider uppercase drop-shadow-md flex items-center gap-2 ${theme.titleColor}`}
            >
              <span>{currentStreak.title}</span>
              {currentStreak.count > 1 && (
                <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-black/50 border border-white/20 not-italic">
                  x{currentStreak.count}
                </span>
              )}
            </div>

            <div className="text-xs text-slate-300 font-medium flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span>{currentStreak.subtitle}</span>
              {isLocal && currentStreak.bonusPoints > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                  +{currentStreak.bonusPoints} PTS
                </span>
              )}
              {isLocal && xpBonus > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 text-[10px] font-bold">
                  +{xpBonus} XP
                </span>
              )}
            </div>
          </div>

          <div className="hidden sm:flex flex-col items-center justify-center pl-2 border-l border-white/15 text-slate-400">
            <Trophy className="w-5 h-5 text-amber-400 mb-0.5" />
            <span className="text-[9px] tracking-tighter uppercase font-bold text-slate-400">HONOR</span>
          </div>
        </div>

        <div
          className="h-1 rounded-full mt-1.5 transition-all duration-300 animate-pulse"
          style={{
            width: '60%',
            background: `linear-gradient(90deg, transparent, ${tierColor}, transparent)`,
          }}
        />
      </div>
    </>
  );
};
