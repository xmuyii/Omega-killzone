import React, { useState } from 'react';
import { HeroId, GameMode, TeamId, WeaponId, EffectId, MapId } from '../types/game';
import { HERO_DEFINITIONS } from '../game/constants';
import { CUSTOM_WEAPONS, SPECIAL_EFFECTS, MAP_OPTIONS, COMBAT_SKILL_MAP, getProgression } from '../game/loadoutData';
import { requestLandscapeMode } from '../utils/orientation';
import {
  Shield,
  Zap,
  Ghost,
  ShieldAlert,
  Heart,
  Gauge,
  Crosshair,
  ArrowRight,
  Swords,
  Users,
  Store,
  ShoppingBag,
  Coins,
  Sparkles,
  Bomb,
  Settings,
  MapPin,
  Trophy,
} from 'lucide-react';

interface JoinLobbyModalProps {
  initialName: string;
  initialRoomId: string;
  initialHeroId: HeroId;
  initialMapId?: MapId;
  equippedWeaponId: WeaponId;
  equippedEffectId: EffectId;
  playerCoins: number;
  turretCount: number;
  onOpenShop: () => void;
  onOpenSkills?: () => void;
  onOpenSettings?: () => void;
  onJoin: (
    name: string,
    roomId: string,
    heroId: HeroId,
    gameMode: GameMode,
    mapId: MapId,
    team?: TeamId,
    customConfig?: { maxPlayers: number; botCount: number }
  ) => void;
}

export const JoinLobbyModal: React.FC<JoinLobbyModalProps> = ({
  initialName,
  initialRoomId,
  initialHeroId,
  initialMapId = 'cyber-complex',
  equippedWeaponId,
  equippedEffectId,
  playerCoins,
  turretCount,
  onOpenShop,
  onOpenSkills,
  onOpenSettings,
  onJoin,
}) => {
  const [name] = useState(initialName || `Warrior-${Math.floor(Math.random() * 900 + 100)}`);
  const [roomId, setRoomId] = useState(initialRoomId || 'solo-arena');
  const [gameMode, setGameMode] = useState<GameMode>('ffa');
  const [mapId, setMapId] = useState<MapId>(initialMapId);
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [rivalCrewCount, setRivalCrewCount] = useState<number>(7);
  const [heroId, setHeroId] = useState<HeroId>(() => {
    if (initialHeroId === 'bastion') return 'marksman';
    if (initialHeroId === 'mirage' || initialHeroId === 'valkyrie' || initialHeroId === 'raven') return 'sniper';
    if (initialHeroId === 'sparkle') return 'shotgun';
    if (initialHeroId === 'titan' || initialHeroId === 'stalker') return 'assault';
    if (['sniper', 'shotgun', 'assault', 'marksman'].includes(initialHeroId)) return initialHeroId;
    return 'assault';
  });

  const equippedWeapon = CUSTOM_WEAPONS[equippedWeaponId] || CUSTOM_WEAPONS.standard;
  const equippedEffect = SPECIAL_EFFECTS[equippedEffectId] || SPECIAL_EFFECTS.neon_cyan;
  const equippedSkills = (getProgression().equippedSkills || []).slice(0, 2);

  const playableHeroes = [
    HERO_DEFINITIONS.sniper,
    HERO_DEFINITIONS.shotgun,
    HERO_DEFINITIONS.assault,
    HERO_DEFINITIONS.marksman,
  ];

  const selectedHero = HERO_DEFINITIONS[heroId] || HERO_DEFINITIONS.assault;

  const isTeamMode =
    gameMode === 'tdm' || gameMode === 'tdm_warzone' || gameMode === 'search_and_destroy';

  const handleDeploySolo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    requestLandscapeMode().catch(() => {});
    onJoin(
      name.trim(),
      roomId.trim().toLowerCase() || 'solo-arena',
      heroId,
      gameMode,
      mapId,
      isTeamMode ? selectedTeam : undefined,
      { maxPlayers, botCount: Math.min(rivalCrewCount, maxPlayers - 1) }
    );
  };

  const getAbilityIcon = (id: HeroId) => {
    switch (id) {
      case 'sniper':
        return <Zap className="w-4 h-4" />;
      case 'shotgun':
        return <Bomb className="w-4 h-4" />;
      case 'assault':
        return <Ghost className="w-4 h-4" />;
      case 'marksman':
        return <ShieldAlert className="w-4 h-4" />;
      default:
        return <Shield className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050506]/92 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      style={{
        backgroundImage: 'radial-gradient(#1e1e38 1px, transparent 1px)',
        backgroundSize: '32px 32px',
      }}
    >
      <div className="bg-slate-900/95 border border-slate-700/80 rounded-2xl w-full max-w-3xl p-6 sm:p-8 shadow-2xl animate-scale-in font-sans backdrop-blur-xl relative my-auto">
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-1 bg-gradient-to-r from-transparent to-transparent opacity-90"
          style={{ backgroundImage: `linear-gradient(to right, transparent, ${selectedHero.color}, transparent)` }}
        />

        {/* Title Header */}
        <div className="text-center mb-6">
          <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 font-bold mb-2">
            Irete Labs · Powered by OSE Engine
          </div>
          <h1 className="text-3xl sm:text-4xl font-black italic tracking-tight text-white flex items-center justify-center gap-2">
            <span>OYEKU</span>
            <span className="text-red-500 not-italic">KILLZONE</span>
            <span className="text-amber-500 font-mono not-italic">0</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            Play solo anytime against Nigerian Rival Business Crews. Your score syncs to the persistent leaderboard when your run completes.
          </p>
        </div>

        <form onSubmit={handleDeploySolo} className="space-y-5">
          {/* Hero Selection */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-[11px] uppercase tracking-widest text-slate-300 font-bold flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-amber-400" />
                <span>Select Combat Warrior</span>
              </label>
              <span className="text-[10px] font-mono text-slate-400">Click to preview & equip</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {playableHeroes.map((h) => {
                const isSelected = h.id === heroId;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHeroId(h.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800/95 border-amber-400 ring-2 ring-amber-400/40 shadow-[0_0_20px_rgba(245,158,11,0.25)] scale-[1.02]'
                        : 'bg-[#08080c]/80 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-full h-1.5 rounded-full mb-2" style={{ backgroundColor: h.color }} />
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-black text-sm text-white tracking-wide">{h.name}</span>
                        <span
                          className="text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider"
                          style={{
                            backgroundColor: `${h.color}20`,
                            color: h.color,
                            border: `1px solid ${h.color}40`,
                          }}
                        >
                          {h.role}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-1 mb-2.5">{h.title}</p>
                    </div>

                    <div className="space-y-1 text-[11px] font-mono border-t border-slate-800/80 pt-2 text-slate-300">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Heart className="w-3 h-3 text-emerald-400" /> HP:
                        </span>
                        <span className="font-bold text-emerald-400">{h.maxHp}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Crosshair className="w-3 h-3 text-amber-400" /> Range:
                        </span>
                        <span className="font-bold text-amber-400">{h.fireRange}px</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Gauge className="w-3 h-3 text-sky-400" /> Speed:
                        </span>
                        <span className="font-bold text-sky-400">{h.speed}</span>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-black font-black text-[10px] flex items-center justify-center shadow">
                        ✓
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Hero Dossier */}
          <div className="bg-[#060609]/95 border border-slate-800 rounded-xl p-4 text-xs font-mono">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-sm tracking-wide uppercase" style={{ color: selectedHero.color }}>
                    {selectedHero.name} — {selectedHero.title}
                  </span>
                </div>
                <div className="text-slate-400 text-[11px]">
                  Weapon: <span className="text-white font-semibold">{selectedHero.weaponName}</span>{' '}
                  <span className="text-amber-400 font-semibold">
                    ({selectedHero.fireRange}px range, {selectedHero.bulletDamage} dmg)
                  </span>
                </div>
              </div>

              <div className="sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
                <span className="text-slate-400 text-[10px] uppercase tracking-wider block mb-0.5">Special Ability</span>
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded">
                  {getAbilityIcon(selectedHero.id)}
                  <span>{selectedHero.abilityName}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Callsign & Sector Target */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                  Warrior Name
                </label>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-mono font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Settings className="w-3 h-3" />
                    <span>CHANGE NAME</span>
                  </button>
                )}
              </div>
              <div className="w-full bg-[#060609] border border-slate-700/90 rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-white font-mono text-sm font-bold tracking-wide">{name}</span>
                </div>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700 flex items-center gap-1">
                  <Trophy className="w-3 h-3" /> SYNCED
                </span>
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block mb-1.5">
                Scoreboard Circuit
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRoomId('solo-arena')}
                  className={`p-2 rounded-lg border text-left text-xs font-mono cursor-pointer transition-all ${
                    roomId !== 'sector-8'
                      ? 'bg-sky-950/70 border-sky-400 text-sky-200'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-bold">Global Circuit</div>
                  <div className="text-[10px] text-slate-400">Main leaderboard sync</div>
                </button>
                <button
                  type="button"
                  onClick={() => setRoomId('sector-8')}
                  className={`p-2 rounded-lg border text-left text-xs font-mono cursor-pointer transition-all ${
                    roomId === 'sector-8'
                      ? 'bg-amber-950/70 border-amber-400 text-amber-200'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-bold">Sector 8 Crucible</div>
                  <div className="text-[10px] text-slate-400">Global + Sector 8 sync</div>
                </button>
              </div>
            </div>
          </div>

          {/* Map Picker */}
          <div>
            <label className="block text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>Select Arena Map</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {MAP_OPTIONS.map((m) => {
                const isSelected = mapId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMapId(m.id)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800 border-amber-400 ring-1 ring-amber-400/40'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="w-full h-1 rounded-full mb-1.5" style={{ backgroundColor: m.badgeColor }} />
                    <div className="text-xs font-bold text-white">{m.name}</div>
                    <div className="text-[10px] text-slate-400">{m.theme}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Loadout Summary */}
          <div className="bg-[#080d1e]/95 border border-amber-500/40 rounded-xl p-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
              <div>
                <span className="text-[10px] font-mono tracking-widest text-amber-400 uppercase font-bold flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Warrior Loadout & Arsenal
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="bg-black/60 border border-amber-500/40 px-3 py-1 rounded-lg flex items-center gap-1.5 text-xs font-mono">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-bold text-amber-300">{playerCoins.toLocaleString()}</span>
                  <span className="text-[9px] text-slate-500">COINS</span>
                </div>
                {onOpenSkills && (
                  <button
                    type="button"
                    onClick={onOpenSkills}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold font-mono text-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>SKILLS ({equippedSkills.length}/2)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold font-mono text-xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>ARMORY / SHOP</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs font-mono">
              <div className="bg-slate-900/80 border border-slate-700/80 p-2.5 rounded-lg">
                <span className="text-[9px] uppercase text-slate-400 block mb-1">Primary Weapon</span>
                <div className="font-black text-white truncate">{equippedWeapon.name}</div>
                <div className="text-[10px] text-slate-400 mt-1">
                  Dmg: <strong className="text-white">{equippedWeapon.damage * equippedWeapon.pellets}</strong> • Cap:{' '}
                  <strong className="text-emerald-400">{equippedWeapon.maxAmmo}</strong>
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-700/80 p-2.5 rounded-lg">
                <span className="text-[9px] uppercase text-slate-400 block mb-1">Tracer FX</span>
                <div className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: equippedEffect.color }}
                  />
                  <span className="font-black text-white">{equippedEffect.name}</span>
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-700/80 p-2.5 rounded-lg">
                <span className="text-[9px] uppercase text-slate-400 block mb-1">Sentry Turrets [T]</span>
                <div className="font-black text-emerald-400">{turretCount} / 5 Ready</div>
              </div>
              <div className="bg-slate-900/80 border border-slate-700/80 p-2.5 rounded-lg">
                <span className="text-[9px] uppercase text-slate-400 block mb-1">Combat Skills</span>
                <div className="font-black text-sky-300 truncate">
                  {equippedSkills.length > 0
                    ? equippedSkills.map((id) => COMBAT_SKILL_MAP[id]?.name || id).join(' · ')
                    : 'None equipped'}
                </div>
              </div>
            </div>
          </div>

          {/* Mode Selection + Custom Room Size */}
          <div className="bg-[#080c18]/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <label className="block text-[10px] uppercase tracking-widest text-slate-400 font-bold flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-amber-400" />
              <span>Solo Combat Mode</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'ffa' as GameMode, label: 'Free For All', desc: '300s arena battle' },
                { id: 'tdm' as GameMode, label: 'TDM (2 Teams)', desc: 'Zones A–D • 100|100 lives' },
                { id: 'tdm_warzone' as GameMode, label: 'TDM Warzone (4 Teams)', desc: 'Zones A–H • 4 squads' },
                { id: 'br' as GameMode, label: 'Battle Royale', desc: 'Shrinking storm • 1 life' },
                { id: 'search_and_destroy' as GameMode, label: 'Search & Destroy', desc: '8 rounds × 120s tactical' },
                { id: 'training' as GameMode, label: 'Training', desc: '180s drills & practice' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setGameMode(m.id)}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${
                    gameMode === m.id
                      ? 'bg-amber-500/15 border-amber-400 text-amber-300 ring-1 ring-amber-400/40'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <span className="font-bold text-xs uppercase flex items-center gap-1">
                    {m.id === 'training' && <Store className="w-3.5 h-3.5 text-emerald-400" />}
                    <span>{m.label}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 mt-1">{m.desc}</span>
                </button>
              ))}
            </div>

            {isTeamMode && (
              <div className="pt-2 border-t border-slate-800/80">
                <label className="block text-[10px] uppercase tracking-widest text-slate-400 font-bold mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span>Choose Your Squad</span>
                </label>
                <div className={`grid gap-2 ${gameMode === 'tdm_warzone' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
                  {(gameMode === 'tdm_warzone'
                    ? (['alpha', 'bravo', 'charlie', 'delta'] as TeamId[])
                    : (['alpha', 'bravo'] as TeamId[])
                  ).map((tId) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setSelectedTeam(tId)}
                      className={`py-1.5 px-2 rounded border text-[11px] font-mono font-bold uppercase cursor-pointer ${
                        selectedTeam === tId
                          ? 'bg-sky-950 border-amber-400 text-amber-300'
                          : 'bg-slate-900/50 border-slate-800 text-slate-400'
                      }`}
                    >
                      Squad {tId}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Arena Slots & Rival Business Crew Count */}
            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 uppercase mb-1">
                  <span>Room Capacity (Default 8 / 4v4)</span>
                  <span className="text-amber-300 font-bold">{maxPlayers} Warriors</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={18}
                  value={maxPlayers}
                  onChange={(e) => {
                    const nextMax = Number(e.target.value);
                    setMaxPlayers(nextMax);
                    setRivalCrewCount((prev) => Math.min(prev, nextMax - 1));
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 uppercase mb-1">
                  <span>Rival Business Crews</span>
                  <span className="text-emerald-300 font-bold">{Math.min(rivalCrewCount, maxPlayers - 1)} Crews</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, maxPlayers - 1)}
                  value={Math.min(rivalCrewCount, Math.max(1, maxPlayers - 1))}
                  onChange={(e) => setRivalCrewCount(Number(e.target.value))}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 border border-amber-400 text-black font-black tracking-wider text-sm rounded-xl shadow-[0_0_25px_rgba(245,158,11,0.35)] cursor-pointer transition-all flex items-center justify-center gap-2"
          >
            <Zap className="w-4 h-4 fill-black" />
            <span>
              DEPLOY SOLO RUN • {selectedHero.name.toUpperCase()} ({gameMode.replace(/_/g, ' ').toUpperCase()})
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-5 pt-3 border-t border-slate-800/80 text-center text-slate-500 text-[11px] font-mono">
          Controls: WASD Move • Mouse Aim • Auto-Fire • Space Ability • R Reload • T Turret • G Grenade • H Change Warrior
        </div>
      </div>
    </div>
  );
};
