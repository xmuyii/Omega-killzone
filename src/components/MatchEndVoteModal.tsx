import React, { useEffect, useRef, useState } from 'react';
import { GameMode, LeaderboardData, MapId, MatchProgressionSummary, PlayerState } from '../types/game';
import {
  MAP_OPTIONS,
  applyLocalMatchProgression,
  getCosmeticDef,
  getRankTier,
  levelProgress,
  rankForLevel,
  MAX_LEVEL,
} from '../game/loadoutData';
import { SoloMatchSummary } from '../game/soloEngine';
import { Trophy, MapPin, Coins, CheckCircle2, RefreshCw, Play, Home, Swords, Lock, Sparkles } from 'lucide-react';
import { sounds } from '../game/audio';
import * as juiceAudio from '../game/juiceAudio';
import { RankInsignia } from './RankInsignia';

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
}

const CSS = `
@keyframes bkFadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes bkShimmer{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@keyframes bkRankPop{0%{transform:scale(.2) rotate(-12deg);opacity:0}60%{transform:scale(1.15) rotate(2deg);opacity:1}100%{transform:scale(1) rotate(0)}}
@keyframes bkRays{to{transform:rotate(360deg)}}
@keyframes bkPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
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
}) => {
  const [selectedMap, setSelectedMap] = useState<MapId>(summary?.mapId || 'cyber-complex');
  const [selectedMode, setSelectedMode] = useState<GameMode>(summary?.gameMode || 'ffa');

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

  // ── XP bar animation ──
  const [t, setT] = useState(0);
  const [done, setDone] = useState(false);
  const skipRef = useRef(false);
  useEffect(() => {
    if (!prog) return;
    setT(0);
    setDone(false);
    skipRef.current = false;
    let raf = 0;
    const delay = 500;
    const dur = Math.min(3200, 1300 + prog.xpEarned * 3);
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
  }, [prog]);

  const xpNow = prog ? prog.xpBefore + (prog.xpAfter - prog.xpBefore) * t : 0;
  const lp = levelProgress(xpNow);
  const shownRank = rankForLevel(lp.level);

  const lastLevelRef = useRef<number | null>(null);
  const [levelPulse, setLevelPulse] = useState(0);
  useEffect(() => {
    if (!prog) return;
    if (lastLevelRef.current !== null && lp.level > lastLevelRef.current) {
      juiceAudio.playLevelUp();
      setLevelPulse((n) => n + 1);
    }
    lastLevelRef.current = lp.level;
  }, [lp.level, prog]);

  const [showRankUp, setShowRankUp] = useState(false);
  useEffect(() => {
    if (done && prog?.rankedUp) {
      setShowRankUp(true);
      juiceAudio.playRankUp();
    }
  }, [done, prog]);

  // ── Coin payout breakdown (engine total + our bonuses) ──
  const killCoins = Math.min(coinsAwarded, kills * 10);
  const assistCoins = Math.min(coinsAwarded - killCoins, assists * 5);
  const otherCoins = Math.max(0, coinsAwarded - killCoins - assistCoins);
  const coinLines = [
    { id: 'kills', label: `Eliminations ×${kills}`, amount: killCoins },
    { id: 'assists', label: `Assists ×${assists}`, amount: assistCoins },
    { id: 'other', label: isVictory ? 'Victory & objectives' : 'Match payout', amount: otherCoins },
    ...(prog?.coinsBonusLines ?? []),
  ].filter((l) => l.amount > 0);
  const totalCoins = coinsAwarded + (prog?.coinsBonus ?? 0);
  const newRank = prog ? getRankTier(prog.rankAfter) : null;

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

        {/* XP + rank progression */}
        {prog && (
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 mb-5 font-mono" onClick={() => { skipRef.current = true; }}>
            <div className="flex items-center gap-4">
              <div key={levelPulse} style={levelPulse ? { animation: 'bkPulse .5s ease-out' } : undefined}>
                <RankInsignia tier={shownRank.id} size={72} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="truncate">
                    <span className="text-base font-black uppercase" style={{ color: shownRank.color }}>{shownRank.name}</span>
                    <span className="text-[10px] text-slate-500 ml-2 uppercase">{shownRank.english}</span>
                  </div>
                  <span className="text-sm font-black text-white shrink-0">LV {lp.level}</span>
                </div>
                <div className="relative h-3 bg-slate-800 rounded-full overflow-hidden mt-2">
                  <div className="h-full rounded-full" style={{ width: `${lp.frac * 100}%`, background: `linear-gradient(90deg, ${shownRank.color}, #fbbf24)` }} />
                  {!done && <div className="absolute inset-y-0 w-1/3 bg-white/25 blur-sm" style={{ animation: 'bkShimmer 1.1s linear infinite' }} />}
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                  <span>{lp.level >= MAX_LEVEL ? 'MAX LEVEL' : `${Math.floor(lp.into)} / ${lp.needed} XP`}</span>
                  <span className="text-sky-300 font-bold">+{Math.round(prog.xpEarned * t)} XP</span>
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[11px]">
              {prog.xpBreakdown.map((l, i) => (
                <div key={l.id} className="bk-up flex justify-between items-baseline border-b border-slate-800/60 py-0.5" style={{ animationDelay: `${300 + i * 110}ms` }} onAnimationStart={() => i < 8 && juiceAudio.playXpTick(i)}>
                  <span className="text-slate-300 truncate">{l.label}{l.yoruba && <span className="text-amber-500/70 italic ml-1.5 text-[10px]">{l.yoruba}</span>}</span>
                  <span className="text-sky-300 font-bold tabular-nums">+{l.amount}</span>
                </div>
              ))}
            </div>

            {(prog.newUnlocks.length > 0 || prog.questsCompleted.length > 0) && done && (
              <div className="mt-3 flex flex-wrap gap-1.5 bk-up">
                {prog.newUnlocks.map((id) => (
                  <span key={id} className="text-[10px] font-bold uppercase px-2 py-1 rounded bg-violet-950/60 border border-violet-600/50 text-violet-200 flex items-center gap-1"><Sparkles className="w-3 h-3" />Unlocked: {getCosmeticDef(id)?.name ?? id}</span>
                ))}
                {prog.questsCompleted.length > 0 && (
                  <span className="text-[10px] font-bold uppercase px-2 py-1 rounded bg-amber-950/60 border border-amber-600/50 text-amber-200">{prog.questsCompleted.length} mission{prog.questsCompleted.length > 1 ? 's' : ''} ready to claim (ÌṢẸ́)</span>
                )}
              </div>
            )}
          </div>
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { id: 'ffa' as GameMode, name: 'FFA Blitz', desc: '120s solo deathmatch' },
              { id: 'tdm' as GameMode, name: 'Squad TDM', desc: 'Alpha vs Bravo AI' },
              { id: 'br' as GameMode, name: 'Battle Royale', desc: 'Shrinking storm • 1 life' },
              { id: 'training' as GameMode, name: 'Training Drills', desc: 'Combat drills' },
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
            <button onClick={() => onDeployNext(selectedMap, selectedMode)} className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.4)] transition-all"><Play className="w-4 h-4 fill-black" /><span>PLAY AGAIN ({selectedMode.toUpperCase()})</span></button>
          </div>
        </div>
      </div>

      {/* Rank-up celebration */}
      {showRankUp && newRank && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center text-center px-6 font-mono" onClick={() => setShowRankUp(false)}>
          <div className="relative flex items-center justify-center">
            <div className="absolute w-[420px] h-[420px] rounded-full opacity-40" style={{ background: `conic-gradient(from 0deg, transparent, ${newRank.color}, transparent, ${newRank.color}, transparent, ${newRank.color}, transparent)`, animation: 'bkRays 12s linear infinite', filter: 'blur(18px)' }} />
            <div style={{ animation: 'bkRankPop .9s cubic-bezier(.2,1.2,.3,1) forwards' }}>
              <RankInsignia tier={newRank.id} size={190} />
            </div>
          </div>
          <div className="mt-8 bk-up" style={{ animationDelay: '500ms' }}>
            <div className="text-xs tracking-[0.4em] text-amber-400 font-bold">ÌGBÉGA · PROMOTION</div>
            <h2 className="text-4xl sm:text-5xl font-black italic uppercase mt-2" style={{ color: newRank.color, textShadow: `0 0 30px ${newRank.glow}` }}>{newRank.name}</h2>
            <div className="text-sm text-slate-300 mt-1 uppercase tracking-widest">{newRank.english} · {newRank.oduName}</div>
            <p className="text-xs text-slate-400 mt-3 max-w-sm mx-auto italic">{newRank.blurb}</p>
            {prog && prog.newUnlocks.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5 justify-center">
                {prog.newUnlocks.map((id) => <span key={id} className="text-[10px] font-bold uppercase px-2 py-1 rounded bg-violet-950/60 border border-violet-600/50 text-violet-200">{getCosmeticDef(id)?.name ?? id}</span>)}
              </div>
            )}
            <button className="mt-6 px-8 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider cursor-pointer">Continue</button>
          </div>
        </div>
      )}
    </div>
  );
};
