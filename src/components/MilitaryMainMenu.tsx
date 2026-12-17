import React, { useState, useEffect } from 'react';
import { HeroId, GameMode, LeaderboardData, LeaderboardTab, MapId, TeamId } from '../types/game';
import { HERO_DEFINITIONS, FIXED_CHARACTERS } from '../game/constants';
import { MAP_OPTIONS, HERO_LORE } from '../game/loadoutData';
import {
  Shield,
  Crosshair,
  Zap,
  Flame,
  Trophy,
  Settings,
  Users,
  Play,
  Volume2,
  VolumeX,
  Check,
  Award,
  ShoppingBag,
  Target,
  RefreshCw,
  Maximize2,
  X,
  Database,
  Swords,
  MapPin,
  BookOpen,
  Bug,
  MessageSquare,
  Mail,
  Store,
  Lock,
  Globe,
} from 'lucide-react';
import { sounds } from '../game/audio';
import { requestLandscapeMode } from '../utils/orientation';
import { CharacterAvatar } from './CharacterAvatar';
import { INITIAL_LEADERBOARD_DATA } from '../game/leaderboardData';
import { ControlsConfig } from '../game/controlsConfig';
import { ControlCalibrationPanel } from './ControlCalibrationPanel';
import { RankCard, QuestsNavButton, ProgressionPanel } from './ProgressionPanel';
import * as juiceAudio from '../game/juiceAudio';
import { MONITORING_CONFIG } from '../utils/monitoring';
import { LegalTab, SKILL_BASED_DISCLOSURE } from './LegalModal';
import keyArtHero from '../assets/images/oyeku_killzone_keyart_1796380337033.jpg';

export type MenuView = 'home' | 'missions' | 'characters' | 'leaderboards' | 'quests' | 'settings';

interface MilitaryMainMenuProps {
  playerName: string;
  onUpdatePlayerName: (newName: string) => void;
  selectedHeroId: HeroId;
  onSelectHero: (heroId: HeroId) => void;
  onStartSoloMatch: (config: {
    mapId: MapId;
    gameMode: GameMode;
    roomId: string;
    team?: TeamId;
    botCount?: number;
    maxPlayers?: number;
  }) => void;
  onJoinOnlineMatch?: (config: {
    mapId: MapId;
    gameMode: GameMode;
    roomId?: string;
    team?: TeamId;
    botCount?: number;
    maxPlayers?: number;
    isPrivate?: boolean;
    roomName?: string;
  }) => void;
  onRefreshLeaderboard?: () => void;
  isRefreshingLeaderboard?: boolean;
  onOpenShop: () => void;
  onOpenSkills?: () => void;
  equippedSkillsCount?: number;
  onOpenLastWeekWinners: () => void;
  onOpenCustomLobby?: () => void;
  onOpenAuthModal?: () => void;
  isAuthenticated?: boolean;
  leaderboardData: LeaderboardData;
  playerCoins: number;
  controlsConfig: ControlsConfig;
  onChangeControlsConfig: (next: ControlsConfig) => void;
  onOpenOnboarding: () => void;
  onOpenBugReport?: () => void;
  onOpenLegal?: (tab: LegalTab) => void;
  externalViewRequest?: { view: MenuView; nonce: number } | null;
}

const SOLO_MISSION_PRESETS: Array<{
  id: string;
  title: string;
  subtitle: string;
  mode: GameMode;
  mapId: MapId;
  roomId: string;
  badge: string;
}> = [
  {
    id: 'ffa-blitz',
    title: 'FFA Deathmatch',
    subtitle: '300s free-for-all vs Rival Crews',
    mode: 'ffa',
    mapId: 'cyber-complex',
    roomId: 'solo-ffa-blitz',
    badge: 'CLASSIC',
  },
  {
    id: 'tdm-skirmish',
    title: '2-Team TDM',
    subtitle: '100|100 lives · Capture Zones A–D',
    mode: 'tdm',
    mapId: 'bunker-9',
    roomId: 'solo-tdm-skirmish',
    badge: '2-TEAM',
  },
  {
    id: 'tdm-warzone',
    title: '4-Team Warzone',
    subtitle: '4 squads · Zones A–H domination',
    mode: 'tdm_warzone',
    mapId: 'neon-slums',
    roomId: 'solo-tdm-warzone',
    badge: '4-TEAM',
  },
  {
    id: 'br-survival',
    title: 'Battle Royale',
    subtitle: 'Shrinking storm zone • 1 life',
    mode: 'br',
    mapId: 'desert-outpost',
    roomId: 'solo-br-survival',
    badge: 'SURVIVAL',
  },
  {
    id: 'sd-tactical',
    title: 'Search & Destroy',
    subtitle: '8 rounds · 1 life per round',
    mode: 'search_and_destroy',
    mapId: 'bunker-9',
    roomId: 'solo-sd-tactical',
    badge: 'TACTICAL',
  },
];

export const MilitaryMainMenu: React.FC<MilitaryMainMenuProps> = ({
  playerName,
  onUpdatePlayerName,
  selectedHeroId,
  onSelectHero,
  onStartSoloMatch,
  onJoinOnlineMatch,
  onRefreshLeaderboard,
  isRefreshingLeaderboard = false,
  onOpenShop,
  onOpenSkills,
  equippedSkillsCount = 0,
  onOpenLastWeekWinners,
  onOpenCustomLobby,
  onOpenAuthModal,
  isAuthenticated = false,
  leaderboardData,
  playerCoins,
  controlsConfig,
  onChangeControlsConfig,
  onOpenOnboarding,
  onOpenBugReport,
  onOpenLegal,
  externalViewRequest,
}) => {
  const [activeView, setActiveView] = useState<MenuView>('home');
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardTab>('thisWeek');
  const safeLeaderboardData = leaderboardData || INITIAL_LEADERBOARD_DATA;
  const [selectedMap, setSelectedMap] = useState<MapId>('cyber-complex');
  const [selectedMode, setSelectedMode] = useState<GameMode>('ffa');
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');
  const [customRoomCode, setCustomRoomCode] = useState<string>('');
  const [customRoomName, setCustomRoomName] = useState<string>('');
  const [roomCapacity, setRoomCapacity] = useState<number>(8);
  const [crewCount, setCrewCount] = useState<number>(7);
  const [isPrivateRoom, setIsPrivateRoom] = useState<boolean>(false);
  const [liveRooms, setLiveRooms] = useState<Array<{
    id: string;
    name?: string;
    gameMode: GameMode;
    mapId: MapId;
    status: string;
    playerCount: number;
    maxPlayers: number;
    botCount?: number;
  }>>([]);
  const [syncToSector8, setSyncToSector8] = useState<boolean>(false);
  const [editingName, setEditingName] = useState<string>(playerName);
  const [nameSavedNotice, setNameSavedNotice] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  useEffect(() => {
    if (activeView !== 'missions') return;
    let alive = true;
    const loadRooms = () => {
      fetch('/api/rooms')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (alive && Array.isArray(data?.rooms)) {
            setLiveRooms(data.rooms);
          }
        })
        .catch(() => {});
    };
    loadRooms();
    const timer = window.setInterval(loadRooms, 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [activeView]);

  useEffect(() => {
    setEditingName(playerName);
  }, [playerName]);

  useEffect(() => {
    if (externalViewRequest?.view) {
      setActiveView(externalViewRequest.view);
    }
  }, [externalViewRequest]);

  const handleSaveName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = editingName.trim().slice(0, 16);
    if (trimmed) {
      onUpdatePlayerName(trimmed);
      try {
        localStorage.setItem('be_player_name', trimmed);
        sessionStorage.setItem('be_player_name', trimmed);
      } catch {
        // ignore storage errors
      }
      setNameSavedNotice(true);
      setTimeout(() => setNameSavedNotice(false), 2500);
    }
  };

  const currentHero = HERO_DEFINITIONS[selectedHeroId] || HERO_DEFINITIONS.assault;

  return (
    <div className="relative w-full min-h-screen bg-[#050811] text-slate-100 flex flex-col justify-between select-none overflow-x-hidden font-mono">
      {/* Tactical Background Grid & Military Radar Scanlines */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(15,23,42,0.8),#050811_85%)] pointer-events-none" />
      <div
        className="absolute inset-0 opacity-[0.035] pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(#f59e0b 1px, transparent 1px), linear-gradient(90deg, #f59e0b 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-500/40 to-transparent" />

      {/* Top Military Command Navigation Bar */}
      <header className="relative z-20 px-3 sm:px-8 py-3 sm:py-4 border-b border-slate-800/80 bg-slate-950/75 backdrop-blur-md flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Branding */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/assets/aistudio/irete_labs_diagonal_cutout_1823dad1.png"
              alt="Irete Labs studio emblem"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded object-contain bg-slate-900 border border-amber-500/40 p-0.5 shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span className="text-sm sm:text-lg font-black tracking-wider uppercase text-white font-mono whitespace-nowrap truncate">
              OYEKU KILLZONE 0
            </span>
          </div>

          {/* Right Quick Actions (Mobile & Tablet keep right cluster accessible at top) */}
          <div className="flex xl:hidden items-center gap-2 shrink-0">
            <button
              onClick={onOpenOnboarding}
              className="min-h-[40px] px-2.5 rounded border border-sky-500/40 bg-sky-950/50 text-sky-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              title="How to Play"
            >
              <BookOpen className="w-4 h-4" />
              <span className="hidden sm:inline">GUIDE</span>
            </button>
            <button
              onClick={() => setActiveView('settings')}
              className={`min-h-[40px] min-w-[40px] rounded border flex items-center justify-center transition-all cursor-pointer ${
                activeView === 'settings'
                  ? 'bg-slate-800 border-amber-500 text-amber-400'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
              title="Settings & Control Calibration"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onOpenAuthModal}
              className={`min-h-[40px] px-2.5 rounded border flex items-center gap-1.5 text-[11px] font-bold cursor-pointer ${
                isAuthenticated
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-sky-500/40 text-sky-300'
              }`}
              title="Obara Profile & PIN"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="max-w-[76px] truncate">{playerName}</span>
            </button>
          </div>
        </div>

        {/* Center: Navigation Buttons (Horizontal scroll/wrap cleanly on mobile) */}
        <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0">
          <button
            onClick={() => setActiveView('home')}
            className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer shrink-0 ${
              activeView === 'home'
                ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800/80'
            }`}
          >
            HOME
          </button>
          <button
            onClick={() => setActiveView('missions')}
            className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeView === 'missions'
                ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800/80'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            <span>MISSIONS</span>
          </button>
          <button
            onClick={() => setActiveView('characters')}
            className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeView === 'characters'
                ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800/80'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>WARRIORS</span>
          </button>
          <button
            onClick={() => setActiveView('leaderboards')}
            className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeView === 'leaderboards'
                ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                : 'text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800/80'
            }`}
          >
            <Trophy className={`w-3.5 h-3.5 ${activeView === 'leaderboards' ? 'text-black' : 'text-amber-400'}`} />
            <span>RANKS</span>
          </button>
          <QuestsNavButton active={activeView === 'quests'} onClick={() => setActiveView('quests')} />
          {onOpenSkills && (
            <button
              onClick={onOpenSkills}
              className="min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase text-sky-300 hover:text-white hover:bg-slate-900 border border-sky-500/40 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
              title="Unlock & equip playstyle combat skills"
            >
              <Zap className="w-3.5 h-3.5 text-sky-400" />
              <span>SKILLS</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-700/60">
                {equippedSkillsCount}/2
              </span>
            </button>
          )}
          <button
            onClick={onOpenShop}
            className="min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase text-emerald-400 hover:text-emerald-300 hover:bg-slate-900 border border-slate-800/80 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
            <span>SHOP</span>
          </button>
          <button
            onClick={() => setActiveView('settings')}
            className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded text-xs font-mono font-bold uppercase transition-all cursor-pointer flex xl:hidden items-center gap-1.5 shrink-0 ${
              activeView === 'settings'
                ? 'bg-amber-500 text-black border border-amber-400'
                : 'text-sky-300 hover:text-white hover:bg-slate-900 border border-slate-800/80'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>CONTROLS</span>
          </button>
        </nav>

        {/* Right: Desktop Player Callsign, Guide & Settings */}
        <div className="hidden xl:flex items-center gap-2.5 shrink-0">
          <button
            onClick={onOpenOnboarding}
            className="px-3 py-1.5 rounded bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            title="View New Player Field Guide"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>HOW TO PLAY</span>
          </button>

          <button
            onClick={() => requestLandscapeMode()}
            className="p-2 rounded border bg-slate-900 border-slate-700 text-slate-400 hover:text-amber-400 hover:border-amber-500/50 transition-all cursor-pointer shadow-lg"
            title="Lock / Switch to Landscape Mode"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenLastWeekWinners}
            className="px-2.5 py-1.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            title="View Last Week's Tournament Champions"
          >
            <Award className="w-3.5 h-3.5" />
            <span>CHAMPIONS</span>
          </button>

          <button
            onClick={() => setActiveView('settings')}
            className={`px-3 py-1.5 rounded border text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeView === 'settings'
                ? 'bg-slate-800 border-amber-500 text-amber-400'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Settings, Warrior Name & Control Calibration"
          >
            <Settings className="w-4 h-4" />
            <span>SETTINGS</span>
          </button>

          <button
            onClick={onOpenAuthModal}
            className={`bg-slate-900/90 hover:bg-slate-850 px-3 py-1.5 rounded flex items-center gap-2 cursor-pointer transition-all shadow-md group border ${
              isAuthenticated
                ? 'border-emerald-500/40 hover:border-emerald-400'
                : 'border-sky-500/40 hover:border-sky-400'
            }`}
            title="Obara Account & Warrior PIN Login"
          >
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: currentHero.color }}
            />
            <span className="text-xs font-bold text-white uppercase group-hover:text-sky-300 transition-colors">
              {playerName}
            </span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                isAuthenticated
                  ? 'text-emerald-300 bg-emerald-950 border-emerald-700'
                  : 'text-sky-400 bg-sky-950 border-sky-800'
              }`}
            >
              <Shield className="w-2.5 h-2.5" />
              {isAuthenticated ? 'VERIFIED' : 'LOGIN'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 flex flex-col justify-center">
        {/* VIEW 1: COMMAND CENTER (HOME SCREEN) */}
        {activeView === 'home' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Cinematic Key Art Hero & Mission Launch */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
                {/* Cinematic Top-Down Tactical Key Art */}
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-slate-900 via-[#080d19] to-black">
                  <img
                    src={keyArtHero}
                    alt="Oyeku Killzone 0 tactical top-down arena combat key art"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                  {/* Measured Contrast Scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/55 to-black/35" />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#050811]/85 via-transparent to-transparent" />

                  {/* Studio Credit Lockup Top-Left */}
                  <div className="absolute top-3 left-3 sm:top-5 sm:left-5 flex items-center gap-2.5 bg-black/65 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10">
                    <img
                      src="/assets/aistudio/irete_labs_diagonal_cutout_1823dad1.png"
                      alt="Irete Labs"
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 object-contain shrink-0"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <div className="text-[11px] font-mono text-slate-200 leading-tight">
                      <span className="font-bold text-white">Irete Labs</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-amber-400 font-semibold">OSE Engine</span>
                    </div>
                  </div>

                  {/* Hero Title Overlay Bottom-Left */}
                  <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
                    <div className="text-xs font-mono text-amber-400 font-semibold mb-1.5">
                      Tactical Top-Down Shooter · Solo Arena &amp; Global Rankings
                    </div>
                    <h1 className="text-3xl sm:text-5xl font-black italic tracking-tight uppercase text-white font-mono leading-none [text-wrap:balance]">
                      OYEKU <span className="text-red-500 not-italic">KILLZONE</span>{' '}
                      <span className="text-amber-400 not-italic">0</span>
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-300 mt-2 max-w-xl font-mono leading-relaxed">
                      Developed by Irete Labs, powered by the OSE Engine. Outmaneuver Rival Business Crews and sync your score to the persistent global leaderboard.
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                {onJoinOnlineMatch && (
                  <button
                    onClick={() =>
                      onJoinOnlineMatch({
                        mapId: 'cyber-complex',
                        gameMode: 'ffa',
                      })
                    }
                    className="min-h-[48px] px-6 sm:px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-black font-black uppercase text-sm sm:text-base tracking-wider font-mono transition-all shadow-[0_0_25px_rgba(245,158,11,0.35)] flex items-center gap-2.5 cursor-pointer group whitespace-nowrap shrink-0"
                  >
                    <Users className="w-5 h-5 group-hover:scale-110 transition-transform" />
                    <span>Join Online Match</span>
                  </button>
                )}

                <button
                  onClick={() =>
                    onStartSoloMatch({
                      mapId: 'cyber-complex',
                      gameMode: 'ffa',
                      roomId: 'solo-ffa-blitz',
                    })
                  }
                  className={`min-h-[48px] px-5 py-3.5 rounded-lg active:scale-95 font-black uppercase text-xs sm:text-sm tracking-wider font-mono transition-all flex items-center gap-2 cursor-pointer group whitespace-nowrap shrink-0 ${
                    onJoinOnlineMatch
                      ? 'bg-emerald-950/70 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/50'
                      : 'bg-amber-500 hover:bg-amber-400 text-black'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current group-hover:scale-110 transition-transform" />
                  <span>Instant Solo Arena</span>
                </button>

                <button
                  onClick={() => setActiveView('missions')}
                  className="min-h-[48px] px-5 py-3.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 hover:border-amber-500/50 font-bold uppercase text-xs font-mono transition-all flex items-center gap-2 cursor-pointer shadow-lg whitespace-nowrap shrink-0"
                >
                  <Swords className="w-4 h-4 text-amber-400" />
                  <span>Choose Mode &amp; Map</span>
                </button>

                {onOpenCustomLobby && (
                  <button
                    onClick={onOpenCustomLobby}
                    className="min-h-[48px] px-4 py-3.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-sky-400 border border-sky-500/40 hover:border-sky-400 font-bold uppercase text-xs font-mono transition-all flex items-center gap-2 cursor-pointer shadow-lg whitespace-nowrap shrink-0"
                    title="Open custom loadout & solo mission briefing"
                  >
                    <Crosshair className="w-4 h-4 text-sky-400" />
                    <span>Custom Briefing</span>
                  </button>
                )}
              </div>

              {/* Quick Solo Mission Presets */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 font-mono">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span className="flex items-center gap-2 font-bold uppercase text-slate-300">
                    <Target className="w-3.5 h-3.5 text-amber-400" />
                    INSTANT SOLO OPERATIONS
                  </span>
                  <span className="text-emerald-400">NO WAIT • PLAY ANYTIME</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SOLO_MISSION_PRESETS.map((preset) => (
                    <div
                      key={preset.id}
                      onClick={() =>
                        onStartSoloMatch({
                          mapId: preset.mapId,
                          gameMode: preset.mode,
                          roomId: preset.roomId,
                        })
                      }
                      className="bg-slate-900/80 hover:bg-slate-800 p-2.5 rounded border border-slate-800 hover:border-amber-500/50 cursor-pointer transition-all text-[11px]"
                    >
                      <div className="font-bold text-white truncate">{preset.title}</div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{preset.subtitle}</div>
                      <div className="text-slate-400 flex items-center justify-between mt-1.5">
                        <span className="text-[9px] uppercase text-amber-400 font-bold">{preset.mode.replace(/_/g, ' ')}</span>
                        <span className="text-emerald-400 text-[9px] font-bold">{preset.badge}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Leaderboards Intel Snapshot: Top 10 Aces */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 font-mono">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2.5">
                  <span className="flex items-center gap-2 font-bold uppercase text-slate-300">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    WEEKLY TOURNAMENT LEADERS (TOP 10 ACES)
                  </span>
                  <button
                    onClick={() => setActiveView('leaderboards')}
                    className="text-amber-400 hover:underline text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                  >
                    <span>VIEW FULL STANDINGS</span>
                    <span>→</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {/* Podium Top 3 */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(safeLeaderboardData.thisWeek || []).slice(0, 3).map((entry, idx) => (
                      <div
                        key={entry.id}
                        onClick={() => setActiveView('leaderboards')}
                        className="bg-slate-900/80 hover:bg-slate-800 p-2.5 rounded border border-slate-800 hover:border-amber-500/50 cursor-pointer transition-all text-xs"
                      >
                        <div className="flex items-center justify-between text-[10px] mb-1">
                          <span className={`font-bold ${idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-slate-300' : 'text-amber-600'}`}>
                            #{idx + 1} {idx === 0 ? '★ ACE' : ''}
                          </span>
                          <span className="text-amber-400 font-bold">{entry.score.toLocaleString()} PTS</span>
                        </div>
                        <div className="flex items-center gap-2 mb-1">
                          <CharacterAvatar heroId={entry.heroId} size="xs" callsign={entry.name} />
                          <div className="font-bold text-white truncate">{entry.name}</div>
                        </div>
                        <div className="text-[10px] text-slate-500 flex justify-between mt-1">
                          <span>{entry.kills} KILLS</span>
                          <span>{entry.kd} K/D</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Ranks 4 to 10 Honor Roll */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {(safeLeaderboardData.thisWeek || []).slice(3, 10).map((entry, idx) => {
                      return (
                        <div
                          key={entry.id}
                          onClick={() => setActiveView('leaderboards')}
                          className="bg-slate-900/50 hover:bg-slate-850 px-2.5 py-1 rounded border border-slate-800/80 flex items-center justify-between text-[11px] cursor-pointer"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="text-slate-500 font-bold w-4">#{idx + 4}</span>
                            <CharacterAvatar heroId={entry.heroId} size="xs" callsign={entry.name} />
                            <span className="font-bold text-white uppercase truncate">{entry.name}</span>
                          </div>
                          <div className="flex items-center gap-2 text-slate-400 text-[10px]">
                            <span>{entry.kills} K</span>
                            <span className="text-sky-400 font-bold">{entry.score.toLocaleString()}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Rank Progression Card + Selected Character Operative Showcase */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <RankCard onOpenQuests={() => setActiveView('quests')} onOpenSkills={onOpenSkills} />

              <div className="bg-gradient-to-b from-slate-900/80 to-slate-950/90 border border-slate-800 rounded-xl p-6 shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 bg-amber-500/10 border-b border-l border-amber-500/30 px-3 py-1 text-[10px] font-bold text-amber-400 uppercase font-mono">
                  ACTIVE WARRIOR SPEC
                </div>

                <div className="flex items-center gap-4 mb-4">
                  <CharacterAvatar heroId={currentHero.id} size="xl" callsign={currentHero.name} />
                  <div>
                    <div className="text-[10px] uppercase font-mono tracking-widest text-slate-500 font-bold">
                      FIXED CLASS // {currentHero.role.toUpperCase()}
                    </div>
                    <h3 className="text-2xl font-black text-white font-mono uppercase">
                      {currentHero.name}
                    </h3>
                    {HERO_LORE[currentHero.id] && (
                      <div className="text-[11px] text-amber-300/90 font-mono">
                        {HERO_LORE[currentHero.id].callsign} · {HERO_LORE[currentHero.id].epithet}
                      </div>
                    )}
                    <div className="text-xs text-amber-400 font-mono mt-0.5">
                      {currentHero.weaponName}
                    </div>
                  </div>
                </div>

              <p className="text-xs text-slate-400 font-mono leading-relaxed mb-4">
                {currentHero.description}
              </p>

              {/* Character Attributes Bar */}
              <div className="space-y-2 mb-5 font-mono text-xs">
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                    <span>HEALTH CAPACITY</span>
                    <span className="text-emerald-400 font-bold">{currentHero.maxHp} HP</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${((currentHero.maxHp || 800) / 900) * 100}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                    <span>BALLISTIC ARMOR</span>
                    <span className="text-sky-400 font-bold">{currentHero.maxArmor} AP</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-500 rounded-full"
                      style={{ width: `${(currentHero.maxArmor / 500) * 100}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                    <span>TACTICAL VELOCITY</span>
                    <span className="text-amber-400 font-bold">{currentHero.speed} MPS</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${(currentHero.speed / 280) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Character Selector Quick Switch */}
              <div className="border-t border-slate-800 pt-4">
                <div className="text-[10px] uppercase font-mono text-slate-500 font-bold mb-2">
                  SELECT FIXED CLASS WARRIOR:
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {FIXED_CHARACTERS.map((char) => {
                    const hero = HERO_DEFINITIONS[char.heroId];
                    const isSelected = selectedHeroId === char.heroId;
                    return (
                      <button
                        key={char.id}
                        onClick={() => {
                          sounds.playGunshot(char.heroId);
                          onSelectHero(char.heroId);
                        }}
                        className={`p-2 rounded border text-center transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-slate-800 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div
                          className="w-6 h-6 rounded-full mx-auto mb-1 flex items-center justify-center font-bold text-[10px] text-black"
                          style={{ backgroundColor: hero.color }}
                        >
                          {hero.name.charAt(0)}
                        </div>
                        <div className="text-[10px] font-bold text-white truncate">{char.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: SOLO MISSIONS CONFIGURATOR */}
        {activeView === 'missions' && (
          <div className="bg-[#080d19] border border-slate-800 rounded-xl p-5 sm:p-6 shadow-2xl flex flex-col md:max-h-[82vh] md:overflow-y-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <div className="text-[10px] uppercase font-mono text-amber-400 font-bold">
                  SOLO DEPLOYMENT // ASYNC LEADERBOARD CIRCUIT
                </div>
                <h2 className="text-xl sm:text-2xl font-black italic uppercase text-white font-mono">
                  CONFIGURE SOLO MISSION
                </h2>
              </div>

              <button
                onClick={() => setActiveView('home')}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs uppercase cursor-pointer"
              >
                RETURN
              </button>
            </div>

            {/* Step 1: Combat Mode */}
            <div>
              <label className="text-xs font-mono uppercase text-slate-300 font-bold flex items-center gap-1.5 mb-2.5">
                <Swords className="w-4 h-4 text-amber-400" />
                <span>1. Select Combat Mode (All 5 Modes + Training)</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: 'ffa' as GameMode, name: 'FFA Deathmatch', desc: '300s free-for-all vs Rival Business Crews. Highest score wins.' },
                  { id: 'tdm' as GameMode, name: '2-Team TDM', desc: '100|100 team lives · Capture Zones A–D boost team points.' },
                  { id: 'tdm_warzone' as GameMode, name: '4-Team Warzone', desc: 'Alpha, Bravo, Charlie & Delta squads · Zones A–H.' },
                  { id: 'br' as GameMode, name: 'Battle Royale', desc: 'Shrinking storm zone, 1 life. Last warrior standing wins.' },
                  { id: 'search_and_destroy' as GameMode, name: 'Search & Destroy', desc: '8 rounds × 120s, side swap R5, 1 life/round, plant or hold.' },
                  { id: 'training' as GameMode, name: 'Training Crucible', desc: '180s drills for abilities, turrets & loadouts.' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      setSelectedMode(m.id);
                      if (m.id !== 'tdm_warzone' && (selectedTeam === 'charlie' || selectedTeam === 'delta')) {
                        setSelectedTeam('alpha');
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selectedMode === m.id
                        ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/50'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-black text-sm text-white uppercase">{m.name}</div>
                    <div className="text-[11px] text-slate-400 mt-1 leading-snug">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Squad picker (2 teams for TDM/S&D, 4 teams for Warzone) */}
            {(selectedMode === 'tdm' || selectedMode === 'tdm_warzone' || selectedMode === 'search_and_destroy') && (
              <div>
                <label className="text-xs font-mono uppercase text-slate-300 font-bold flex items-center gap-1.5 mb-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <span>Select Your Squad</span>
                </label>
                <div className={`grid gap-2.5 max-w-2xl ${selectedMode === 'tdm_warzone' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 max-w-md'}`}>
                  {(selectedMode === 'tdm_warzone'
                    ? [
                        { id: 'alpha' as TeamId, label: 'ALPHA (BLUE)', on: 'bg-sky-950 border-sky-400 text-sky-300' },
                        { id: 'bravo' as TeamId, label: 'BRAVO (RED)', on: 'bg-rose-950 border-rose-400 text-rose-300' },
                        { id: 'charlie' as TeamId, label: 'CHARLIE (AMBER)', on: 'bg-amber-950 border-amber-400 text-amber-300' },
                        { id: 'delta' as TeamId, label: 'DELTA (GREEN)', on: 'bg-emerald-950 border-emerald-400 text-emerald-300' },
                      ]
                    : [
                        { id: 'alpha' as TeamId, label: 'SQUAD ALPHA (BLUE)', on: 'bg-sky-950 border-sky-400 text-sky-300' },
                        { id: 'bravo' as TeamId, label: 'SQUAD BRAVO (RED)', on: 'bg-rose-950 border-rose-400 text-rose-300' },
                      ]
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setSelectedTeam(t.id)}
                      className={`py-2 px-3 rounded-lg border text-xs font-mono font-bold cursor-pointer ${
                        selectedTeam === t.id ? t.on : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2: Map Picker */}
            <div>
              <label className="text-xs font-mono uppercase text-slate-300 font-bold flex items-center gap-1.5 mb-2.5">
                <MapPin className="w-4 h-4 text-amber-400" />
                <span>2. Select Starting Map (Auto-rotates every round)</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {MAP_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setSelectedMap(m.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      selectedMap === m.id
                        ? 'bg-slate-800/90 border-amber-400 ring-1 ring-amber-400/50'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="w-full h-1 rounded-full mb-2" style={{ backgroundColor: m.badgeColor }} />
                    <div className="font-black text-sm text-white">{m.name}</div>
                    <div className="text-[10px] text-amber-400 mt-0.5">{m.theme}</div>
                    <div className="text-[10px] text-slate-400 mt-1 line-clamp-2">{m.description}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Step 3: Leaderboard Circuit */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-amber-400 uppercase flex items-center gap-1.5">
                  <Database className="w-4 h-4" />
                  <span>Leaderboard Score Sync Target</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Scores always sync to the Global Weekly/Daily/All-Time Leaderboard under Warrior Name <strong className="text-white">{playerName}</strong>. Enable Sector 8 to also record to Sector 8 standings.
                </p>
              </div>
              <button
                onClick={() => setSyncToSector8((v) => !v)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-mono font-bold cursor-pointer shrink-0 transition-all ${
                  syncToSector8
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {syncToSector8 ? 'SECTOR 8 + GLOBAL ON' : 'GLOBAL CIRCUIT (CLICK FOR SECTOR 8)'}
              </button>
            </div>

            {/* Custom Room Builder & Deploy Actions */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-sky-400 uppercase">
                    Custom Room Name &amp; Shared Room Code
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customRoomName}
                      onChange={(e) => setCustomRoomName(e.target.value.slice(0, 28))}
                      placeholder="Room title (optional)"
                      maxLength={28}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-sky-400 text-xs font-mono text-white outline-none"
                    />
                    <input
                      type="text"
                      value={customRoomCode}
                      onChange={(e) => setCustomRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                      placeholder="Room code (e.g. OYEKU-1)"
                      maxLength={16}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-sky-400 text-xs font-mono text-white outline-none"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Share the room code with friends or leave blank for auto-match. Rival Business Crews fill open slots after the 45s waiting list.
                  </p>
                </div>

                <div className="space-y-2.5 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-bold">Room Capacity (Default 8 / 4v4)</span>
                    <span className="text-amber-400 font-black tabular-nums">{roomCapacity} Players</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={18}
                    value={roomCapacity}
                    onChange={(e) => {
                      const nextCap = Number(e.target.value);
                      setRoomCapacity(nextCap);
                      setCrewCount((prev) => Math.min(prev, Math.max(0, nextCap - 1)));
                    }}
                    className="w-full accent-amber-400 cursor-pointer"
                  />

                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="text-slate-300 font-bold flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-amber-400" />
                      <span>Rival Business Crews</span>
                    </span>
                    <span className="text-emerald-400 font-black tabular-nums">{crewCount} Crews</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, roomCapacity - 1)}
                    value={crewCount}
                    onChange={(e) => setCrewCount(Number(e.target.value))}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-400">Visibility</span>
                    <button
                      type="button"
                      onClick={() => setIsPrivateRoom((p) => !p)}
                      className={`px-3 py-1 rounded text-[10px] font-bold border cursor-pointer flex items-center gap-1.5 ${
                        isPrivateRoom
                          ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                          : 'bg-sky-950/60 border-sky-500/50 text-sky-300'
                      }`}
                    >
                      {isPrivateRoom ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                      <span>{isPrivateRoom ? 'PRIVATE (CODE ONLY)' : 'PUBLIC ROOM'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Online Rooms Browser */}
              {liveRooms.length > 0 && onJoinOnlineMatch && (
                <div className="border-t border-slate-800 pt-3">
                  <div className="text-[10px] font-bold uppercase text-sky-400 mb-2 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Live Online Rooms ({liveRooms.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                    {liveRooms.map((r) => (
                      <div
                        key={r.id}
                        className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{r.name || r.id}</div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {r.gameMode.replace(/_/g, ' ').toUpperCase()} · {r.mapId} · {r.playerCount}/{r.maxPlayers}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onJoinOnlineMatch({
                              mapId: r.mapId,
                              gameMode: r.gameMode,
                              roomId: r.id,
                            })
                          }
                          className="px-2.5 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-black font-black text-[10px] uppercase shrink-0 cursor-pointer"
                        >
                          JOIN
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-1 flex flex-wrap justify-end gap-3">
                <button
                  onClick={() =>
                    onStartSoloMatch({
                      mapId: selectedMap,
                      gameMode: selectedMode,
                      roomId: syncToSector8 ? 'sector-8' : `solo-${selectedMode}`,
                      team: selectedMode === 'tdm' || selectedMode === 'tdm_warzone' || selectedMode === 'search_and_destroy' ? selectedTeam : undefined,
                      botCount: crewCount,
                      maxPlayers: roomCapacity,
                    })
                  }
                  className="min-h-[46px] px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-mono font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-all"
                >
                  <Play className="w-4 h-4" />
                  <span>Instant Solo Arena</span>
                </button>

                {onJoinOnlineMatch && (
                  <button
                    onClick={() =>
                      onJoinOnlineMatch({
                        mapId: selectedMap,
                        gameMode: selectedMode,
                        roomId: customRoomCode.trim() || (syncToSector8 ? 'SECTOR-8' : undefined),
                        team: selectedMode === 'tdm' || selectedMode === 'tdm_warzone' || selectedMode === 'search_and_destroy' ? selectedTeam : undefined,
                        botCount: crewCount,
                        maxPlayers: roomCapacity,
                        isPrivate: isPrivateRoom,
                        roomName: customRoomName.trim() || undefined,
                      })
                    }
                    className="min-h-[46px] px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-mono font-black text-sm uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-[0_0_25px_rgba(245,158,11,0.4)] transition-all"
                  >
                    <Users className="w-4 h-4" />
                    <span>Join Online Match (45s Queue)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: FIXED CHARACTERS SELECTION */}
        {activeView === 'characters' && (
          <div className="bg-[#080d19] border border-slate-800 rounded-xl p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-800">
              <div>
                <div className="text-[10px] uppercase font-mono text-amber-400 font-bold">
                  WARRIOR ROSTER // FIXED CLASS ARCHETYPES
                </div>
                <h2 className="text-xl sm:text-2xl font-black italic uppercase text-white font-mono">
                  SELECT COMBAT WARRIOR
                </h2>
              </div>
              <button
                onClick={() => setActiveView('home')}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs uppercase cursor-pointer"
              >
                RETURN
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {FIXED_CHARACTERS.map((char) => {
                const hero = HERO_DEFINITIONS[char.heroId];
                const isSelected = selectedHeroId === char.heroId;

                return (
                  <div
                    key={char.id}
                    onClick={() => {
                      sounds.playGunshot(char.heroId);
                      onSelectHero(char.heroId);
                    }}
                    className={`p-4 rounded-xl border flex flex-col justify-between transition-all cursor-pointer group ${
                      isSelected
                        ? 'bg-slate-900/90 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.25)]'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          {char.role}
                        </span>
                        {isSelected && (
                          <span className="text-[9px] uppercase font-mono font-bold px-2 py-0.5 rounded bg-amber-500 text-black flex items-center gap-1">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                            <span>EQUIPPED</span>
                          </span>
                        )}
                      </div>

                      <div className="mb-3 group-hover:scale-105 transition-transform">
                        <CharacterAvatar heroId={hero.id} size="lg" callsign={hero.name} />
                      </div>

                      <h3 className="text-lg font-black font-mono text-white uppercase group-hover:text-amber-400 transition-colors">
                        {char.name}
                      </h3>
                      {HERO_LORE[char.heroId] && (
                        <div className="text-[10px] text-amber-300/80 font-mono">
                          {HERO_LORE[char.heroId].callsign} · {HERO_LORE[char.heroId].epithet}
                        </div>
                      )}
                      <div className="text-xs text-amber-400 font-mono mb-2">
                        {char.weapon}
                      </div>

                      <p className="text-[11px] text-slate-400 font-mono leading-relaxed mb-4">
                        {char.description}
                      </p>
                    </div>

                    {/* Stats */}
                    <div className="space-y-1.5 border-t border-slate-800 pt-3 text-[10px] font-mono">
                      <div className="flex justify-between text-slate-400">
                        <span>HEALTH:</span>
                        <span className="font-bold text-emerald-400">{hero.maxHp} HP</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>ARMOR:</span>
                        <span className="font-bold text-sky-400">{hero.maxArmor} AP</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>ABILITY:</span>
                        <span className="font-bold text-amber-400">{hero.abilityName}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* VIEW 4: DEDICATED LEADERBOARDS SECTION */}
        {activeView === 'leaderboards' && (
          <div className="max-w-5xl mx-auto w-full bg-[#080d19] border border-slate-800 rounded-xl p-4 sm:p-6 shadow-2xl flex flex-col md:max-h-[82vh]">
            {/* Leaderboards Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/40 flex items-center justify-center text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)]">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] uppercase font-mono text-amber-400 font-bold flex items-center gap-2">
                    <span>Irete Labs · Global Standings</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black italic uppercase text-white font-mono">
                    OYEKU KILLZONE 0 LEADERBOARDS
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {onRefreshLeaderboard && (
                  <button
                    onClick={onRefreshLeaderboard}
                    disabled={isRefreshingLeaderboard}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingLeaderboard ? 'animate-spin' : ''}`} />
                    <span>REFRESH</span>
                  </button>
                )}
                <button
                  onClick={onOpenLastWeekWinners}
                  className="px-3 py-1.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  title="View Last Week's Certified Tournament Champions"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>LAST WEEK'S CHAMPIONS</span>
                </button>
                <button
                  onClick={() => setActiveView('missions')}
                  className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black text-xs font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                >
                  <Play className="w-3.5 h-3.5 fill-black" />
                  <span>DEPLOY SOLO RUN</span>
                </button>
                <button
                  onClick={() => setActiveView('home')}
                  className="px-3.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-mono text-xs uppercase cursor-pointer flex items-center gap-1.5 border border-slate-700"
                  title="Close Leaderboard & Return to Command Center"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>CLOSE</span>
                </button>
              </div>
            </div>

            {/* 4 Tabs: THIS WEEK, ALL-TIME, LAST WEEK, DAILY */}
            <div className="flex flex-wrap items-center gap-2 mb-4 pb-3 border-b border-slate-800/80">
              {[
                { id: 'thisWeek' as LeaderboardTab, label: "THIS WEEK'S LEADERBOARD", desc: 'Active Tournament Circuit', icon: Flame },
                { id: 'allTime' as LeaderboardTab, label: 'ALL-TIME LEADERBOARD', desc: 'Hall of Combat Legends', icon: Trophy },
                { id: 'lastWeek' as LeaderboardTab, label: "LAST WEEK'S LEADERBOARD", desc: 'Past Tournament Results', icon: Award },
                { id: 'daily' as LeaderboardTab, label: 'DAILY LEADERBOARD', desc: '24-Hour Tactical Cycle', icon: Target },
              ].map((tab) => {
                const isActive = leaderboardTab === tab.id;
                const IconComp = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setLeaderboardTab(tab.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-amber-500 text-black border border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.35)]'
                        : 'bg-slate-900/80 text-slate-400 hover:text-white hover:bg-slate-850 border border-slate-800'
                    }`}
                  >
                    <IconComp className={`w-3.5 h-3.5 ${isActive ? 'text-black' : 'text-amber-400'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tactical Rankings Table */}
            <div className="flex-1 overflow-y-auto overflow-x-auto border border-slate-800 rounded-lg bg-slate-950/70">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="text-[10px] uppercase text-slate-400 border-b border-slate-800 bg-slate-900/80">
                    <th className="py-2.5 px-3">RANK</th>
                    <th className="py-2.5 px-3">WARRIOR</th>
                    <th className="py-2.5 px-3 text-center">KILLS</th>
                    <th className="py-2.5 px-3 text-center">DEATHS</th>
                    <th className="py-2.5 px-3 text-center">K/D</th>
                    <th className="py-2.5 px-3 text-center">WINS</th>
                    <th className="py-2.5 px-3 text-right">COMBAT SCORE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850">
                  {((safeLeaderboardData[leaderboardTab] || [])).map((entry, idx) => {
                    const hero = HERO_DEFINITIONS[entry.heroId] || HERO_DEFINITIONS.sniper;
                    const isTop1 = idx === 0;
                    const isTop2 = idx === 1;
                    const isTop3 = idx === 2;

                    return (
                      <tr
                        key={entry.id}
                        className={`hover:bg-slate-900/60 transition-colors ${
                          isTop1
                            ? 'bg-amber-500/10'
                            : isTop2
                            ? 'bg-slate-400/10'
                            : isTop3
                            ? 'bg-amber-700/10'
                            : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            {isTop1 ? (
                              <span className="w-6 h-6 rounded bg-amber-500 text-black font-black text-xs flex items-center justify-center shadow-[0_0_10px_rgba(245,158,11,0.5)]">
                                1
                              </span>
                            ) : isTop2 ? (
                              <span className="w-6 h-6 rounded bg-slate-300 text-black font-black text-xs flex items-center justify-center">
                                2
                              </span>
                            ) : isTop3 ? (
                              <span className="w-6 h-6 rounded bg-amber-700 text-white font-black text-xs flex items-center justify-center">
                                3
                              </span>
                            ) : (
                              <span className="w-6 text-center text-slate-500 font-bold">
                                {idx + 1}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <CharacterAvatar heroId={entry.heroId} size="xs" callsign={entry.name} />
                            <div className="flex flex-col">
                              <span className="font-bold text-white text-xs">{entry.name}</span>
                              {entry.title && (
                                <span className="text-[9px] text-amber-400/80">{entry.title}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center text-rose-400 font-bold">
                          {entry.kills}
                        </td>
                        <td className="py-3 px-3 text-center text-slate-400">
                          {entry.deaths}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-amber-400">
                          {entry.kd}
                        </td>
                        <td className="py-3 px-3 text-center text-emerald-400 font-bold">
                          {entry.wins}
                        </td>
                        <td className="py-3 px-3 text-right font-black text-amber-400 text-sm">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 5: ÌṢẸ́ MISSIONS, RANKS & SEASON PASS */}
        {activeView === 'quests' && (
          <div className="max-w-4xl mx-auto w-full">
            <ProgressionPanel onReturn={() => setActiveView('home')} onOpenSkills={onOpenSkills} />
          </div>
        )}

        {/* VIEW 6: SETTINGS, CALLSIGN & CONTROL CALIBRATION */}
        {activeView === 'settings' && (
          <div className="max-w-2xl mx-auto w-full bg-[#080d19] border border-slate-800 rounded-xl p-4 sm:p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="text-[10px] uppercase font-mono text-amber-400 font-bold">
                  OPERATIONAL PARAMETERS
                </div>
                <h2 className="text-xl font-black italic uppercase text-white font-mono">
                  TERMINAL SETTINGS
                </h2>
              </div>
              <button
                onClick={() => setActiveView('home')}
                className="min-h-[40px] px-3.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs uppercase cursor-pointer"
              >
                RETURN
              </button>
            </div>

            {/* Guest Display Name / Operative Account */}
            <form onSubmit={handleSaveName}>
              <label className="block text-xs font-mono font-bold text-slate-300 uppercase mb-1">
                {isAuthenticated ? 'SIGNED-IN OBARA WARRIOR NAME' : 'GUEST WARRIOR NAME (UNRANKED)'}
              </label>
              <p className="text-[11px] text-slate-500 font-mono mb-2">
                {isAuthenticated
                  ? 'You are signed in with a PIN-protected Warrior Name. Open Obara Account to switch or sign out.'
                  : 'Play as a Guest anytime, or open Obara Account in the header to set a Warrior Name + PIN for Leaderboard ranking.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  maxLength={16}
                  disabled={isAuthenticated}
                  placeholder="Enter guest Warrior Name..."
                  className="flex-1 bg-slate-900 border border-slate-700 focus:border-amber-400 px-3.5 py-2.5 rounded text-sm font-mono text-white outline-none disabled:opacity-60 min-h-[44px]"
                />
                {isAuthenticated && onOpenAuthModal ? (
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="min-h-[44px] px-4 py-2.5 rounded bg-sky-500 hover:bg-sky-400 text-black font-black uppercase font-mono text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>ACCOUNT</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-black uppercase font-mono text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>SAVE NAME</span>
                  </button>
                )}
              </div>
              {nameSavedNotice && (
                <div className="text-emerald-400 text-xs font-mono mt-1.5 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Guest display name updated to &quot;{playerName}&quot;.</span>
                </div>
              )}
            </form>

            {/* Audio Toggle & Field Guide Replay */}
            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-300 font-mono uppercase">
                    MASTER AUDIO SYNTHESIZER
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Synthesized combat SFX and tactical audio cues
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const muted = sounds.toggleMute();
                    juiceAudio.setMuted(muted);
                    setSoundMuted(muted);
                  }}
                  className={`min-h-[44px] min-w-[44px] p-2.5 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                    soundMuted
                      ? 'bg-rose-950/40 border-rose-600 text-rose-400'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <div className="text-xs font-bold text-slate-300 font-mono uppercase">
                    NEW PLAYER FIELD GUIDE
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Review movement, auto-fire cones, abilities &amp; ranked PIN rules
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenOnboarding}
                  className="min-h-[44px] px-3.5 rounded border border-sky-500/40 bg-sky-950/40 hover:bg-sky-900/50 text-sky-300 font-mono font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>OPEN GUIDE</span>
                </button>
              </div>

              {onOpenBugReport && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <div className="text-xs font-bold text-slate-300 font-mono uppercase">
                      BUG REPORTS &amp; PLAYER FEEDBACK
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Report gameplay bugs with automatic browser &amp; device diagnostics
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenBugReport}
                    className="min-h-[44px] px-3.5 rounded border border-amber-500/40 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 font-mono font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Bug className="w-3.5 h-3.5" />
                    <span>REPORT A BUG</span>
                  </button>
                </div>
              )}
            </div>

            {/* Interactive Touch & Stick Calibration */}
            <div className="border-t border-slate-800 pt-5">
              <ControlCalibrationPanel config={controlsConfig} onChange={onChangeControlsConfig} />
            </div>
          </div>
        )}
      </main>

      {/* Studio, Legal Policies & Skill-Based Game Disclosure Footer */}
      <footer className="relative z-20 px-4 sm:px-8 py-4 border-t border-slate-900 bg-slate-950/90 space-y-2.5 text-[11px] font-mono text-slate-400">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/irete_labs_diagonal_cutout_1823dad1.png"
              alt="Irete Labs"
              referrerPolicy="no-referrer"
              className="w-5 h-5 object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <span>
              <strong className="text-slate-200">Oyeku Killzone 0</strong> · Developed by{' '}
              <strong className="text-white">Irete Labs</strong> · Powered by the{' '}
              <strong className="text-amber-400">OSE Engine</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 tabular-nums">
            {onOpenLegal && (
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }}
                  className="hover:text-amber-300 underline underline-offset-2 whitespace-nowrap"
                >
                  Terms of Service
                </a>
                <span className="text-slate-600">·</span>
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }}
                  className="hover:text-amber-300 underline underline-offset-2 whitespace-nowrap"
                >
                  Privacy Policy
                </a>
                <span className="text-slate-600">·</span>
                <a
                  href="/refund"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('refund');
                  }}
                  className="hover:text-amber-300 underline underline-offset-2 whitespace-nowrap"
                >
                  Refund Policy
                </a>
                {MONITORING_CONFIG.supportEmail && (
                  <>
                    <span className="text-slate-600">·</span>
                    <a
                      href={`mailto:${MONITORING_CONFIG.supportEmail}`}
                      className="text-sky-300 hover:text-sky-200 underline underline-offset-2 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Mail className="w-3 h-3" />
                      <span>{MONITORING_CONFIG.supportEmail}</span>
                    </a>
                  </>
                )}
              </div>
            )}
            {onOpenBugReport && (
              <button
                type="button"
                onClick={onOpenBugReport}
                className="min-h-[36px] px-3 py-1 rounded border border-amber-500/40 bg-amber-950/30 hover:bg-amber-900/50 text-amber-300 font-bold uppercase text-[11px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Report a Bug</span>
              </button>
            )}
            {MONITORING_CONFIG.discordUrl && (
              <a
                href={MONITORING_CONFIG.discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1 rounded border border-indigo-500/40 bg-indigo-950/30 hover:bg-indigo-900/50 text-indigo-300 font-bold uppercase text-[11px] flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Discord</span>
              </a>
            )}
            <span className="text-amber-400 font-bold">Credits: {playerCoins.toLocaleString()}</span>
          </div>
        </div>
        <div className="text-[10px] text-slate-400/90 border-t border-slate-900 pt-2 leading-relaxed">
          {SKILL_BASED_DISCLOSURE}
        </div>
      </footer>
    </div>
  );
};
