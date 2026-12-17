import React, { useEffect, useState } from 'react';
import { ProgressionState, QuestKind } from '../types/game';
import {
  PASS_SEASON_NAME,
  PASS_TIERS,
  PASS_XP_PER_TIER,
  CAREER_QUESTS,
  QuestDef,
  claimLocalReward,
  countClaimable,
  getCosmeticDef,
  getDailyQuests,
  getPassReward,
  getProgression,
  getRankTier,
  levelProgress,
  msUntilDailyReset,
  nextRankTier,
  questProgressValue,
  subscribeProgression,
  MAX_LEVEL,
} from '../game/loadoutData';
import { RankInsignia, OduGlyph } from './RankInsignia';
import { pushClaim } from '../utils/progressionApi';
import * as juiceAudio from '../game/juiceAudio';
import { Trophy, Flame, Clock, Gift, Check, ArrowLeft, Swords, Scroll, Crown, Zap } from 'lucide-react';

export function useProgression(): ProgressionState {
  const [p, setP] = useState<ProgressionState>(() => getProgression());
  useEffect(() => subscribeProgression(() => setP(getProgression())), []);
  return p;
}

const fmtCountdown = (ms: number) => {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${m.toString().padStart(2, '0')}m`;
};

/** Compact rank + XP card for the home screen. */
export const RankCard: React.FC<{ onOpenQuests?: () => void; onOpenSkills?: () => void }> = ({ onOpenQuests, onOpenSkills }) => {
  const prog = useProgression();
  const tier = getRankTier(prog.rankTier);
  const next = nextRankTier(prog.rankTier);
  const lp = levelProgress(prog.xp);
  const claimable = countClaimable(prog);
  const equippedCount = (prog.equippedSkills || []).length;
  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 font-mono flex flex-wrap sm:flex-nowrap items-center gap-4">
      <RankInsignia tier={prog.rankTier} size={64} />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <div className="truncate">
            <span className="text-sm font-black uppercase" style={{ color: tier.color }}>{tier.name}</span>
            <span className="text-[10px] text-slate-500 ml-2 uppercase">{tier.english} · {tier.oduName}</span>
          </div>
          <span className="text-xs font-black text-white shrink-0">LV {lp.level}</span>
        </div>
        <div className="h-2 bg-slate-800 rounded-full overflow-hidden mt-1.5">
          <div className="h-full rounded-full transition-all" style={{ width: `${lp.frac * 100}%`, background: `linear-gradient(90deg, ${tier.color}, #fbbf24)` }} />
        </div>
        <div className="flex justify-between text-[10px] text-slate-400 mt-1">
          <span>{lp.level >= MAX_LEVEL ? 'MAX LEVEL' : `${lp.into} / ${lp.needed} XP`}</span>
          <span>{next ? `${next.name} at LV ${next.minLevel}` : 'Highest rank'}</span>
        </div>
      </div>
      {(onOpenSkills || onOpenQuests) && (
        <div className="flex items-center gap-2 shrink-0">
          {onOpenSkills && (
            <button
              onClick={onOpenSkills}
              className="shrink-0 min-h-[40px] px-3 rounded border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-[11px] font-bold uppercase cursor-pointer flex items-center gap-1.5"
              title="Equip & unlock combat skills"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>SKILLS {equippedCount}/2</span>
            </button>
          )}
          {onOpenQuests && (
            <button
              onClick={onOpenQuests}
              className="shrink-0 min-h-[40px] px-3 rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-[11px] font-bold uppercase cursor-pointer flex items-center gap-1.5"
            >
              <Scroll className="w-3.5 h-3.5" />
              <span>{claimable > 0 ? `${claimable} READY` : 'ÌṢẸ́'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const QuestsNavButton: React.FC<{ active: boolean; onClick: () => void }> = ({ active, onClick }) => {
  const prog = useProgression();
  const n = countClaimable(prog);
  return (
    <button
      onClick={onClick}
      className={`relative min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
        active ? 'bg-amber-500 text-black border border-amber-400' : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800/80'
      }`}
    >
      <Scroll className="w-3.5 h-3.5" />
      <span>ÌṢẸ́</span>
      {n > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center">
          {n}
        </span>
      )}
    </button>
  );
};

type Tab = 'daily' | 'career' | 'pass';

export const ProgressionPanel: React.FC<{ onReturn: () => void; onOpenSkills?: () => void }> = ({ onReturn, onOpenSkills }) => {
  const prog = useProgression();
  const [tab, setTab] = useState<Tab>('daily');
  const [note, setNote] = useState<string | null>(null);
  const [, tickState] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => tickState((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const tier = getRankTier(prog.rankTier);
  const lp = levelProgress(prog.xp);

  const claim = (kind: QuestKind, id: string | number) => {
    const res = claimLocalReward(kind, id);
    if (!res.ok) {
      setNote('error' in res ? res.error : 'Unable to claim.');
    } else {
      juiceAudio.playClaim();
      const bits = [res.grant.xp ? `+${res.grant.xp} XP` : '', res.grant.coins ? `+${res.grant.coins} coins` : '', res.grant.cosmeticId ? `Unlocked ${getCosmeticDef(res.grant.cosmeticId)?.name}` : '']
        .filter(Boolean)
        .join(' · ');
      setNote(bits || 'Claimed');
      void pushClaim(kind, id);
    }
    window.setTimeout(() => setNote(null), 3000);
  };

  const QuestRow: React.FC<{ quest: QuestDef }> = ({ quest }) => {
    const value = questProgressValue(prog, quest);
    const done = value >= quest.target;
    const claimed = quest.kind === 'daily' ? prog.quests.dailyClaimed.includes(quest.id) : prog.quests.careerClaimed.includes(quest.id);
    const cos = quest.rewardCosmetic ? getCosmeticDef(quest.rewardCosmetic) : undefined;
    return (
      <div className={`p-3.5 rounded-xl border ${claimed ? 'bg-slate-950/50 border-slate-800 opacity-60' : done ? 'bg-amber-950/20 border-amber-500/50' : 'bg-slate-900/60 border-slate-800'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-black text-white">{quest.title}</div>
            {quest.yoruba && <div className="text-[10px] text-amber-400 italic">{quest.yoruba}</div>}
            <div className="text-[11px] text-slate-400 mt-0.5">{quest.desc}</div>
          </div>
          <div className="text-right shrink-0 text-[10px] text-slate-300 space-y-0.5">
            <div className="text-sky-300 font-bold">+{quest.rewardXp} XP</div>
            <div className="text-amber-400 font-bold">+{quest.rewardCoins} ◎</div>
            {cos?.oduPattern && (
              <div className="flex justify-end"><OduGlyph pattern={cos.oduPattern} size={14} color={cos.color} /></div>
            )}
            {cos && !cos.oduPattern && <div className="text-emerald-300">{cos.name}</div>}
          </div>
        </div>
        <div className="flex items-center gap-3 mt-2.5">
          <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div className={`h-full ${done ? 'bg-amber-400' : 'bg-sky-500'}`} style={{ width: `${(value / quest.target) * 100}%` }} />
          </div>
          <span className="text-[10px] text-slate-400 tabular-nums w-24 text-right">{value.toLocaleString()} / {quest.target.toLocaleString()}</span>
          {claimed ? (
            <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1"><Check className="w-3 h-3" />CLAIMED</span>
          ) : (
            <button
              disabled={!done}
              onClick={() => claim(quest.kind, quest.id)}
              className={`px-3 py-1 rounded text-[10px] font-black uppercase ${done ? 'bg-amber-500 hover:bg-amber-400 text-black cursor-pointer' : 'bg-slate-900 border border-slate-800 text-slate-600 cursor-not-allowed'}`}
            >
              Claim
            </button>
          )}
        </div>
      </div>
    );
  };

  const dailies = getDailyQuests(prog.quests.dayKey);
  const careerSorted = [...CAREER_QUESTS].sort((a, b) => {
    const rank = (x: QuestDef) =>
      prog.quests.careerClaimed.includes(x.id) ? 2 : questProgressValue(prog, x) >= x.target ? 0 : 1;
    return rank(a) - rank(b) || a.target - b.target;
  });
  const tiersReached = Math.min(PASS_TIERS, Math.floor(prog.battlePass.seasonXp / PASS_XP_PER_TIER));
  const toNext = PASS_XP_PER_TIER - (prog.battlePass.seasonXp % PASS_XP_PER_TIER);

  return (
    <div className="bg-[#080d19] border border-slate-800 rounded-xl p-5 sm:p-6 shadow-2xl space-y-5 font-mono md:max-h-[82vh] md:overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <RankInsignia tier={prog.rankTier} size={60} />
          <div>
            <div className="text-[10px] uppercase text-amber-400 font-bold">ÌṢẸ́ // MISSIONS &amp; SEASON</div>
            <h2 className="text-xl sm:text-2xl font-black italic uppercase text-white">{tier.name} <span className="text-slate-500 text-sm not-italic">LV {lp.level}</span></h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onOpenSkills && (
            <button
              onClick={onOpenSkills}
              className="px-3 py-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" /> Combat Skills ({(prog.equippedSkills || []).length}/2)
            </button>
          )}
          <button onClick={onReturn} className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs uppercase cursor-pointer flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> RETURN
          </button>
        </div>
      </div>

      {note && <div className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-950/80 border border-emerald-600/50 text-emerald-300">{note}</div>}

      <div className="flex flex-wrap gap-2">
        {([['daily', 'DAILY', Flame], ['career', 'CAREER', Swords], ['pass', 'SEASON PASS', Crown]] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer ${tab === id ? 'bg-amber-500 text-black' : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-white'}`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5"><Flame className="w-3.5 h-3.5 text-orange-400" /> {prog.quests.streakDays}-day streak (+5 XP per extra day, max +35)</span>
            <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Resets in {fmtCountdown(msUntilDailyReset())}</span>
          </div>
          {dailies.map((d) => <QuestRow key={d.id} quest={d} />)}
        </div>
      )}

      {tab === 'career' && <div className="space-y-3">{careerSorted.map((c) => <QuestRow key={c.id} quest={c} />)}</div>}

      {tab === 'pass' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-amber-300 font-bold flex items-center gap-1.5"><Trophy className="w-3.5 h-3.5" /> {PASS_SEASON_NAME}</span>
            <span className="text-slate-400">Tier {tiersReached}/{PASS_TIERS} · {tiersReached >= PASS_TIERS ? 'complete' : `${toNext} XP to next`}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {Array.from({ length: PASS_TIERS }, (_, i) => i + 1).map((t) => {
              const r = getPassReward(t);
              const reached = t <= tiersReached;
              const claimed = prog.battlePass.claimedTiers.includes(t);
              const cos = r.cosmeticId ? getCosmeticDef(r.cosmeticId) : undefined;
              return (
                <div key={t} className={`p-2.5 rounded-lg border text-center ${claimed ? 'opacity-50 border-slate-800 bg-slate-950/50' : reached ? 'border-amber-500/60 bg-amber-950/20' : cos ? 'border-violet-500/30 bg-slate-900/60' : 'border-slate-800 bg-slate-900/50'}`}>
                  <div className="text-[10px] text-slate-500 font-bold">TIER {t}</div>
                  <div className="text-xs font-black text-amber-400">+{r.coins} ◎</div>
                  {cos && <div className="text-[10px] text-violet-300 truncate mt-0.5 flex items-center justify-center gap-1"><Gift className="w-3 h-3 shrink-0" />{cos.name}</div>}
                  <div className="mt-1.5">
                    {claimed ? (
                      <span className="text-[10px] text-emerald-400 font-bold">CLAIMED</span>
                    ) : (
                      <button disabled={!reached} onClick={() => claim('pass', t)} className={`w-full py-0.5 rounded text-[10px] font-black uppercase ${reached ? 'bg-amber-500 text-black hover:bg-amber-400 cursor-pointer' : 'bg-slate-900 text-slate-600 cursor-not-allowed'}`}>
                        {reached ? 'Claim' : 'Locked'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
