import React from 'react';
import { ShieldCheck, FileText, Lock, RotateCcw, X, Mail, Bug } from 'lucide-react';
import { MONITORING_CONFIG } from '../utils/monitoring';

export type LegalTab = 'terms' | 'privacy' | 'refund';

interface LegalModalProps {
  isOpen: boolean;
  activeTab: LegalTab;
  onSelectTab: (tab: LegalTab) => void;
  onClose: () => void;
  onOpenBugReport?: () => void;
}

export const SKILL_BASED_DISCLOSURE =
  'Oyeku Killzone 0 is a skill-based tactical shooter with no real-money betting, no gambling, and no crypto or NFTs. All packs, coins, and cosmetics are virtual items for in-game use only—non-transferable, non-withdrawable, and carrying zero real-world monetary value.';

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  activeTab,
  onSelectTab,
  onClose,
  onOpenBugReport,
}) => {
  if (!isOpen) return null;

  const supportEmail = MONITORING_CONFIG.supportEmail;
  const lastUpdated = 'December 17, 2026';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="bg-[#080d19] border-2 border-slate-700 rounded-xl max-w-3xl w-full flex flex-col max-h-[90dvh] shadow-2xl text-slate-200 overflow-hidden font-mono">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
              OYEKU KILLZONE 0 · IRETE LABS
            </div>
            <h2 id="legal-modal-title" className="text-base sm:text-xl font-black uppercase text-white truncate">
              Legal &amp; Store Policies
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close Policies"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-800 bg-slate-950/60 flex items-center gap-2 overflow-x-auto shrink-0">
          {[
            { id: 'terms' as LegalTab, label: 'Terms of Service', Icon: FileText },
            { id: 'privacy' as LegalTab, label: 'Privacy Policy', Icon: Lock },
            { id: 'refund' as LegalTab, label: 'Refund Policy', Icon: RotateCcw },
          ].map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-black border border-amber-400'
                    : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Policy Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-6 space-y-5 text-xs leading-relaxed font-sans text-slate-300"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Always-visible explicit skill-based & non-cashable statement */}
          <div className="bg-emerald-950/35 border border-emerald-500/40 rounded-xl p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-mono font-black uppercase text-emerald-300 mb-1">
                Skill-Based Game &amp; Virtual Goods Notice
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                {SKILL_BASED_DISCLOSURE}
              </p>
            </div>
          </div>

          {activeTab === 'terms' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-base font-black uppercase text-white font-mono">
                  Terms of Service
                </h3>
                <span className="text-[11px] font-mono text-slate-400">Updated {lastUpdated}</span>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  1. Acceptance of Terms
                </h4>
                <p>
                  Oyeku Killzone 0 is operated by Irete Labs. By accessing, playing, or creating an Obara Warrior Name in Oyeku Killzone 0, you agree to be bound by these Terms of Service and all applicable laws. If you are under 18 (or the age of majority in your region), you must have permission from a parent or legal guardian.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  2. Skill-Based Tactical Shooter (No Gambling or Crypto)
                </h4>
                <p>
                  Oyeku Killzone 0 is strictly a skill-based tactical shooter. Match scores, eliminations, and leaderboard positions are determined solely by player skill and gameplay. The game contains no real-money betting, no wagering, no gambling mechanics, no cash-out prizes, and no cryptocurrencies, tokens on a blockchain, or NFTs.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  3. Virtual Currency, Coin Packs &amp; Digital Cosmetics
                </h4>
                <p>
                  All coin packs, in-game coins, weapons, skins, trails, camos, emblems, turrets, and other digital goods available in Oyeku Killzone 0 are virtual entertainment items licensed for use solely within the game. They are non-transferable, non-tradable, non-withdrawable, and have zero real-world monetary value. You may not sell, trade, gift for cash, or attempt to cash out any virtual currency or items outside the game.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  4. Obara Accounts &amp; Fair Play
                </h4>
                <p>
                  You are responsible for safeguarding your Obara Warrior Name, PIN, and recovery key. Automated scripts, aimbots, speed hacks, score manipulation, harassment, or exploiting bugs to gain unfair advantages are strictly prohibited and may result in leaderboard removal or account suspension without refund.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  5. Game Updates &amp; Availability
                </h4>
                <p>
                  Irete Labs may update, rebalance weapons or stats, rotate maps, or modify features at any time to keep the game fair and stable. The service is provided on an &quot;as is&quot; and &quot;as available&quot; basis.
                </p>
              </div>
            </section>
          )}

          {activeTab === 'privacy' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-base font-black uppercase text-white font-mono">
                  Privacy Policy
                </h3>
                <span className="text-[11px] font-mono text-slate-400">Updated {lastUpdated}</span>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  1. Information We Collect
                </h4>
                <p>
                  When you play Oyeku Killzone 0, we store your chosen Obara Warrior Name, hashed PIN (never plaintext), match statistics (kills, deaths, wins, XP, rank tier), and unlocked cosmetics/loadouts to keep your progress and leaderboard standings intact. If you submit a bug report, we receive the details you write plus basic technical diagnostics (browser, device type, screen resolution, and game mode).
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  2. Crash Diagnostics &amp; Aggregate Analytics
                </h4>
                <p>
                  We use Sentry error monitoring to detect crashes and fix gameplay bugs automatically, and may use privacy-friendly visitor analytics (such as Cloudflare Web Analytics or GoatCounter) to measure aggregate traffic without selling or sharing personal profiles with advertisers.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  3. Payments &amp; Third-Party Checkout
                </h4>
                <p>
                  Any real-money purchase of virtual coin packs or bundles is processed through an authorized third-party merchant of record (such as Tebex). Irete Labs does not collect, process, or store your full payment card or bank account details.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  4. Browser Storage &amp; Controls
                </h4>
                <p>
                  We use browser localStorage and sessionStorage to remember your audio mute setting, touch-control calibration, and local loadout state. Clearing browser storage resets local guest preferences.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  5. Data Deletion Requests
                </h4>
                <p>
                  You may request deletion of your Obara Warrior Name data at any time by contacting Player Support with your exact Warrior Name and proof of ownership.
                </p>
              </div>
            </section>
          )}

          {activeTab === 'refund' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-base font-black uppercase text-white font-mono">
                  Refund Policy
                </h3>
                <span className="text-[11px] font-mono text-slate-400">Updated {lastUpdated}</span>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  1. Instant Digital Delivery
                </h4>
                <p>
                  Purchases in Oyeku Killzone 0 grant virtual coins, packs, or cosmetic licenses that are delivered digitally to your Obara account as soon as payment is confirmed. Because digital virtual goods are delivered immediately, all completed purchases are final and non-refundable, except in the cases listed below or where required by applicable consumer protection law.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  2. When a Refund or Correction Applies
                </h4>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Non-Delivery:</strong> Your payment succeeded, but the virtual pack or coins did not arrive in your account.
                  </li>
                  <li>
                    <strong>Duplicate Charge:</strong> A technical billing error charged you more than once for the same order.
                  </li>
                  <li>
                    <strong>Unauthorized Transaction:</strong> Confirmed fraudulent billing reviewed with our payment processor.
                  </li>
                </ul>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  3. How to Request Support or a Refund Review
                </h4>
                <p>
                  Before filing a bank dispute or chargeback, please contact Support (or our checkout provider&apos;s order support) with your <strong>Obara Warrior Name</strong>, <strong>Order / Transaction ID</strong>, and the <strong>date of purchase</strong>. Verified non-delivery issues are resolved promptly by crediting the missing items or issuing a refund.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-white uppercase font-mono text-[11px] mb-1">
                  4. No Cash Value or Withdrawals
                </h4>
                <p>
                  Virtual coins, weapons, and cosmetics cannot be exchanged, sold, transferred between players, or withdrawn for real money.
                </p>
              </div>
            </section>
          )}

          {/* Support Contact Block */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="text-[11px] font-mono font-bold uppercase text-amber-400">
              Player Support &amp; Policy Inquiries
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {supportEmail ? (
                <a
                  href={`mailto:${supportEmail}`}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 font-mono font-bold inline-flex items-center gap-2"
                >
                  <Mail className="w-4 h-4" />
                  <span>{supportEmail}</span>
                </a>
              ) : (
                <span className="text-slate-400 font-mono">
                  Support is available directly through our in-game Bug &amp; Support Terminal{MONITORING_CONFIG.discordUrl ? ' or Discord' : ''}.
                </span>
              )}

              {onOpenBugReport && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBugReport();
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-mono font-bold uppercase text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bug className="w-3.5 h-3.5" />
                  <span>Open Support / Bug Form</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
