import React, { useEffect, useRef, useState } from 'react';
import { GameMode, LeaderboardData, MapId, MatchProgressionSummary, PlayerState } from '../types/game';
import {
  MAP_OPTIONS,
  applyLocalMatchProgression,
} from '../game/loadoutData';
import { getNextMapId } from '../game/modeLogic';
import { SoloMatchSummary } from '../game/soloEngine';
import { Trophy, MapPin, Coins, CheckCircle2, RefreshCw, Play, Home, Swords, Lock, Clock } from 'lucide-react';
import { sounds } from '../game/audio';
import { PostMatchProgression } from './PostMatchProgression';

interface MatchEndVoteModalProps {
  localPlayer: PlayerState | null;
  /** Pass `progression` on the summary if your engine/server already computed it; otherwise it is computed here. */
  summary: (SoloMatchSummary & { progression?: MatchProgressionSummary }) | null;
  isSyncingScore: boolean;
  syncStatusText: string;
  syncedRank: number | null;
  requiresAuthToRank?: boolean;
  onOpenAuthModal?: () => void;
  leaderboardData: LeaderboardData;
  onDeployNext: (mapId: MapId, gameMode: GameMode) => void;
  onOpenLeaderboard: () => void;
  onReturnToMenu: () => void;
  isMultiplayer?: boolean;
  phaseEndsAt?: number;
}

const CSS = `
@keyframes bkFadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.bk-up{opacity:0;animation:bkFadeUp .4s ease-out forwards}
`;

export const MatchEndVoteModal: React.FC<MatchEndVoteModalProps> = ({
  localPlayer,
  summary,
  isSyncingScore,
  syncStatusText,
  syncedRank,
  requiresAuthToRank = false,
  onOpenAuthModal,
  leaderboardData,
  onDeployNext,
  onOpenLeaderboard,
  onReturnToMenu,
  isMultiplayer = false,
  phaseEndsAt,
}) => {
  const nextAutoMap = getNextMapId(summary?.mapId || 'cyber-complex');
  const [selectedMap, setSelectedMap] = useState<MapId>(nextAutoMap);
  const [selectedMode, setSelectedMode] = useState<GameMode>(summary?.gameMode || 'ffa');
  const [autoRotatePaused, setAutoRotatePaused] = useState<boolean>(false);
  const [rotateSecLeft, setRotateSecLeft] = useState<number>(() =>
    phaseEndsAt ? Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000)) : 30
  );

  const latestRef = useRef({
    onDeployNext,
    selectedMap,
    selectedMode,
    isMultiplayer,
    autoRotatePaused,
  });
  latestRef.current = {
    onDeployNext,
    selectedMap,
    selectedMode,
    isMultiplayer,
    autoRotatePaused,
  };

  const deadlineRef = useRef<number>(phaseEndsAt || Date.now() + 30_000);
  const pausedRemainingRef = useRef<number | null>(null);
  const triggeredDeployRef = useRef<boolean>(false);

  useEffect(() => {
    if (latestRef.current.isMultiplayer) return;
    if (autoRotatePaused) {
      pausedRemainingRef.current = Math.max(1000, deadlineRef.current - Date.now());
    } else if (pausedRemainingRef.current !== null) {
      deadlineRef.current = Date.now() + pausedRemainingRef.current;
      pausedRemainingRef.current = null;
    }
  }, [autoRotatePaused]);

  useEffect(() => {
    deadlineRef.current = phaseEndsAt || Date.now() + 30_000;
    pausedRemainingRef.current = null;
    triggeredDeployRef.current = false;

    const tickCountdown = () => {
      const state = latestRef.current;
      if (!state.isMultiplayer && state.autoRotatePaused) {
        const pausedRem = pausedRemainingRef.current ?? Math.max(0, deadlineRef.current - Date.now());
        setRotateSecLeft(Math.max(0, Math.ceil(pausedRem / 1000)));
        return;
      }

      const targetDeadline = state.isMultiplayer && phaseEndsAt ? phaseEndsAt : deadlineRef.current;
      const remMs = Math.max(0, targetDeadline - Date.now());
      setRotateSecLeft(Math.max(0, Math.ceil(remMs / 1000)));

      if (!state.isMultiplayer && remMs <= 0 && !triggeredDeployRef.current) {
        triggeredDeployRef.current = true;
        window.clearInterval(interval);
        state.onDeployNext(state.selectedMap, state.selectedMode);
      }
    };

    tickCountdown();
    const interval = window.setInterval(tickCountdown, 250);
    return () => window.clearInterval(interval);
  }, [isMultiplayer, phaseEndsAt]);

  const isVictory = Boolean(summary?.isVictory);
  const kills = summary?.kills ?? localPlayer?.kills ?? 0;
  const deaths = summary?.deaths ?? localPlayer?.deaths ?? 0;
  const assists = summary?.assists ?? localPlayer?.assists ?? 0;
  const score = summary?.score ?? localPlayer?.score ?? 0;
  const coinsAwarded = summary?.coinsAwarded ?? 0;
  const topThisWeek = (leaderboardData?.thisWeek || []).slice(0, 3);

  // ── Progression: applied exactly once per mount ──
  const appliedRef = useRef(false);
  const [prog, setProg] = useState<MatchProgressionSummary | null>(summary?.progression ?? null);
  useEffect(() => {
    if (appliedRef.current || !summary) return;
    appliedRef.current = true;
    if (summary.progression) {
      setProg(summary.progression);
      return;
    }
    const { result } = applyLocalMatchProgression({
      kills,
      deaths,
      assists,
      score,
      isVictory,
      gameMode: summary.gameMode,
      coinsAwarded,
    });
    setProg(result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  // ── Coin payout breakdown (engine total + our bonuses) ──
  const killCoins = Math.min(coinsAwarded, kills * 12);
  const assistCoins = Math.min(coinsAwarded - killCoins, assists * 6);
  const otherCoins = Math.max(0, coinsAwarded - killCoins - assistCoins);
  const coinLines = [
    { id: 'kills', label: `Eliminations ×${kills}`, amount: killCoins },
    { id: 'assists', label: `Assists ×${assists}`, amount: assistCoins },
    { id: 'other', label: isVictory ? 'Victory bonus' : 'Participation', amount: otherCoins },
    ...(prog?.coinsBonusLines ?? []),
  ].filter((l) => l.amount > 0);
  const totalCoins = coinsAwarded + (prog?.coinsBonus ?? 0);
  const headshots = summary?.headshots ?? 0;
  const clutchKills = summary?.clutchKills ?? 0;
  const bestStreak = summary?.bestStreak ?? 0;

  return (
    <div id="match-end-vote-modal" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto touch-pan-y overscroll-contain font-sans animate-fade-in" style={{ WebkitOverflowScrolling: 'touch' }}>
      <style>{CSS}</style>
      <div className="bg-slate-950/95 border border-amber-500/50 rounded-2xl w-full max-w-3xl max-h-[92dvh] overflow-y-auto touch-pan-y overscroll-contain p-5 sm:p-8 shadow-[0_0_60px_rgba(245,158,11,0.3)] relative backdrop-blur-xl my-auto">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 via-sky-400 to-emerald-400 shadow-[0_0_15px_rgba(245,158,11,0.8)]" />

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.4)]"><Trophy className="w-6 h-6" /></div>
            <div>
              <span className="text-[10px] font-mono tracking-widest text-amber-400 uppercase font-bold">Ìròyìn Ogun · Operation Debrief</span>
              <h2 className="text-2xl sm:text-3xl font-black italic tracking-wide text-white flex items-center gap-2">
                <span>RUN</span>
                <span className={isVictory ? 'text-emerald-400 not-italic' : 'text-amber-500 not-italic'}>{isVictory ? 'VICTORY' : 'COMPLETE'}</span>
              </h2>
            </div>
          </div>

          <div className={`px-3.5 py-2 rounded-xl border flex items-center gap-2 text-xs font-mono ${isSyncingScore ? 'bg-sky-950/60 border-sky-500/50 text-sky-300' : requiresAuthToRank ? 'bg-amber-950/60 border-amber-500/60 text-amber-200' : 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'}`}>
            {isSyncingScore ? <RefreshCw className="w-4 h-4 animate-spin text-sky-400" /> : requiresAuthToRank ? <Lock className="w-4 h-4 text-amber-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            <div className="flex flex-col">
              <span className="font-bold uppercase">{isSyncingScore ? 'SYNCING SCORE...' : requiresAuthToRank ? 'GUEST RUN (UNRANKED)' : 'SCORE SYNCED'}</span>
              <span className="text-[10px] text-slate-300">{syncedRank ? `Weekly Rank #${syncedRank}` : syncStatusText}</span>
            </div>
            {requiresAuthToRank && onOpenAuthModal && (
              <button type="button" onClick={onOpenAuthModal} className="ml-2 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-[10px] uppercase cursor-pointer shrink-0">SIGN IN TO RANK</button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-5 font-mono">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-center"><span className="text-[9px] uppercase text-slate-400 block">Run Score</span><span className="text-xl font-black text-amber-400">{score.toLocaleString()}</span></div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-center"><span className="text-[9px] uppercase text-slate-400 block">Eliminations</span><span className="text-xl font-black text-emerald-400">{kills}</span></div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-center"><span className="text-[9px] uppercase text-slate-400 block">Deaths</span><span className="text-xl font-black text-rose-400">{deaths}</span></div>
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-center"><span className="text-[9px] uppercase text-slate-400 block">Assists</span><span className="text-xl font-black text-sky-400">{assists}</span></div>
          <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 text-center col-span-2 sm:col-span-1"><span className="text-[9px] uppercase text-amber-300 flex items-center justify-center gap-1"><Coins className="w-3 h-3" /> Coins</span><span className="text-xl font-black text-amber-400">+{totalCoins}</span></div>
        </div>

        {(headshots > 0 || clutchKills > 0 || bestStreak > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-300 mb-4 tabular-nums">
            {headshots > 0 && <span>Headshots: <strong className="text-amber-300">{headshots}</strong></span>}
            {clutchKills > 0 && <span>Clutch Kills: <strong className="text-rose-300">{clutchKills}</strong></span>}
            {bestStreak > 0 && <span>Best Streak: <strong className="text-emerald-300">{bestStreak}x</strong></span>}
          </div>
        )}

        {/* XP + rank progression */}
        {prog && (
          <PostMatchProgression
            xpBefore={prog.xpBefore}
            xpGained={prog.xpEarned}
            breakdown={prog.xpBreakdown}
            unlockedCosmetics={prog.newUnlocks}
            questsCompleted={prog.questsCompleted}
            className="mb-5"
          />
        )}

        {/* Coin payout */}
        {coinLines.length > 0 && (
          <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-4 mb-5 font-mono text-[11px]">
            <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold mb-1.5 flex items-center gap-1.5"><Coins className="w-3.5 h-3.5" />Payout</div>
            {coinLines.map((l, i) => (
              <div key={l.id} className="bk-up flex justify-between py-0.5" style={{ animationDelay: `${600 + i * 130}ms` }}>
                <span className="text-slate-300">{l.label}</span>
                <span className="text-amber-400 font-bold tabular-nums">+{l.amount}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-amber-500/30 mt-1.5 pt-1.5 text-xs font-black"><span className="text-white">TOTAL</span><span className="text-amber-400">+{totalCoins}</span></div>
          </div>
        )}

        {topThisWeek.length > 0 && (
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 mb-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold flex items-center gap-1.5"><Trophy className="w-3.5 h-3.5" /><span>Persistent Global Top 3 (Weekly)</span></span>
              <button onClick={onOpenLeaderboard} className="text-[10px] font-mono font-bold text-sky-400 hover:text-sky-300 uppercase cursor-pointer">Open Full Leaderboard →</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
              {topThisWeek.map((entry, idx) => (
                <div key={entry.id} className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 truncate"><span className="font-black text-amber-400">#{idx + 1}</span><span className="font-bold text-white truncate">{entry.name}</span></div>
                  <span className="text-amber-300 font-bold">{entry.score.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 bg-sky-950/50 border border-sky-500/40 rounded-xl px-3.5 py-2.5 text-xs font-mono">
            <div className="flex items-center gap-2 text-sky-200">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {isMultiplayer
                  ? `Room auto-rotating to ${MAP_OPTIONS.find((m) => m.id === nextAutoMap)?.name || nextAutoMap} in ${rotateSecLeft}s (Mode locked)`
                  : autoRotatePaused
                  ? 'Auto-rotation paused — launch when ready'
                  : `Auto-rotating to next map (${MAP_OPTIONS.find((m) => m.id === selectedMap)?.name || selectedMap}) in ${rotateSecLeft}s`}
              </span>
            </div>
            {!isMultiplayer && (
              <button
                type="button"
                onClick={() => setAutoRotatePaused((v) => !v)}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
              >
                {autoRotatePaused ? 'RESUME TIMER' : 'PAUSE TIMER'}
              </button>
            )}
          </div>

          <label className="text-xs font-mono uppercase tracking-widest text-slate-300 font-bold flex items-center gap-1.5 mb-2"><MapPin className="w-3.5 h-3.5 text-amber-400" /><span>Select Next Arena Map</span></label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {MAP_OPTIONS.map((map) => {
              const isSelected = selectedMap === map.id;
              return (
                <button key={map.id} onClick={() => { setSelectedMap(map.id); sounds.playAbility(); }} className={`p-3 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer ${isSelected ? 'bg-slate-800/90 border-amber-400 ring-2 ring-amber-400/30' : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'}`}>
                  <div className="w-full h-1 rounded-full mb-2" style={{ backgroundColor: map.badgeColor }} />
                  <h4 className="font-black text-xs sm:text-sm text-white">{map.name}</h4>
                  <span className="text-[9px] text-slate-400 font-mono mt-0.5">{map.theme}</span>
                  {isSelected && <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-black font-black text-[9px] flex items-center justify-center">✓</div>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-6">
          <label className="text-xs font-mono uppercase tracking-widest text-slate-300 font-bold flex items-center gap-1.5 mb-2"><Swords className="w-3.5 h-3.5 text-sky-400" /><span>Select Next Combat Mode</span></label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {[
              { id: 'ffa' as GameMode, name: 'Free For All', desc: '300s deathmatch' },
              { id: 'tdm' as GameMode, name: 'TDM (2 Teams)', desc: 'Zones A–D • 100|100 lives' },
              { id: 'tdm_warzone' as GameMode, name: 'TDM Warzone (4 Teams)', desc: 'Zones A–H • 4 squads' },
              { id: 'br' as GameMode, name: 'Battle Royale', desc: 'Shrinking storm • 1 life' },
              { id: 'search_and_destroy' as GameMode, name: 'Search & Destroy', desc: '8 rounds × 120s tactical' },
              { id: 'training' as GameMode, name: 'Training Drills', desc: 'Practice range' },
            ].map((m) => {
              const isSelected = selectedMode === m.id;
              return (
                <button key={m.id} onClick={() => { setSelectedMode(m.id); sounds.playAbility(); }} className={`p-3 rounded-xl border text-left transition-all relative cursor-pointer ${isSelected ? 'bg-slate-800/90 border-sky-400 ring-2 ring-sky-400/30' : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'}`}>
                  <h4 className="font-bold text-xs text-white">{m.name}</h4>
                  <p className="text-[10px] text-slate-400 mt-0.5">{m.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button onClick={onReturnToMenu} className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white font-mono text-xs font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors"><Home className="w-4 h-4" /><span>COMMAND CENTER</span></button>
          <div className="flex flex-wrap items-center gap-2.5">
            <button onClick={onOpenLeaderboard} className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold uppercase flex items-center gap-2 cursor-pointer transition-colors"><Trophy className="w-4 h-4 text-amber-400" /><span>LEADERBOARD</span></button>
            <button onClick={() => onDeployNext(selectedMap, selectedMode)} className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.4)] transition-all"><Play className="w-4 h-4 fill-black" /><span>PLAY AGAIN ({selectedMode.replace(/_/g, ' ').toUpperCase()})</span></button>
          </div>
        </div>
      </div>
    </div>
  );
};
