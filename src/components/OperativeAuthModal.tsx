import React, { useState, useEffect } from 'react';
import {
  Shield,
  Key,
  Database,
  CheckCircle2,
  AlertCircle,
  X,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  User,
  Coins,
  Crosshair,
  Award,
  Zap,
  Server
} from 'lucide-react';
import { PlayerProfile } from '../types/game';

interface OperativeAuthModalProps {
  isOpen?: boolean;
  currentCallsign: string;
  onCallsignChange?: (newCallsign: string) => void;
  onClose: () => void;
  onLoginSuccess?: (profile: PlayerProfile) => void;
  onProfileUpdated?: (profile: PlayerProfile) => void;
}

export const OperativeAuthModal: React.FC<OperativeAuthModalProps> = ({
  isOpen = true,
  currentCallsign,
  onCallsignChange,
  onClose,
  onLoginSuccess,
  onProfileUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'account' | 'supabase_intel'>('account');
  const [callsignInput, setCallsignInput] = useState(currentCallsign || '');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [dbStatus, setDbStatus] = useState<{
    connected: boolean;
    provider: string;
    hasUrl: boolean;
    hasKey: boolean;
    urlPreview?: string;
  }>({
    connected: false,
    provider: 'Checking...',
    hasUrl: false,
    hasKey: false,
  });
  const [copiedSql, setCopiedSql] = useState(false);
  const [sqlSchema, setSqlSchema] = useState('');

  // Fetch Supabase status & active profile when open
  useEffect(() => {
    if (!isOpen) return;
    setCallsignInput(currentCallsign || '');
    setFeedback(null);

    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.success) {
          setDbStatus({
            connected: data.connected,
            provider: data.provider,
            hasUrl: data.hasUrl,
            hasKey: data.hasKey,
            urlPreview: data.urlPreview,
          });
        }
      })
      .catch(() => {});

    fetch('/api/database/schema')
      .then((res) => res.text())
      .then((text) => setSqlSchema(text))
      .catch(() => {});

    if (currentCallsign) {
      loadProfile(currentCallsign);
    }
  }, [currentCallsign, isOpen]);

  if (!isOpen) return null;

  const loadProfile = async (sign: string) => {
    try {
      const res = await fetch(`/api/player/${encodeURIComponent(sign)}`);
      const data = await res.json();
      if (data && data.profile) {
        setProfile(data.profile);
      }
    } catch (e) {
      console.warn('Could not load profile:', e);
    }
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!callsignInput.trim()) {
      setFeedback({ type: 'error', message: 'Please enter an operative callsign.' });
      return;
    }

    setIsLoading(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callsign: callsignInput.trim(),
          passcode: passcodeInput.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (data.success && data.profile) {
        const cleanName = data.profile.callsign.toUpperCase();
        setProfile(data.profile);
        onCallsignChange?.(cleanName);
        onLoginSuccess?.(data.profile);
        onProfileUpdated?.(data.profile);

        setFeedback({
          type: 'success',
          message: data.isNew
            ? `New Operative [${cleanName}] registered and linked to persistent leaderboard database!`
            : `Operative [${cleanName}] authenticated successfully. Standings synchronized!`,
        });
        setPasscodeInput('');
      } else {
        setFeedback({
          type: 'error',
          message: data.error || 'Authentication failed. Please verify credentials.',
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Network connection failed.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    const guestName = `GUEST_${Math.floor(1000 + Math.random() * 9000)}`;
    setCallsignInput(guestName);
    onCallsignChange?.(guestName);
    try {
      sessionStorage.setItem('be_player_name', guestName);
      localStorage.setItem('be_player_name', guestName);
    } catch {}
    setProfile(null);
    setFeedback({
      type: 'success',
      message: 'Signed out of operative account. Switched to temporary guest profile.',
    });
  };

  const handleCopySql = () => {
    if (sqlSchema) {
      navigator.clipboard.writeText(sqlSchema);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 select-none">
      <div className="bg-[#090e18] border border-slate-700/80 rounded-xl max-w-2xl w-full flex flex-col max-h-[90vh] shadow-[0_0_50px_rgba(0,0,0,0.85)] text-white overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-sky-500/10 border border-sky-500/40 flex items-center justify-center text-sky-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-sky-400 font-bold flex items-center gap-2">
                <span>IDENTITY & PERSISTENCE TERMINAL</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                    dbStatus.connected
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                      : 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {dbStatus.connected ? 'SUPABASE SYNC LIVE' : 'LOCAL STORE ACTIVE'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black italic tracking-wide uppercase font-mono text-white">
                OPERATIVE AUTHENTICATION
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-800 bg-slate-950/90 flex gap-2">
          <button
            onClick={() => setActiveTab('account')}
            className={`px-3.5 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'account'
                ? 'bg-sky-500 text-black border border-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.4)]'
                : 'bg-slate-850 text-slate-400 hover:text-white border border-slate-700'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>OPERATIVE PROFILE</span>
          </button>
          <button
            onClick={() => setActiveTab('supabase_intel')}
            className={`px-3.5 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'supabase_intel'
                ? 'bg-sky-500 text-black border border-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.4)]'
                : 'bg-slate-850 text-slate-400 hover:text-white border border-slate-700'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>SUPABASE PERSISTENCE & SCHEMA</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-mono flex items-start gap-2.5 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300'
                  : 'bg-rose-950/60 border-rose-500 text-rose-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="space-y-4">
              {/* Profile Card if logged in */}
              {profile && (
                <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-700/80 shadow-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg bg-sky-500/20 border border-sky-500 flex items-center justify-center font-mono font-black text-sky-400 text-lg">
                        {profile.callsign.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                          AUTHENTICATED OPERATIVE
                        </div>
                        <div className="text-lg font-black font-mono text-white tracking-wide">
                          {profile.callsign.toUpperCase()}
                        </div>
                        <div className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>ACID Persistence Verified across all sectors</span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handleLogout}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Switch operative callsign"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>LOGOUT</span>
                    </button>
                  </div>

                  {/* Quick Vitals Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
                    <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                        <Coins className="w-3 h-3 text-amber-400" />
                        <span>COMBAT TOKENS</span>
                      </div>
                      <div className="text-base font-black font-mono text-amber-400">
                        {profile.tokens.toLocaleString()}
                      </div>
                    </div>

                    <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                        <Zap className="w-3 h-3 text-sky-400" />
                        <span>WARP CHARGES</span>
                      </div>
                      <div className="text-base font-black font-mono text-sky-400">
                        {profile.teleportCharges ?? 5} / 5
                      </div>
                    </div>

                    <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                        <Crosshair className="w-3 h-3 text-rose-400" />
                        <span>K / D RATIO</span>
                      </div>
                      <div className="text-base font-black font-mono text-white">
                        {(profile.kills / Math.max(1, profile.deaths)).toFixed(2)}
                      </div>
                    </div>

                    <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase flex items-center justify-center gap-1">
                        <Award className="w-3 h-3 text-emerald-400" />
                        <span>TOTAL WINS</span>
                      </div>
                      <div className="text-base font-black font-mono text-emerald-400">
                        {profile.wins}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Login/Register Form */}
              <form onSubmit={handleLogin} className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3.5">
                <div className="text-xs font-mono font-bold uppercase text-slate-300 flex items-center gap-2">
                  <Key className="w-3.5 h-3.5 text-sky-400" />
                  <span>SIGN IN OR REGISTER OPERATIVE CALLSIGN</span>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Operative Callsign (Username / Primary Key)
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={callsignInput}
                      onChange={(e) => setCallsignInput(e.target.value.toUpperCase())}
                      placeholder="e.g. VANGUARD_8"
                      className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-3 py-2 text-sm font-mono text-white uppercase tracking-wider outline-none transition-colors"
                    />
                    <p className="text-[10px] font-mono text-slate-500 mt-1">
                      Unique identifier that links directly to your Supabase `player_profiles` record.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                      Security Passcode / Access PIN (Optional)
                    </label>
                    <input
                      type="password"
                      maxLength={24}
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      placeholder="Enter access PIN to protect account..."
                      className="w-full bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg px-3 py-2 text-sm font-mono text-white outline-none transition-colors"
                    />
                    <p className="text-[10px] font-mono text-slate-500 mt-1">
                      Add a PIN to prevent other operatives on public machines from using your callsign.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="flex-1 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-mono font-black text-xs uppercase tracking-wider transition-all shadow-md cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Key className="w-3.5 h-3.5" />}
                    <span>AUTHENTICATE / LINK PROFILE</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const randName = `ALPHA_${Math.floor(100 + Math.random() * 900)}`;
                      setCallsignInput(randName);
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs cursor-pointer border border-slate-700"
                    title="Generate Tactical Name"
                  >
                    🎲 RANDOM
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'supabase_intel' && (
            <div className="space-y-4 font-mono text-xs">
              {/* Architecture Explanation */}
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-700 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-sky-400">
                  <Server className="w-4 h-4" />
                  <span>HOW OPERATIVE PROGRESS PERSISTS TO SUPABASE</span>
                </div>
                <p className="text-slate-300 text-xs leading-relaxed">
                  Every player action in the arena is governed by strict, server-side data integrity:
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-slate-400 pl-1 text-[11px]">
                  <li>
                    <strong className="text-white">Callsign Binding:</strong> The callsign you register serves as the primary key (`callsign` / `user_id`) in PostgreSQL tables `player_profiles` and `players`.
                  </li>
                  <li>
                    <strong className="text-white">Server-Side Proxy Security:</strong> All token balances, bounties, and tournament kills are processed through hardened server endpoints (`/api/player/*`), keeping your database credentials safe from the browser.
                  </li>
                  <li>
                    <strong className="text-white">ACID Persistence:</strong> Match completions, Sector 8 telemetry, and tournament scores are immediately written to Supabase with real-time replication.
                  </li>
                  <li>
                    <strong className="text-white">Zero Bot Pollution:</strong> Bots are strictly filtered on both the server and client so they never pollute your database leaderboards.
                  </li>
                </ul>
              </div>

              {/* Live Connection Diagnostics */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="text-[10px] uppercase text-slate-500 font-bold">DATABASE CONNECTIVITY STATUS</div>
                <div className="flex items-center justify-between bg-slate-900/90 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-slate-300">ACTIVE STORAGE ENGINE:</span>
                  <span className={`font-bold ${dbStatus.connected ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {dbStatus.provider}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-slate-300">SUPABASE CREDENTIALS DETECTED:</span>
                  <span className={`font-bold ${dbStatus.hasUrl && dbStatus.hasKey ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {dbStatus.hasUrl && dbStatus.hasKey ? 'YES (CONFIGURED)' : 'NOT DETECTED (FALLBACK ACTIVE)'}
                  </span>
                </div>
              </div>

              {/* Copyable SQL Schema */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase text-slate-400 font-bold">
                    POSTGRESQL DDL MIGRATION SCRIPT
                  </span>
                  <button
                    onClick={handleCopySql}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-400 border border-sky-500/30 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'COPIED TO CLIPBOARD' : 'COPY SQL'}</span>
                  </button>
                </div>
                <pre className="bg-black/80 border border-slate-800 p-3 rounded-lg text-[10px] text-slate-400 font-mono overflow-x-auto max-h-48 whitespace-pre-wrap">
                  {sqlSchema || 'Loading database schema...'}
                </pre>
                <p className="text-[10px] text-slate-500">
                  Execute this SQL in your Supabase project's SQL Editor to instantiate all tables and indexes.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-mono font-bold transition-colors cursor-pointer"
          >
            DISMISS TERMINAL
          </button>
        </div>
      </div>
    </div>
  );
};
