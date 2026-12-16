import React from 'react';
import { ShieldCheck, FileText, Lock, RotateCcw, Mail, X, ArrowLeft } from 'lucide-react';
import { LEGAL_CONFIG, LEGAL_DOCUMENTS, LegalDocTab } from '../config/legal';

interface LegalModalProps {
  activeTab: LegalDocTab;
  onChangeTab: (tab: LegalDocTab) => void;
  onClose: () => void;
  /** When true, renders as a standalone full page (e.g. /terms, /privacy, /refunds). */
  standalone?: boolean;
}

const TAB_ICONS: Record<LegalDocTab, React.ComponentType<{ className?: string }>> = {
  terms: FileText,
  privacy: Lock,
  refunds: RotateCcw,
};

export const LegalModal: React.FC<LegalModalProps> = ({
  activeTab,
  onChangeTab,
  onClose,
  standalone = false,
}) => {
  const doc = LEGAL_DOCUMENTS[activeTab];

  const card = (
    <div
      className={`bg-[#080d19] border border-slate-800 rounded-2xl w-full max-w-4xl flex flex-col shadow-2xl overflow-hidden text-slate-200 font-sans ${
        standalone ? 'mx-auto my-6 sm:my-10' : 'max-h-[90dvh] my-auto'
      }`}
    >
      {/* Header */}
      <div className="px-5 sm:px-7 py-4 sm:py-5 border-b border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
              <span className="text-white font-semibold">{LEGAL_CONFIG.gameName}</span>
              <span aria-hidden="true">·</span>
              <span>{LEGAL_CONFIG.studioName}</span>
              <span aria-hidden="true">·</span>
              <span>Updated {LEGAL_CONFIG.lastUpdated}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
              {doc.title}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white text-xs font-mono font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {standalone ? (
            <>
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Game</span>
            </>
          ) : (
            <>
              <X className="w-4 h-4" />
              <span>Close</span>
            </>
          )}
        </button>
      </div>

      {/* Document Tabs */}
      <div className="px-5 sm:px-7 py-3 border-b border-slate-800/80 bg-slate-950/60 flex items-center gap-2 overflow-x-auto shrink-0">
        {(['terms', 'privacy', 'refunds'] as LegalDocTab[]).map((tabKey) => {
          const item = LEGAL_DOCUMENTS[tabKey];
          const Icon = TAB_ICONS[tabKey];
          const isActive = activeTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => onChangeTab(tabKey)}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-mono font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-amber-500 text-black'
                  : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.shortTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Legal Content */}
      <div
        className={`p-5 sm:p-7 space-y-6 text-sm sm:text-[15px] leading-relaxed text-slate-300 ${
          standalone ? '' : 'flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain'
        }`}
        style={!standalone ? { WebkitOverflowScrolling: 'touch' } : undefined}
      >
        {/* Prominent Compliance & Closed-Loop Economy Notice */}
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 text-slate-200">
          <div className="text-xs font-mono font-bold text-amber-400 mb-1">
            Skill-Based Game &amp; Closed-Loop Economy Notice
          </div>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {LEGAL_CONFIG.complianceDisclosure}
          </p>
        </div>

        <p className="text-sm text-slate-400">{doc.summary}</p>

        <div className="space-y-6">
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2 border-t border-slate-800/70 pt-5 first:border-t-0 first:pt-0">
              <h2 className="text-base sm:text-lg font-bold text-white">{section.heading}</h2>
              <div className="space-y-2.5 text-slate-300 max-w-3xl">
                {section.body.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Support Contact Strip */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-mono font-bold text-white">
              Player Support &amp; Compliance Contact
            </div>
            <div className="text-xs text-slate-400">
              Operated by {LEGAL_CONFIG.studioName} · {LEGAL_CONFIG.gameName}
            </div>
          </div>
          <a
            href={`mailto:${LEGAL_CONFIG.supportEmail}`}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-400 text-xs font-mono font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{LEGAL_CONFIG.supportEmail}</span>
          </a>
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return (
      <div className="min-h-screen w-full bg-[#050811] text-slate-200 px-3 sm:px-6 py-4 overflow-y-auto">
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04060d]/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto touch-pan-y overscroll-contain"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      {card}
    </div>
  );
};
