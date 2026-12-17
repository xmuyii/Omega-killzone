import React, { useState } from 'react';
import {
  Crosshair,
  Move,
  Zap,
  Shield,
  Trophy,
  Sliders,
  ChevronRight,
  ChevronLeft,
  X,
  Check,
  Bomb,
  Smartphone,
  Monitor,
  Play,
} from 'lucide-react';
import {
  ControlsConfig,
  DEFAULT_CONTROLS_CONFIG,
  saveControlsConfig,
} from '../game/controlsConfig';

export const ONBOARDING_STORAGE_KEY = 'be_onboarding_completed_v1';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  controlsConfig: ControlsConfig;
  onChangeControlsConfig: (next: ControlsConfig) => void;
  onOpenCalibrationSettings?: () => void;
  onStartPracticeRun?: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  controlsConfig,
  onChangeControlsConfig,
  onOpenCalibrationSettings,
  onStartPracticeRun,
}) => {
  const [step, setStep] = useState<number>(0);
  const [selectedPreset, setSelectedPreset] = useState<'standard' | 'large' | 'lefty' | 'desktop'>(() => {
    if (controlsConfig.touchMode === 'off') return 'desktop';
    if (controlsConfig.swapSticks) return 'lefty';
    if (controlsConfig.stickScale === 'large') return 'large';
    return 'standard';
  });

  if (!isOpen) return null;

  const completeAndClose = (action?: () => void) => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    onClose();
    if (action) action();
  };

  const applyPreset = (preset: 'standard' | 'large' | 'lefty' | 'desktop') => {
    setSelectedPreset(preset);
    let next: ControlsConfig = { ...controlsConfig };
    if (preset === 'standard') {
      next = {
        ...DEFAULT_CONTROLS_CONFIG,
        touchMode: 'auto',
        stickScale: 'standard',
        buttonScale: 'standard',
        swapSticks: false,
      };
    } else if (preset === 'large') {
      next = {
        ...DEFAULT_CONTROLS_CONFIG,
        touchMode: 'always',
        stickScale: 'large',
        buttonScale: 'large',
        joystickOpacity: 0.9,
        verticalOffset: 24,
        swapSticks: false,
      };
    } else if (preset === 'lefty') {
      next = {
        ...DEFAULT_CONTROLS_CONFIG,
        touchMode: 'always',
        swapSticks: true,
        stickScale: 'standard',
        buttonScale: 'standard',
      };
    } else if (preset === 'desktop') {
      next = {
        ...DEFAULT_CONTROLS_CONFIG,
        touchMode: 'off',
      };
    }
    const saved = saveControlsConfig(next);
    onChangeControlsConfig(saved);
  };

  const totalSteps = 4;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-[#090e1a] border border-amber-500/50 rounded-2xl max-w-xl w-full max-h-[90dvh] flex flex-col shadow-[0_0_50px_rgba(245,158,11,0.25)] text-slate-100 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">
              FIELD BRIEFING • STEP {step + 1} OF {totalSteps}
            </div>
            <h2 className="text-lg sm:text-xl font-black italic uppercase text-white font-mono">
              {step === 0 && 'MOVE, AIM & AUTO-FIRE'}
              {step === 1 && 'SKILLS, GRENADES & LOOT'}
              {step === 2 && 'SOLO RUNS & LEADERBOARD PIN'}
              {step === 3 && 'CHOOSE YOUR CONTROL LAYOUT'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => completeAndClose()}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            aria-label="Skip Briefing"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Dots */}
        <div className="px-4 sm:px-6 pt-3 flex items-center gap-2 shrink-0">
          {[0, 1, 2, 3].map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              className={`h-2 flex-1 rounded-full transition-all cursor-pointer ${
                idx === step
                  ? 'bg-amber-400'
                  : idx < step
                  ? 'bg-emerald-500/70'
                  : 'bg-slate-800'
              }`}
              aria-label={`Go to step ${idx + 1}`}
            />
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 font-mono text-xs">
          {step === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                Welcome to <strong className="text-amber-400">Oyeku Killzone 0</strong> by Irete Labs. Every weapon fires automatically the instant an enemy enters your glowing vision cone — focus on positioning and aim!
              </p>

              {/* Visual Dual-Stick Diagram */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-900/90 border border-sky-500/40 rounded-xl p-4 flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-full border-2 border-sky-400 bg-sky-950/50 flex items-center justify-center relative shrink-0">
                    <span className="absolute top-1 text-[8px] text-sky-300">▲</span>
                    <span className="absolute bottom-1 text-[8px] text-sky-300">▼</span>
                    <span className="absolute left-1.5 text-[8px] text-sky-300">◄</span>
                    <span className="absolute right-1.5 text-[8px] text-sky-300">►</span>
                    <div className="w-7 h-7 rounded-full bg-sky-400 text-black flex items-center justify-center">
                      <Move className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <div className="font-black text-sky-300 uppercase">Left Stick / WASD</div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Slide your left thumb anywhere inside the blue ring to sprint, strafe, and dodge incoming fire.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-amber-500/40 rounded-xl p-4 flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-full border-2 border-amber-400 bg-amber-950/50 flex items-center justify-center relative shrink-0">
                    <div className="w-7 h-7 rounded-full bg-amber-400 text-black flex items-center justify-center">
                      <Crosshair className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <div className="font-black text-amber-300 uppercase">Right Stick / Mouse</div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                      Sweep the amber stick to rotate your vision cone. Enemies spotted inside are engaged automatically.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] text-slate-400">
                <strong className="text-emerald-400">Stealth Tip:</strong> Tall bushes hide your warrior until you fire or a rival walks right beside you. Sound ripples reveal nearby gunfire through walls.
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                Between the two thumb sticks sit four quick-access combat buttons:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-900/90 border border-sky-500/40 rounded-xl p-3.5 flex items-start gap-3">
                  <div className="w-11 h-11 rounded-full bg-sky-500 text-black flex items-center justify-center shrink-0 font-bold">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-black text-white uppercase">Special Skill (SPACE)</div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Unleash your hero ability: radar wall-scan, frag barrage, stealth dash, or ballistic shield.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5 flex items-start gap-3">
                  <div className="w-11 h-11 rounded-full bg-slate-800 border-2 border-slate-500 text-amber-400 flex items-center justify-center shrink-0">
                    <Bomb className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-black text-white uppercase">Reload &amp; Frag (R / G)</div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Tap Reload between skirmishes or toss Frag Grenades over walls to flush out rival crews.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-emerald-500/40 rounded-xl p-3.5 flex items-start gap-3 sm:col-span-2">
                  <div className="w-11 h-11 rounded-full bg-emerald-950 border-2 border-emerald-400 text-emerald-300 flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-black text-white uppercase">Sentry Turrets (T) &amp; Pickups</div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Walk over arena crates for HP, Armor, and Ammo. Spend earned Gold in the <strong className="text-amber-300">Item Shop</strong> on deployable Sentry Turrets and custom weapons.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                Play Solo Matches at your own pace anytime, then sync your high scores with players worldwide.
              </p>

              <div className="space-y-2.5">
                <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3.5">
                  <div className="font-black text-sky-300 uppercase mb-1">1. Guest Mode (Instant Play)</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Jump straight into FFA, Squad Skirmish, Battle Royale, or Training drills without signing up. Guest scores stay unranked.
                  </p>
                </div>

                <div className="bg-slate-900/90 border border-amber-500/40 rounded-xl p-3.5 flex items-start gap-3">
                  <Trophy className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black text-amber-300 uppercase mb-1">2. Ranked Leaderboard (Obara Warrior Name + PIN)</div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      To protect your name on the Leaderboard, claim a unique <strong className="text-white">Obara Warrior Name + 4–12 digit PIN</strong> under the header login button. Save your one-time Recovery Key in case you ever forget your PIN.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                Pick a control preset below. You can adjust stick size, sensitivity, deadzone, and layout any time in <strong className="text-sky-300">Settings</strong> or the in-match <strong className="text-sky-300">Menu</strong>.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  {
                    id: 'standard' as const,
                    title: 'Standard Mobile',
                    desc: 'Balanced Move (Left) & Aim (Right) sticks',
                    icon: Smartphone,
                  },
                  {
                    id: 'large' as const,
                    title: 'Large Touch Pads',
                    desc: 'Bigger sticks & buttons with raised spacing',
                    icon: Smartphone,
                  },
                  {
                    id: 'lefty' as const,
                    title: 'Left-Handed Swap',
                    desc: 'Aim stick on Left, Move stick on Right',
                    icon: Sliders,
                  },
                  {
                    id: 'desktop' as const,
                    title: 'Keyboard & Mouse',
                    desc: 'Hide touch overlays on desktop PCs',
                    icon: Monitor,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = selectedPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applyPreset(opt.id)}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 min-h-[68px] ${
                        active
                          ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/40'
                          : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                      <div className="flex-1 min-w-0">
                        <div className="font-black text-white uppercase flex items-center justify-between gap-2">
                          <span>{opt.title}</span>
                          {active && <Check className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {onOpenCalibrationSettings && (
                <button
                  type="button"
                  onClick={() => completeAndClose(onOpenCalibrationSettings)}
                  className="w-full py-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-300 font-bold uppercase text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors min-h-[44px]"
                >
                  <Sliders className="w-4 h-4" />
                  <span>Open Full Control Calibration Lab</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-4 sm:px-6 py-4 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3 shrink-0 font-mono">
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="min-h-[44px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => completeAndClose()}
                className="min-h-[44px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Skip Guide
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                className="min-h-[44px] px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                {onStartPracticeRun && (
                  <button
                    type="button"
                    onClick={() => completeAndClose(onStartPracticeRun)}
                    className="min-h-[44px] px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-black" />
                    <span>Launch Practice</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => completeAndClose()}
                  className="min-h-[44px] px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <Check className="w-4 h-4" />
                  <span>Done</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
