import React, { useMemo, useState } from 'react';
import {
  Bug,
  X,
  ExternalLink,
  Copy,
  Check,
  MessageSquare,
  Send,
  MonitorSmartphone,
  Mail,
} from 'lucide-react';
import {
  BugSeverity,
  MONITORING_CONFIG,
  buildPrefilledFormUrl,
  formatBugReportTemplate,
  getDeviceDiagnostics,
  isSentryConfigured,
  submitBugReportToSentry,
} from '../utils/monitoring';

interface BugReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BugReportModal: React.FC<BugReportModalProps> = ({ isOpen, onClose }) => {
  const [severity, setSeverity] = useState<BugSeverity>('high');
  const [whatHappened, setWhatHappened] = useState('');
  const [expected, setExpected] = useState('');
  const [email, setEmail] = useState('');
  const [copied, setCopied] = useState(false);
  const [sentToSentry, setSentToSentry] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const diagnostics = useMemo(() => {
    if (!isOpen) return null;
    return getDeviceDiagnostics();
  }, [isOpen]);

  if (!isOpen || !diagnostics) return null;

  const payload = { severity, whatHappened, expected, email };
  const prefilledFormUrl = MONITORING_CONFIG.bugReportUrl
    ? buildPrefilledFormUrl(MONITORING_CONFIG.bugReportUrl, payload)
    : '';
  const sentryEnabled = isSentryConfigured();
  const discordUrl = MONITORING_CONFIG.discordUrl;

  const handleCopyTemplate = async () => {
    const text = formatBugReportTemplate(payload);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setErrorNotice(null);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorNotice('Could not access clipboard automatically. Please select and copy the details manually.');
    }
  };

  const handleSubmitDiagnostics = (e: React.FormEvent) => {
    e.preventDefault();
    if (!whatHappened.trim()) {
      setErrorNotice('Please describe what happened before sending diagnostics.');
      return;
    }
    setErrorNotice(null);
    const ok = submitBugReportToSentry(payload);
    if (ok) {
      setSentToSentry(true);
    }
  };

  const handleClose = () => {
    setSentToSentry(false);
    setErrorNotice(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bug-report-title"
    >
      <div className="bg-[#080d19] border-2 border-amber-500/50 rounded-xl max-w-xl w-full flex flex-col max-h-[90dvh] shadow-[0_0_50px_rgba(245,158,11,0.2)] text-slate-100 overflow-hidden font-mono">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/50 flex items-center justify-center text-amber-400 shrink-0">
              <Bug className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
                PLAYER SUPPORT &amp; DIAGNOSTICS
              </div>
              <h2 id="bug-report-title" className="text-base sm:text-lg font-black uppercase text-white truncate">
                Report a Bug
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close Bug Report"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmitDiagnostics}
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5 space-y-4 text-xs"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Priority Selector (Critical / High / Later) */}
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-300 mb-2">
              Impact Severity
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'critical' as BugSeverity, label: 'Critical', hint: "Won't load / play" },
                { id: 'high' as BugSeverity, label: 'High', hint: 'Breaks gameplay' },
                { id: 'later' as BugSeverity, label: 'Later', hint: 'Visual / minor' },
              ].map((item) => {
                const active = severity === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSeverity(item.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? item.id === 'critical'
                          ? 'bg-rose-950/60 border-rose-500 text-rose-200'
                          : item.id === 'high'
                          ? 'bg-amber-950/60 border-amber-500 text-amber-200'
                          : 'bg-sky-950/60 border-sky-500 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-black uppercase text-[11px]">{item.label}</div>
                    <div className="text-[10px] opacity-80 truncate">{item.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* What happened */}
          <div>
            <label htmlFor="bug-what-happened" className="block text-[11px] font-bold uppercase text-slate-300 mb-1.5">
              What happened?
            </label>
            <textarea
              id="bug-what-happened"
              rows={3}
              value={whatHappened}
              onChange={(e) => {
                setWhatHappened(e.target.value);
                setSentToSentry(false);
              }}
              maxLength={1000}
              placeholder="Example: Pressed Space to dash near a wall and got stuck..."
              className="w-full bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-lg p-3 text-xs text-white placeholder:text-slate-500 outline-none resize-y"
            />
          </div>

          {/* What you expected */}
          <div>
            <label htmlFor="bug-expected" className="block text-[11px] font-bold uppercase text-slate-300 mb-1.5">
              What did you expect?
            </label>
            <textarea
              id="bug-expected"
              rows={2}
              value={expected}
              onChange={(e) => {
                setExpected(e.target.value);
                setSentToSentry(false);
              }}
              maxLength={600}
              placeholder="Example: Warrior should stop cleanly at the wall edge."
              className="w-full bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-lg p-3 text-xs text-white placeholder:text-slate-500 outline-none resize-y"
            />
          </div>

          {/* Optional Email */}
          <div>
            <label htmlFor="bug-email" className="block text-[11px] font-bold uppercase text-slate-300 mb-1.5">
              Email (Optional — for follow-up)
            </label>
            <input
              id="bug-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@example.com"
              className="w-full min-h-[44px] bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none"
            />
          </div>

          {/* Auto-captured Device & Match Snapshot */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-sky-400">
              <MonitorSmartphone className="w-3.5 h-3.5" />
              <span>Attached Device &amp; Session Snapshot</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-300 tabular-nums">
              <div>
                <span className="text-slate-500">Device: </span>
                <span>{diagnostics.device}</span>
              </div>
              <div>
                <span className="text-slate-500">Browser: </span>
                <span>{diagnostics.browser}</span>
              </div>
              <div>
                <span className="text-slate-500">Screen: </span>
                <span>{diagnostics.screen}</span>
              </div>
              <div>
                <span className="text-slate-500">Context: </span>
                <span>
                  {diagnostics.match.matchType === 'menu'
                    ? 'Main Menu'
                    : `${diagnostics.match.mode?.toUpperCase() || 'ARENA'} · ${diagnostics.match.mapId || '-'}`}
                </span>
              </div>
            </div>
          </div>

          {errorNotice && (
            <div className="bg-rose-950/50 border border-rose-500/50 text-rose-200 rounded-lg px-3 py-2 text-[11px]">
              {errorNotice}
            </div>
          )}

          {sentToSentry && (
            <div className="bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 rounded-lg px-3 py-2 text-[11px] flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Bug report and device snapshot sent to crash diagnostics. Thank you!</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-col sm:flex-row gap-2">
              {prefilledFormUrl && (
                <a
                  href={prefilledFormUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void handleCopyTemplate();
                  }}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Bug Form</span>
                </a>
              )}

              {sentryEnabled && (
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Send Diagnostics</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyTemplate}
                className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs uppercase flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-400" />}
                <span>{copied ? 'Copied Template' : 'Copy Bug Template'}</span>
              </button>
            </div>

            {discordUrl && (
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  void handleCopyTemplate();
                }}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg bg-indigo-950/60 hover:bg-indigo-900/60 border border-indigo-500/50 text-indigo-200 font-bold text-xs uppercase flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <span>Post in Discord #bug-reports (Copies Template)</span>
              </a>
            )}

            {MONITORING_CONFIG.supportEmail && (
              <a
                href={`mailto:${MONITORING_CONFIG.supportEmail}?subject=${encodeURIComponent(
                  `[Oyeku Killzone 0] Bug Report (${severity.toUpperCase()})`
                )}&body=${encodeURIComponent(formatBugReportTemplate(payload))}`}
                className="min-h-[44px] w-full px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">Email Support ({MONITORING_CONFIG.supportEmail})</span>
              </a>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
