import React, { useState, useEffect } from 'react';
import {
  Shield,
  Key,
  CheckCircle2,
  AlertCircle,
  X,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  UserPlus,
  LogIn,
  LifeBuoy,
  Coins,
  Crosshair,
  Award,
  Zap,
  Lock,
} from 'lucide-react';
import { PlayerProfile } from '../types/game';

interface OperativeAuthModalProps {
  isOpen?: boolean;
  currentCallsign: string;
  authenticatedCallsign?: string | null;
  hasPendingRunToSync?: boolean;
  onCallsignChange?: (newCallsign: string) => void;
  onClose: () => void;
  onLoginSuccess?: (profile: PlayerProfile, token?: string) => void;
  onLogout?: () => void;
  onProfileUpdated?: (profile: PlayerProfile) => void;
}

type AuthMode = 'signin' | 'register' | 'reset';

export const OperativeAuthModal: React.FC<OperativeAuthModalProps> = ({
  isOpen = true,
  currentCallsign,
  authenticatedCallsign = null,
  hasPendingRunToSync = false,
  onCallsignChange,
  onClose,
  onLoginSuccess,
  onLogout,
  onProfileUpdated,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [callsignInput, setCallsignInput] = useState(
    authenticatedCallsign || (currentCallsign && !/^(GUEST|AGENT)[_-]/i.test(currentCallsign) ? currentCallsign : '')
  );
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; blocked?: boolean } | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setPasscodeInput('');
    setConfirmPasscodeInput('');
    setRecoveryKeyInput('');

    fetch('/api/health')
      .then((res) => res.text())
      .then((txt) => {
        try {
          const health = JSON.parse(txt);
          if (health?.database?.error) {
            setDbWarning(health.database.error);
          } else {
            setDbWarning(null);
          }
        } catch {
          setDbWarning(null);
        }
      })
      .catch(() => {
        setDbWarning('Unable to reach game API server.');
      });

    if (authenticatedCallsign) {
      setCallsignInput(authenticatedCallsign);
      fetch(`/api/player/${encodeURIComponent(authenticatedCallsign)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.profile) setProfile(data.profile);
        })
        .catch(() => {});
    } else {
      setProfile(null);
      if (currentCallsign && !/^(GUEST|AGENT)[_-]/i.test(currentCallsign)) {
        setCallsignInput(currentCallsign);
      }
    }
  }, [authenticatedCallsign, currentCallsign, isOpen]);

  if (!isOpen) return null;

  const isSignedIn = Boolean(authenticatedCallsign);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCallsign = callsignInput.trim().toUpperCase();
    if (!cleanCallsign) {
      setFeedback({ type: 'error', message: 'Please enter a Warrior Name.' });
      return;
    }

    if (mode === 'register') {
      if (passcodeInput.trim().length < 4) {
        setFeedback({ type: 'error', message: 'Access PIN must be at least 4 characters.' });
        return;
      }
      if (passcodeInput.trim() !== confirmPasscodeInput.trim()) {
        setFeedback({ type: 'error', message: 'Access PINs do not match.' });
        return;
      }
    } else if (mode === 'signin') {
      if (passcodeInput.trim().length < 4) {
        setFeedback({ type: 'error', message: 'Enter your Access PIN (minimum 4 characters).' });
        return;
      }
    } else if (mode === 'reset') {
      if (!recoveryKeyInput.trim()) {
        setFeedback({ type: 'error', message: 'Enter your Recovery Key to reset your PIN.' });
        return;
      }
      if (passcodeInput.trim().length < 4) {
        setFeedback({ type: 'error', message: 'New Access PIN must be at least 4 characters.' });
        return;
      }
    }

    setIsLoading(true);
    setFeedback(null);

    try {
      const endpoint =
        mode === 'register'
          ? '/api/auth/register'
          : mode === 'reset'
          ? '/api/auth/reset-pin'
          : '/api/auth/login';

      const payload =
        mode === 'reset'
          ? {
              callsign: cleanCallsign,
              recoveryKey: recoveryKeyInput.trim(),
              newPasscode: passcodeInput.trim(),
            }
          : {
              callsign: cleanCallsign,
              passcode: passcodeInput.trim(),
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }

      if (!data) {
        setFeedback({
          type: 'error',
          message: `Auth server returned HTTP ${res.status}. Verify /api routes and environment variables.`,
        });
        return;
      }

      if (data.success && data.profile) {
        const verifiedName = data.profile.callsign.toUpperCase();
        setProfile(data.profile);
        setPasscodeInput('');
        setConfirmPasscodeInput('');
        setRecoveryKeyInput('');
        if (data.recoveryKey) {
          setIssuedRecoveryKey(data.recoveryKey);
        }

        onCallsignChange?.(verifiedName);
        onLoginSuccess?.(data.profile, data.token);
        onProfileUpdated?.(data.profile);

        setFeedback({
          type: 'success',
          message:
            mode === 'register'
              ? `Obara Warrior [${verifiedName}] created! Your runs now qualify for the Leaderboard.`
              : mode === 'reset'
              ? `PIN updated for [${verifiedName}]. Save your new Recovery Key below.`
              : `Signed in as [${verifiedName}]. Leaderboard sync enabled!`,
        });
      } else {
        setFeedback({
          type: 'error',
          blocked: res.status === 423 || Boolean(data.blocked),
          message:
            data.error ||
            `Authentication failed (HTTP ${res.status}). Check your Warrior Name and PIN.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message
          ? `Connection error: ${err.message}`
          : 'Unable to reach /api/auth service. Check your server and connection.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogoutClick = () => {
    setProfile(null);
    setIssuedRecoveryKey(null);
    setPasscodeInput('');
    setConfirmPasscodeInput('');
    onLogout?.();
    setFeedback({
      type: 'success',
      message: 'Signed out. Switched back to unranked Guest mode.',
    });
  };

  const handleCopyRecoveryKey = () => {
    if (!issuedRecoveryKey) return;
    navigator.clipboard.writeText(issuedRecoveryKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#090e18] border border-slate-700/80 rounded-xl max-w-xl w-full flex flex-col max-h-[90dvh] shadow-[0_0_50px_rgba(0,0,0,0.85)] text-white overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-sky-500/10 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-sky-400 font-bold flex items-center gap-2">
                <span>OBARA IDENTITY</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                    isSignedIn
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                      : 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {isSignedIn ? 'VERIFIED • RANKED' : 'GUEST • UNRANKED'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black italic tracking-wide uppercase font-mono text-white">
                OBARA ACCOUNT &amp; PIN
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-5 space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {dbWarning && (
            <div className="p-3 rounded-lg border border-amber-500/60 bg-amber-950/50 text-amber-200 text-xs font-mono flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-bold text-amber-300 uppercase">Database Diagnostic</div>
                <div className="mt-0.5 leading-relaxed">{dbWarning}</div>
              </div>
            </div>
          )}

          {/* Plain-language explanation */}
          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] font-mono text-slate-300 leading-relaxed space-y-1">
            <div className="text-sky-400 font-bold uppercase flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>Leaderboard Entry Requires a Warrior Name + PIN</span>
            </div>
            <p className="text-slate-400">
              Anyone can play solo as a Guest, but only PIN-verified Obara Warriors keep their unique Warrior Name and post scores to the Global &amp; Sector 8 Leaderboards. Five wrong PIN attempts will permanently block the account.
            </p>
            {hasPendingRunToSync && !isSignedIn && (
              <p className="text-amber-300 font-bold pt-1">
                Sign in or create an Obara Profile below to immediately submit your finished run to the Leaderboard.
              </p>
            )}
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-mono flex items-start gap-2.5 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300'
                  : feedback.blocked
                  ? 'bg-red-950/80 border-red-500 text-red-200 shadow-[0_0_20px_rgba(239,68,68,0.25)]'
                  : 'bg-rose-950/60 border-rose-500 text-rose-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1.5">
                {feedback.blocked && (
                  <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                    ACCOUNT PERMANENTLY BLOCKED (5 FAILED PIN ATTEMPTS)
                  </div>
                )}
                <div>{feedback.message}</div>
                {feedback.blocked && (
                  <a
                    href="mailto:oyekumonster.support@gmail.com?subject=Obara%20Account%20Unlock%20Request"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-black text-[11px] uppercase"
                  >
                    Email oyekumonster.support@gmail.com
                  </a>
                )}
              </div>
            </div>
          )}

          {/* One-Time Recovery Key Display after Register / PIN Reset */}
          {issuedRecoveryKey && (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/60 space-y-2.5 font-mono">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-300 uppercase flex items-center gap-1.5">
                  <LifeBuoy className="w-4 h-4" />
                  <span>SAVE YOUR ONE-TIME RECOVERY KEY</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRecoveryKey}
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey ? 'COPIED' : 'COPY KEY'}</span>
                </button>
              </div>
              <div className="bg-black/70 border border-amber-500/40 rounded-lg px-3 py-2 text-center text-base font-black tracking-widest text-amber-200 select-all">
                {issuedRecoveryKey}
              </div>
              <p className="text-[10px] text-amber-200/80 leading-relaxed">
                Store this key somewhere safe. If you ever forget your Access PIN, use &quot;Forgot PIN&quot; with this Recovery Key to reset access.
              </p>
            </div>
          )}

          {/* Active Signed-In Profile Card */}
          {isSignedIn && profile && (
            <div className="p-4 rounded-xl bg-slate-900/90 border border-emerald-500/40 shadow-lg space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-sky-500/20 border border-sky-500 flex items-center justify-center font-mono font-black text-sky-400 text-base">
                    {profile.callsign.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-[10px] font-mono text-emerald-400 uppercase tracking-wider font-bold">
                      VERIFIED OBARA WARRIOR
                    </div>
                    <div className="text-lg font-black font-mono text-white tracking-wide">
                      {profile.callsign.toUpperCase()}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogoutClick}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>SIGN OUT</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
                <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800 text-center">
                  <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                    <Coins className="w-3 h-3 text-amber-400" />
                    <span>TOKENS</span>
                  </div>
                  <div className="text-sm font-black font-mono text-amber-400">
                    {profile.tokens.toLocaleString()}
                  </div>
                </div>

                <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800 text-center">
                  <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                    <Zap className="w-3 h-3 text-sky-400" />
                    <span>WARPS</span>
                  </div>
                  <div className="text-sm font-black font-mono text-sky-400">
                    {profile.teleportCharges ?? 5} / 5
                  </div>
                </div>

                <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800 text-center">
                  <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                    <Crosshair className="w-3 h-3 text-rose-400" />
                    <span>K / D</span>
                  </div>
                  <div className="text-sm font-black font-mono text-white">
                    {(profile.kills / Math.max(1, profile.deaths)).toFixed(2)}
                  </div>
                </div>

                <div className="bg-slate-950/70 p-2 rounded-lg border border-slate-800 text-center">
                  <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                    <Award className="w-3 h-3 text-emerald-400" />
                    <span>WINS</span>
                  </div>
                  <div className="text-sm font-black font-mono text-emerald-400">
                    {profile.wins}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Mode Tabs: Sign In / Create Operative / Forgot PIN */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setFeedback(null);
              }}
              className={`px-2.5 py-2 rounded-lg text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer border transition-all ${
                mode === 'signin'
                  ? 'bg-sky-500 text-black border-sky-400'
                  : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>SIGN IN</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('register');
                setFeedback(null);
              }}
              className={`px-2.5 py-2 rounded-lg text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer border transition-all ${
                mode === 'register'
                  ? 'bg-amber-500 text-black border-amber-400'
                  : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>CREATE NEW</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setFeedback(null);
              }}
              className={`px-2.5 py-2 rounded-lg text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer border transition-all ${
                mode === 'reset'
                  ? 'bg-emerald-500 text-black border-emerald-400'
                  : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
              }`}
            >
              <LifeBuoy className="w-3.5 h-3.5" />
              <span>FORGOT PIN</span>
            </button>
          </div>

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                Warrior Name (3–16 chars: A-Z, 0-9, _ or -)
              </label>
              <input
                type="text"
                maxLength={16}
                value={callsignInput}
                onChange={(e) => setCallsignInput(e.target.value.toUpperCase())}
                placeholder="e.g. OYEKU_WARRIOR"
                className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-3 py-2 text-sm font-mono text-white uppercase tracking-wider outline-none transition-colors"
              />
            </div>

            {mode === 'reset' && (
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                  Recovery Key
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={recoveryKeyInput}
                  onChange={(e) => setRecoveryKeyInput(e.target.value.toUpperCase())}
                  placeholder="KZ-XXXX-XXXX-XXXX"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-lg px-3 py-2 text-sm font-mono text-white uppercase tracking-wider outline-none transition-colors"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                {mode === 'reset' ? 'New Access PIN (4–24 characters)' : 'Access PIN (Required, 4–24 characters)'}
              </label>
              <input
                type="password"
                maxLength={24}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={mode === 'register' ? 'Choose a private PIN...' : 'Enter your Access PIN...'}
                className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none transition-colors"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                  Confirm Access PIN
                </label>
                <input
                  type="password"
                  maxLength={24}
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="Re-enter PIN..."
                  className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none transition-colors"
                />
                <p className="text-[10px] font-mono text-slate-500 mt-1">
                  Obara profile creation is rate-limited (max 3 new profiles per hour) to keep leaderboards fair.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-mono font-black text-xs uppercase tracking-wider transition-all shadow-md cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Key className="w-3.5 h-3.5" />}
              <span>
                {mode === 'register'
                  ? 'CREATE OBARA PROFILE & CLAIM NAME'
                  : mode === 'reset'
                  ? 'RESET PIN & SIGN IN'
                  : 'SIGN IN TO OBARA ACCOUNT'}
              </span>
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-mono font-bold transition-colors cursor-pointer"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};
