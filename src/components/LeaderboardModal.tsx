import React, { useState, useEffect } from 'react';
import { LeaderboardData, LeaderboardTab, LeaderboardEntry } from '../types/game';
import { Trophy, X, Flame, Clock, Award, Play, ShieldAlert, UserCheck } from 'lucide-react';
import { CharacterAvatar } from './CharacterAvatar';
import { isBotPlayer } from '../game/botUtils';
import { INITIAL_LEADERBOARD_DATA } from '../game/leaderboardData';

interface LeaderboardModalProps {
  data?: LeaderboardData;
  leaderboardData?: LeaderboardData;
  isOpen?: boolean;
  initialTab?: LeaderboardTab;
  onClose: () => void;
  isPreRoundBrief?: boolean;
  onStartRound?: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  data,
  leaderboardData,
  isOpen = true,
  initialTab = 'daily',
  onClose,
  isPreRoundBrief = false,
  onStartRound,
}) => {
  const [activeTab, setActiveTab] = useState<LeaderboardTab>(initialTab);
  const [selectedGroup, setSelectedGroup] = useState<'sector8' | 'global'>('sector8');
  const [sector8Data, setSector8Data] = useState<LeaderboardData | null>(null);
  const [isLoadingS8, setIsLoadingS8] = useState<boolean>(false);

  // Fetch Sector 8 Leaderboard from dedicated API
  useEffect(() => {
    if (!isOpen) return;
    setIsLoadingS8(true);
    fetch('/api/sector8/leaderboard')
      .then((res) => res.json())
      .then((res) => {
        if (res && res.leaderboard) {
          setSector8Data(res.leaderboard);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoadingS8(false));
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const tabs: { id: LeaderboardTab; label: string; icon: React.ReactNode; desc: string }[] = [
    { id: 'daily', label: 'DAILY', icon: <Clock className="w-3.5 h-3.5" />, desc: '24-hour tactical combat cycle' },
    { id: 'thisWeek', label: 'THIS WEEK', icon: <Flame className="w-3.5 h-3.5" />, desc: 'Current active tournament round' },
    { id: 'lastWeek', label: 'LAST WEEK', icon: <Award className="w-3.5 h-3.5" />, desc: 'Official certified tournament winners' },
    { id: 'allTime', label: 'ALL-TIME', icon: <Trophy className="w-3.5 h-3.5" />, desc: 'Historical Oyeku Killzone 0 Legends' },
  ];

  const effectiveData = leaderboardData || data || INITIAL_LEADERBOARD_DATA;
  const currentDataSource = selectedGroup === 'sector8' ? (sector8Data || effectiveData) : effectiveData;
  const currentList: LeaderboardEntry[] = ((currentDataSource && currentDataSource[activeTab]) || []).filter((e) => !isBotPlayer(e.name));

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain">
      <div className="bg-[#090e18] border border-slate-700/80 rounded-xl max-w-3xl w-full flex flex-col max-h-[90dvh] shadow-[0_0_50px_rgba(0,0,0,0.8)] text-white overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold flex items-center gap-2">
                <span>OPERATIONAL INTEL</span>
                {isPreRoundBrief && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[9px]">
                    PRE-ROUND BRIEF
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-black italic tracking-wide uppercase font-mono text-white flex items-center gap-2">
                <span>{selectedGroup === 'sector8' ? 'SECTOR 8 LEADERBOARD' : 'GLOBAL ARENA LEADERBOARD'}</span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sector 8 vs Global Group Switcher */}
        <div className="px-5 py-2.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase text-slate-400 font-bold">GROUP:</span>
            <button
              onClick={() => setSelectedGroup('sector8')}
              className={`px-3 py-1 rounded text-xs font-mono font-black transition-all cursor-pointer ${
                selectedGroup === 'sector8'
                  ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                  : 'bg-slate-850 text-slate-400 hover:text-white border border-slate-700'
              }`}
            >
              ★ SECTOR 8 OUTPOST CRUCIBLE
            </button>
            <button
              onClick={() => setSelectedGroup('global')}
              className={`px-3 py-1 rounded text-xs font-mono font-black transition-all cursor-pointer ${
                selectedGroup === 'global'
                  ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                  : 'bg-slate-850 text-slate-400 hover:text-white border border-slate-700'
              }`}
            >
              GLOBAL ARENA
            </button>
          </div>

          <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5">
            <ShieldAlert className="w-3 h-3 text-emerald-400" />
            <span>Verified PIN-protected human Warriors only</span>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-800/80 bg-slate-900/40 flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-1.5 rounded text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                    : 'bg-slate-850 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* List Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {isLoadingS8 && selectedGroup === 'sector8' && !sector8Data ? (
            <div className="py-12 text-center font-mono text-sm text-slate-400 animate-pulse">
              SYNCHRONIZING SECTOR 8 TOURNAMENT INTEL...
            </div>
          ) : currentList.length === 0 ? (
            <div className="py-14 text-center font-mono flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <UserCheck className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold uppercase tracking-wider text-slate-300">
                Awaiting Verified Human Warriors
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                Rival Business Crews are strictly excluded from all tournament boards. Deploy into {selectedGroup === 'sector8' ? 'Sector 8' : 'the arena'} to establish Rank #1!
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="text-[10px] uppercase text-slate-500 border-b border-slate-800 pb-2">
                    <th className="py-2 px-2">RANK</th>
                    <th className="py-2 px-3">WARRIOR</th>
                    <th className="py-2 px-3 text-center">KILLS</th>
                    <th className="py-2 px-3 text-center">DEATHS</th>
                    <th className="py-2 px-3 text-center">K/D</th>
                    <th className="py-2 px-3 text-center">WINS</th>
                    <th className="py-2 px-3 text-right">COMBAT SCORE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {currentList.map((entry) => {
                    const rankBadgeColor =
                      entry.rank === 1
                        ? 'text-amber-400 bg-amber-500/10 border-amber-500/40'
                        : entry.rank === 2
                        ? 'text-slate-300 bg-slate-400/10 border-slate-400/40'
                        : entry.rank === 3
                        ? 'text-amber-600 bg-amber-700/10 border-amber-700/40'
                        : 'text-slate-400 bg-slate-800/40 border-slate-700/40';

                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-800/30 transition-colors group"
                      >
                        {/* Rank */}
                        <td className="py-2.5 px-2">
                          <span
                            className={`w-6 h-6 rounded flex items-center justify-center font-bold text-[11px] border ${rankBadgeColor}`}
                          >
                            {entry.rank}
                          </span>
                        </td>

                        {/* Name & Badge */}
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            <CharacterAvatar heroId={entry.heroId} size="xs" callsign={entry.name} />
                            <span className="font-bold text-white uppercase group-hover:text-amber-400 transition-colors">
                              {entry.name}
                            </span>
                            {entry.badge && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[9px] text-amber-300 font-bold">
                                {entry.badge}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Kills */}
                        <td className="py-2.5 px-3 text-center font-bold text-amber-400">
                          {entry.kills}
                        </td>

                        {/* Deaths */}
                        <td className="py-2.5 px-3 text-center text-slate-400">
                          {entry.deaths}
                        </td>

                        {/* KD */}
                        <td className="py-2.5 px-3 text-center font-bold text-emerald-400">
                          {entry.kd}
                        </td>

                        {/* Wins */}
                        <td className="py-2.5 px-3 text-center text-sky-400">
                          {entry.wins}
                        </td>

                        {/* Combat Score */}
                        <td className="py-2.5 px-3 text-right font-black text-white">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <div className="text-[10px] font-mono text-slate-400">
            {selectedGroup === 'sector8' ? 'SECTOR 8 TOURNAMENT MATRIX' : 'GLOBAL COMBAT ARENA'} // LIVE SYNCED
          </div>
          <div className="flex items-center gap-2">
            {isPreRoundBrief && onStartRound && (
              <button
                onClick={onStartRound}
                className="px-4 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-black text-xs uppercase flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-black" />
                <span>DEPLOY TO ROUND</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-xs uppercase transition-colors cursor-pointer"
            >
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
