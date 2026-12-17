import React from 'react';
import { createPortal } from 'react-dom';
import {
  Radio,
  Coins,
  Shield,
  Crosshair,
  Award,
  Zap,
  ShoppingBag,
  User,
  Users,
  Trophy,
  Volume2,
  VolumeX,
  Maximize2,
  LogOut,
  X,
  Eye,
  Sliders,
  Check,
  Compass,
  BookOpen,
  Gamepad2,
  Bug
} from 'lucide-react';
import { HeroDefinition } from '../types/game';

interface TacticalSATModalProps {
  isOpen: boolean;
  onClose: () => void;
  playerCoins: number;
  coinsEarnedMatch?: number;
  callsign: string;
  hero: HeroDefinition;
  playerHp?: number;
  playerArmor?: number;
  turretInventory: number;
  teleportCharges?: number;
  sectorNumber?: number;
  connectedPlayerCount?: number;
  maxCapacity?: number;
  ping: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenShop: () => void;
  onOpenLeaderboard: () => void;
  onOpenScoreboard: () => void;
  onOpenAuthModal: () => void;
  onFinishAndSync?: () => void;
  onReturnToMenu?: () => void;
  onOpenCalibration?: () => void;
  onOpenHowToPlay?: () => void;
  onOpenBugReport?: () => void;
  onOpenSkills?: () => void;
  equippedSkillsCount?: number;
  streamlinedHud: boolean;
  onToggleStreamlinedHud: () => void;
}

export const TacticalSATModal: React.FC<TacticalSATModalProps> = ({
  isOpen,
  onClose,
  playerCoins,
  coinsEarnedMatch = 0,
  callsign,
  hero,
  playerHp,
  playerArmor,
  turretInventory,
  teleportCharges = 5,
  sectorNumber = 8,
  connectedPlayerCount = 1,
  maxCapacity = 6,
  ping,
  isMuted,
  onToggleMute,
  onOpenShop,
  onOpenLeaderboard,
  onOpenScoreboard,
  onOpenAuthModal,
  onFinishAndSync,
  onReturnToMenu,
  onOpenCalibration,
  onOpenHowToPlay,
  onOpenBugReport,
  onOpenSkills,
  equippedSkillsCount = 0,
  streamlinedHud,
  onToggleStreamlinedHud,
}) => {
  if (!isOpen) return null;

  return createPortal(
    <div
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[70] pointer-events-auto bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain animate-in fade-in duration-150"
    >
      <div
        onWheel={(e) => e.stopPropagation()}
        className="bg-[#0a0f1d] border-2 border-sky-500/60 rounded-xl max-w-2xl w-full flex flex-col max-h-[90dvh] shadow-[0_0_50px_rgba(56,189,248,0.35)] text-white overflow-hidden pointer-events-auto"
      >
        {/* Terminal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-sky-500/30 bg-slate-950/90 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-sky-500/20 border border-sky-400 flex items-center justify-center text-sky-400 animate-pulse shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-widest text-sky-400 font-bold flex items-center gap-2 truncate">
                <span>TACTICAL SAT // PAUSE TERMINAL</span>
                <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[9px] shrink-0">
                  SECTOR {sectorNumber}
                </span>
              </div>
              <h2 className="text-base sm:text-xl font-black italic tracking-wide uppercase font-mono text-white truncate">
                TACTICAL PAUSE &amp; RECON HUB
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center justify-center shrink-0"
            title="Resume Combat (ESC)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SAT Main Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5 space-y-4 font-mono text-xs"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Top Intel Banner: Clean Screen Behavioral Notice */}
          <div className="bg-sky-950/40 border border-sky-500/40 rounded-lg p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Compass className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="text-[11px] text-sky-200">
                <span className="font-bold text-white">SCREEN CLUTTER PROTECTOR:</span> Tokens and status widgets are consolidated into this SAT so they never obscure crosshairs or block mouse aiming inputs.
              </div>
            </div>

            <button
              onClick={onToggleStreamlinedHud}
              className={`px-3 py-1.5 rounded text-[10px] font-mono font-bold tracking-wider uppercase border transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
                streamlinedHud
                  ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                  : 'bg-slate-850 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              {streamlinedHud ? <Check className="w-3 h-3" /> : <Sliders className="w-3 h-3" />}
              <span>{streamlinedHud ? 'MINIMAL HUD: ACTIVE' : 'MINIMAL HUD: OFF'}</span>
            </button>
          </div>

          {/* Token & Economy Vault */}
          <div className="bg-slate-900/80 border border-amber-500/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-400">
                <Coins className="w-4 h-4" />
                <span>COMBAT TOKENS & ARMORY CREDITS</span>
              </div>
              <button
                onClick={() => {
                  onClose();
                  onOpenShop();
                }}
                className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-mono font-black text-xs uppercase flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>OPEN ARMORY SHOP</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[9px] text-slate-400 uppercase">Total Tokens</div>
                <div className="text-xl font-black text-amber-400">
                  {playerCoins.toLocaleString()}
                </div>
              </div>

              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[9px] text-slate-400 uppercase">Tokens Earned (Match)</div>
                <div className="text-xl font-black text-emerald-400">
                  +{coinsEarnedMatch}
                </div>
              </div>

              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[9px] text-slate-400 uppercase">Turret Kits</div>
                <div className="text-xl font-black text-white">
                  {turretInventory} / 3
                </div>
              </div>

              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[9px] text-slate-400 uppercase">Warp Charges</div>
                <div className="text-xl font-black text-sky-400">
                  {teleportCharges} / 5
                </div>
              </div>
            </div>
          </div>

          {/* Obara Identity & Account */}
          <div className="bg-slate-900/80 border border-slate-700 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-sm font-bold text-sky-400">
                <User className="w-4 h-4" />
                <span>OBARA PROFILE &amp; ACCOUNT</span>
              </div>
              <button
                onClick={() => {
                  onClose();
                  onOpenAuthModal();
                }}
                className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 text-black font-mono font-black text-xs uppercase flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>OBARA ACCOUNT / PIN</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div>
                <span className="text-slate-400">WARRIOR NAME: </span>
                <span className="text-white font-black">{callsign}</span>
              </div>
              <div>
                <span className="text-slate-400">ACTIVE WARRIOR: </span>
                <span className="text-amber-400 font-bold">{hero.name}</span>
              </div>
              <div>
                <span className="text-slate-400">PRIMARY WEAPON: </span>
                <span className="text-slate-200">{hero.weaponName}</span>
              </div>
            </div>
          </div>

          {/* Tactical Quick Links & Sector Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={() => {
                onClose();
                onOpenLeaderboard();
              }}
              className="p-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-400 rounded-lg text-left transition-all cursor-pointer group"
            >
              <Trophy className="w-4 h-4 text-amber-400 mb-1 group-hover:scale-110 transition-transform" />
              <div className="text-[11px] font-bold text-white uppercase">Leaderboard</div>
              <div className="text-[9px] text-slate-400">Human-Only Rankings</div>
            </button>

            <button
              onClick={() => {
                onClose();
                onOpenScoreboard();
              }}
              className="p-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-400 rounded-lg text-left transition-all cursor-pointer group"
            >
              <Users className="w-4 h-4 text-sky-400 mb-1 group-hover:scale-110 transition-transform" />
              <div className="text-[11px] font-bold text-white uppercase">Arena Roster</div>
              <div className="text-[9px] text-slate-400">Match Warriors &amp; Rival Crews</div>
            </button>

            <button
              onClick={onToggleMute}
              className="p-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-left transition-all cursor-pointer group"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400 mb-1" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400 mb-1" />
              )}
              <div className="text-[11px] font-bold text-white uppercase">Combat Audio</div>
              <div className="text-[9px] text-slate-400">{isMuted ? 'Muted (M)' : 'Active (M)'}</div>
            </button>

            {onOpenSkills && (
              <button
                onClick={() => {
                  onClose();
                  onOpenSkills();
                }}
                className="p-3 bg-slate-900 hover:bg-slate-800 border border-amber-500/40 hover:border-amber-400 rounded-lg text-left transition-all cursor-pointer group"
              >
                <Zap className="w-4 h-4 text-amber-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-white uppercase">Combat Skills</div>
                <div className="text-[9px] text-amber-300">{equippedSkillsCount}/2 Equipped</div>
              </button>
            )}

            {onOpenCalibration && (
              <button
                onClick={() => {
                  onClose();
                  onOpenCalibration();
                }}
                className="p-3 bg-slate-900 hover:bg-slate-800 border border-sky-500/40 hover:border-sky-400 rounded-lg text-left transition-all cursor-pointer group"
              >
                <Gamepad2 className="w-4 h-4 text-sky-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-white uppercase">Controls</div>
                <div className="text-[9px] text-slate-400">Calibrate Sticks & Size</div>
              </button>
            )}

            {onOpenHowToPlay && (
              <button
                onClick={() => {
                  onClose();
                  onOpenHowToPlay();
                }}
                className="p-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-400 rounded-lg text-left transition-all cursor-pointer group"
              >
                <BookOpen className="w-4 h-4 text-amber-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-white uppercase">How to Play</div>
                <div className="text-[9px] text-slate-400">Combat & Rules Guide</div>
              </button>
            )}

            {onOpenBugReport && (
              <button
                onClick={() => {
                  onClose();
                  onOpenBugReport();
                }}
                className="p-3 bg-slate-900 hover:bg-slate-800 border border-amber-500/40 hover:border-amber-400 rounded-lg text-left transition-all cursor-pointer group"
              >
                <Bug className="w-4 h-4 text-amber-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-white uppercase">Report a Bug</div>
                <div className="text-[9px] text-slate-400">Send Issue &amp; Device Info</div>
              </button>
            )}

            {onFinishAndSync ? (
              <button
                onClick={() => {
                  onClose();
                  onFinishAndSync();
                }}
                className="p-3 bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/60 hover:border-emerald-400 rounded-lg text-left transition-all cursor-pointer group"
              >
                <Check className="w-4 h-4 text-emerald-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-emerald-300 uppercase">Finish & Sync</div>
                <div className="text-[9px] text-emerald-400/80">Submit Leaderboard Score</div>
              </button>
            ) : onReturnToMenu ? (
              <button
                onClick={() => {
                  onClose();
                  onReturnToMenu();
                }}
                className="p-3 bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500 rounded-lg text-left transition-all cursor-pointer group"
              >
                <LogOut className="w-4 h-4 text-rose-400 mb-1 group-hover:scale-110 transition-transform" />
                <div className="text-[11px] font-bold text-rose-300 uppercase">Exit Match</div>
                <div className="text-[9px] text-slate-400">Return to Menu</div>
              </button>
            ) : null}
          </div>

          {onFinishAndSync && onReturnToMenu && (
            <div className="flex justify-end">
              <button
                onClick={() => {
                  onClose();
                  onReturnToMenu();
                }}
                className="px-3 py-1.5 rounded bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500 text-rose-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Abort & Return to Menu</span>
              </button>
            </div>
          )}
        </div>

        {/* SAT Footer Controls */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[10px] font-mono text-slate-500 hidden sm:flex items-center gap-2">
            <span>Engine: <strong className="text-emerald-400">OSE Engine</strong> · Irete Labs</span>
            <span>•</span>
            <span>Press <kbd className="px-1 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">ESC</kbd> or <kbd className="px-1 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">P</kbd> to resume</span>
          </div>

          <button
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-mono font-black text-xs uppercase tracking-wider transition-all shadow-md cursor-pointer"
          >
            RESUME COMBAT
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
