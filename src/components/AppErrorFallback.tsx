import React, { useState } from 'react';
import { AlertTriangle, RotateCcw, Copy, Check, ExternalLink } from 'lucide-react';
import { MONITORING_CONFIG, formatBugReportTemplate } from '../utils/monitoring';

interface AppErrorFallbackProps {
  error: unknown;
  resetError: () => void;
}

export const AppErrorFallback: React.FC<AppErrorFallbackProps> = ({ error, resetError }) => {
  const [copied, setCopied] = useState(false);

  const errorMessage =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error || 'Unexpected runtime error');

  const handleCopyCrash = async () => {
    const report = formatBugReportTemplate({
      severity: 'critical',
      whatHappened: `Game crashed with error: ${errorMessage}`,
      expected: 'Game renders and runs without crashing.',
    });
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#050811] text-slate-100 flex items-center justify-center p-4 font-mono">
      <div className="max-w-lg w-full bg-[#080d19] border-2 border-rose-500/60 rounded-xl p-6 shadow-[0_0_50px_rgba(244,63,94,0.2)] space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-rose-500/15 border border-rose-500/50 flex items-center justify-center text-rose-400 shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-rose-400 font-bold">
              CRITICAL FAULT INTERCEPTED
            </div>
            <h1 className="text-lg font-black uppercase text-white">
              Oyeku Killzone 0 Encountered an Error
            </h1>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {MONITORING_CONFIG.sentryDsn
            ? 'Crash details and browser/device diagnostics have been automatically sent to the developer dashboard.'
            : 'Reload the game to recover. You can also copy the crash details below to share in a bug report.'}
        </p>

        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] text-rose-300 break-words max-h-32 overflow-y-auto">
          {errorMessage}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              resetError();
              window.location.reload();
            }}
            className="min-h-[44px] flex-1 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload Game</span>
          </button>

          <button
            type="button"
            onClick={handleCopyCrash}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs uppercase flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-sky-400" />}
            <span>{copied ? 'Copied Crash Info' : 'Copy Crash Info'}</span>
          </button>

          {MONITORING_CONFIG.bugReportUrl && (
            <a
              href={MONITORING_CONFIG.bugReportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] w-full px-4 py-2.5 rounded-lg bg-sky-950/60 hover:bg-sky-900/60 border border-sky-500/40 text-sky-300 font-bold text-xs uppercase flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open Bug Report Form</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
