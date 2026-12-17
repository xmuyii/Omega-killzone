import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Coins,
  Crosshair,
  Flame,
  Lock,
  Shield,
  Sparkles,
  Swords,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { CombatSkillDef, CombatSkillId, GameMode, ProgressionState } from '../types/game';
import {
  COMBAT_SKILLS,
  COMBAT_SKILL_MAP,
  MAX_EQUIPPED_SKILLS,
  checkSkillUnlock,
  getPlayerCoins,
  getProgression,
  setEquippedSkillsLocal,
  subscribeProgression,
  unlockCombatSkill,
} from '../game/loadoutData';
import { pushSkills } from '../utils/progressionApi';
import * as juiceAudio from '../game/juiceAudio';

interface SkillsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLockedAlive?: boolean;
  onSkillsChanged?: (equipped: CombatSkillId[], coins: number) => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  ffa: 'FFA',
  tdm: '2-Team TDM',
  tdm_warzone: '4-Team Warzone',
  br: 'Battle Royale',
  search_and_destroy: 'Search & Destroy',
  training: 'Training',
};

const FILTER_MODES: Array<{ id: 'all' | GameMode; label: string }> = [
  { id: 'all', label: 'All Playstyles' },
  { id: 'ffa', label: 'FFA' },
  { id: 'tdm', label: '2-Team TDM' },
  { id: 'tdm_warzone', label: '4-Team Warzone' },
  { id: 'br', label: 'Battle Royale' },
  { id: 'search_and_destroy', label: 'Search & Destroy' },
];

function renderSkillIcon(id: CombatSkillId, color: string) {
  const props = { className: 'w-5 h-5 shrink-0', style: { color } };
  switch (id) {
    case 'osun_fury':
      return <Flame {...props} />;
    case 'ogun_ironbreaker':
      return <Crosshair {...props} />;
    case 'ase_capturer':
      return <Zap {...props} />;
    case 'okunkun_phantom':
      return <Wind {...props} />;
    case 'isegun_vanguard':
      return <Shield {...props} />;
    case 'alagbede_tech':
      return <Wrench {...props} />;
  }
}

export const SkillsModal: React.FC<SkillsModalProps> = ({
  isOpen,
  onClose,
  isLockedAlive = false,
  onSkillsChanged,
}) => {
  const [prog, setProg] = useState<ProgressionState>(() => getProgression());
  const [coins, setCoins] = useState<number>(() => getPlayerCoins());
  const [modeFilter, setModeFilter] = useState<'all' | GameMode>('all');
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    const sync = () => {
      setProg(getProgression());
      setCoins(getPlayerCoins());
    };
    sync();
    return subscribeProgression(sync);
  }, [isOpen]);

  if (!isOpen) return null;

  const notify = (text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const applyEquipped = (nextSkills: CombatSkillId[], label: string) => {
    const res = setEquippedSkillsLocal(nextSkills);
    if (!res.ok) {
      notify(res.error || 'Unable to equip skills.', true);
      return;
    }
    const finalSkills = res.equippedSkills ?? nextSkills;
    const updatedCoins = getPlayerCoins();
    setProg(getProgression());
    setCoins(updatedCoins);
    onSkillsChanged?.(finalSkills, updatedCoins);
    void pushSkills({ equip: finalSkills });
    juiceAudio.playClaim();
    notify(
      isLockedAlive
        ? `${label} — queued for your next respawn.`
        : label
    );
  };

  const handleToggleEquip = (skill: CombatSkillDef) => {
    const current = prog.equippedSkills || [];
    if (current.includes(skill.id)) {
      applyEquipped(
        current.filter((id) => id !== skill.id),
        `Unequipped ${skill.name}`
      );
      return;
    }
    if (current.length < MAX_EQUIPPED_SKILLS) {
      applyEquipped([...current, skill.id], `Equipped ${skill.name}`);
      return;
    }
    const swapped: CombatSkillId[] = [current[1], skill.id];
    applyEquipped(swapped, `Equipped ${skill.name} (replaced ${COMBAT_SKILL_MAP[current[0]].name})`);
  };

  const handleUnlock = (skill: CombatSkillDef) => {
    const res = unlockCombatSkill(skill.id);
    if (!res.ok) {
      notify(res.error || 'Unable to unlock skill.', true);
      return;
    }
    const nextProg = getProgression();
    const updatedCoins = getPlayerCoins();
    setProg(nextProg);
    setCoins(updatedCoins);
    juiceAudio.playClaim();

    // Auto-equip into open slot if less than 2 equipped
    let finalEquipped = res.equippedSkills ?? nextProg.equippedSkills;
    if (finalEquipped.length < MAX_EQUIPPED_SKILLS && !finalEquipped.includes(skill.id)) {
      const equipRes = setEquippedSkillsLocal([...finalEquipped, skill.id]);
      if (equipRes.ok) {
        finalEquipped = equipRes.equippedSkills ?? [...finalEquipped, skill.id];
        setProg(getProgression());
      }
    }
    onSkillsChanged?.(finalEquipped, updatedCoins);
    void pushSkills({ unlock: skill.id, equip: finalEquipped });
    notify(`Unlocked ${skill.name}`);
  };

  const filteredSkills =
    modeFilter === 'all'
      ? COMBAT_SKILLS
      : COMBAT_SKILLS.filter((s) => s.recommendedModes.includes(modeFilter));

  const equippedIds = prog.equippedSkills || [];

  return createPortal(
    <div
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[75] pointer-events-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain font-sans"
    >
      <div
        onWheel={(e) => e.stopPropagation()}
        className="bg-[#080d19] border border-amber-500/45 rounded-2xl w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-[0_0_50px_rgba(245,158,11,0.22)] text-white overflow-hidden"
      >
        <div className="h-1 bg-gradient-to-r from-amber-500 via-rose-500 to-sky-400 shrink-0" />

        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Swords className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                Àṣẹ Combat Specialization · Level {prog.level}
              </div>
              <h2 className="text-xl sm:text-2xl font-black italic tracking-wide uppercase text-white">
                COMBAT SKILLS &amp; PLAYSTYLES
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="bg-slate-900 border border-amber-500/40 px-3 py-2 rounded-xl flex items-center gap-2 font-mono">
              <Coins className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-black text-amber-300 tabular-nums">
                {coins.toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              aria-label="Close Combat Skills"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-6 space-y-4 font-mono"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {isLockedAlive && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/60 border border-amber-500/50 text-amber-200 text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                You are currently alive in combat. Changes made now will queue and activate on your next respawn.
              </span>
            </div>
          )}

          {feedback && (
            <div
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                feedback.isError
                  ? 'bg-rose-950/80 border-rose-500/50 text-rose-200'
                  : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* 2 Active Skill Slots */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase text-slate-300">
                Active Combat Loadout ({equippedIds.length} / {MAX_EQUIPPED_SKILLS} Slots)
              </span>
              <span className="text-slate-400 text-[11px]">
                Pick up to 2 skills tailored to your mode &amp; warrior
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[0, 1].map((slotIdx) => {
                const sId = equippedIds[slotIdx];
                const skill = sId ? COMBAT_SKILL_MAP[sId] : null;
                if (!skill) {
                  return (
                    <div
                      key={slotIdx}
                      className="min-h-[60px] rounded-lg border border-dashed border-slate-700 bg-slate-900/40 px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-500"
                    >
                      <span>Slot {slotIdx + 1} · Empty</span>
                      <span className="text-[11px]">Select a skill below</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={slotIdx}
                    className="min-h-[60px] rounded-lg border bg-slate-900/90 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                    style={{ borderColor: `${skill.color}88` }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {renderSkillIcon(skill.id, skill.color)}
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white truncate">{skill.name}</div>
                        <div className="text-[11px] text-emerald-300 truncate">{skill.effectLines[0]}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleEquip(skill)}
                      className="min-h-[36px] px-2.5 rounded bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/60 text-[11px] font-bold text-slate-300 hover:text-rose-200 cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mode / Playstyle Filter */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {FILTER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModeFilter(m.id)}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold uppercase whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                  modeFilter === m.id
                    ? 'bg-amber-500 text-black border border-amber-400'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Skill Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredSkills.map((skill) => {
              const isUnlocked = prog.unlockedSkills.includes(skill.id);
              const isEquipped = equippedIds.includes(skill.id);
              const unlockGate = checkSkillUnlock(prog, skill.id);
              const canAfford = coins >= skill.unlockCost;

              return (
                <div
                  key={skill.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                    isEquipped
                      ? 'bg-slate-900/95 ring-1'
                      : isUnlocked
                      ? 'bg-slate-900/60 border-slate-700/80'
                      : 'bg-slate-950/80 border-slate-800'
                  }`}
                  style={{
                    borderColor: isEquipped ? skill.color : undefined,
                    boxShadow: isEquipped ? `0 0 22px ${skill.color}28` : undefined,
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: `${skill.color}18`,
                            borderColor: `${skill.color}55`,
                          }}
                        >
                          {renderSkillIcon(skill.id, skill.color)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-white truncate">{skill.name}</h3>
                          <div className="text-[11px] text-amber-400/90 italic truncate">
                            {skill.yoruba} · {skill.archetype}
                          </div>
                        </div>
                      </div>

                      {isEquipped ? (
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-black text-[10px] font-black uppercase shrink-0">
                          Active
                        </span>
                      ) : isUnlocked ? (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold uppercase shrink-0">
                          Unlocked
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 border border-amber-500/40 text-[10px] font-bold tabular-nums shrink-0">
                          LV {skill.unlockLevel}+ · {skill.unlockCost} ◎
                        </span>
                      )}
                    </div>

                    <div
                      className="px-2.5 py-2 rounded-lg text-xs font-bold mb-2 border space-y-1"
                      style={{
                        backgroundColor: `${skill.color}14`,
                        borderColor: `${skill.color}38`,
                        color: skill.color,
                      }}
                    >
                      {skill.effectLines.map((line, i) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed mb-2.5">
                      {skill.summary}
                    </p>

                    <div className="text-[11px] text-slate-400">
                      Best in:{' '}
                      <span className="text-slate-200 font-semibold">
                        {skill.recommendedModes.map((m) => MODE_LABELS[m] || m).join(' · ')}
                      </span>
                    </div>
                  </div>

                  <div>
                    {isEquipped ? (
                      <button
                        type="button"
                        onClick={() => handleToggleEquip(skill)}
                        className="w-full min-h-[44px] rounded-lg bg-amber-500/20 hover:bg-rose-950/60 border border-amber-400/60 hover:border-rose-500/60 text-amber-200 hover:text-rose-200 text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        <span>Equipped (Click to Unequip)</span>
                      </button>
                    ) : isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => handleToggleEquip(skill)}
                        className="w-full min-h-[44px] rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-black border border-slate-600 hover:border-amber-400 text-white text-xs font-black uppercase cursor-pointer transition-all"
                      >
                        {equippedIds.length >= MAX_EQUIPPED_SKILLS ? 'Swap Into Active Slot' : 'Equip Skill'}
                      </button>
                    ) : unlockGate.ok ? (
                      <button
                        type="button"
                        onClick={() => handleUnlock(skill)}
                        disabled={!canAfford}
                        className={`w-full min-h-[44px] rounded-lg text-xs font-black uppercase flex items-center justify-center gap-1.5 transition-all ${
                          canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-black border border-amber-400 cursor-pointer'
                            : 'bg-slate-900 border border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Coins className="w-4 h-4" />
                        <span>
                          {skill.unlockCost > 0 ? `Unlock · ${skill.unlockCost} Coins` : 'Claim Free Unlock'}
                        </span>
                      </button>
                    ) : (
                      <div className="w-full min-h-[44px] rounded-lg bg-slate-950 border border-slate-800 text-slate-500 text-xs font-bold flex items-center justify-center gap-1.5 px-3">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>{unlockGate.error}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0 font-mono text-xs">
          <span className="text-slate-400">
            Pair <strong className="text-rose-300">Ògún Ironbreaker</strong> with Armory energy/heavy weapons to shred Oyeku Hunter Hounds fast.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black uppercase cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
