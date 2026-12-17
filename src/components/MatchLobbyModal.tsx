import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  Clock,
  Store,
  Copy,
  Check,
  Zap,
  Shield,
  X,
  AlertTriangle,
  Radio,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  Bush,
  EffectId,
  GameMode,
  GameWorldState,
  HeroId,
  MapId,
  TeamId,
  Wall,
  WeaponId,
} from '../types/game';
import { HERO_DEFINITIONS } from '../game/constants';
import { MAP_OPTIONS, getProgression } from '../game/loadoutData';

export interface WaitingPlayerSummary {
  id: string;
  name: string;
  heroId: HeroId;
  team?: TeamId;
  joinedAt: number;
}

export interface LiveRoomSummary {
  id: string;
  name?: string;
  gameMode: GameMode;
  mapId: MapId;
  status: 'waiting' | 'playing' | 'ended' | 'in_progress' | 'break';
  playerCount: number;
  maxPlayers: number;
  botCount?: number;
  isPrivate?: boolean;
  secondsRemaining: number;
}

export interface MultiplayerMatchStartPayload {
  ws: WebSocket;
  playerId: string;
  roomId: string;
  mapId: MapId;
  gameMode: GameMode;
  walls: Wall[];
  bushes: Bush[];
  world: GameWorldState;
}

interface MatchLobbyModalProps {
  isOpen: boolean;
  playerName: string;
  heroId: HeroId;
  gameMode: GameMode;
  mapId: MapId;
  team?: TeamId;
  requestedRoomId?: string;
  botCount?: number;
  maxPlayers?: number;
  isPrivate?: boolean;
  roomName?: string;
  weaponId: WeaponId;
  effectId: EffectId;
  turretCount: number;
  onCancel: () => void;
  onFallbackSolo: (cfg: { mapId: MapId; gameMode: GameMode; roomId: string; team?: TeamId; botCount?: number }) => void;
  onMatchStarted: (payload: MultiplayerMatchStartPayload) => void;
}

export const MatchLobbyModal: React.FC<MatchLobbyModalProps> = ({
  isOpen,
  playerName,
  heroId,
  gameMode,
  mapId,
  team,
  requestedRoomId,
  botCount,
  maxPlayers: configuredMaxPlayers = 8,
  isPrivate = false,
  roomName,
  weaponId,
  effectId,
  turretCount,
  onCancel,
  onFallbackSolo,
  onMatchStarted,
}) => {
  const wsRef = useRef<WebSocket | null>(null);
  const handedOffRef = useRef<boolean>(false);

  const [connState, setConnState] = useState<'connecting' | 'waiting' | 'unsupported' | 'error'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [roomId, setRoomId] = useState<string>(requestedRoomId || '');
  const [secondsRemaining, setSecondsRemaining] = useState<number>(45);
  const [maxPlayers, setMaxPlayers] = useState<number>(configuredMaxPlayers || 8);
  const [waitingPlayers, setWaitingPlayers] = useState<WaitingPlayerSummary[]>([]);
  const [selectedHero, setSelectedHero] = useState<HeroId>(heroId);
  const [selectedTeam, setSelectedTeam] = useState<TeamId | undefined>(team);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [activeRooms, setActiveRooms] = useState<LiveRoomSummary[]>([]);
  const [roomFilterMode, setRoomFilterMode] = useState<string>('all');
  const [customCodeInput, setCustomCodeInput] = useState<string>(requestedRoomId || '');

  const connectToQueue = (overrideRoomCode?: string) => {
    handedOffRef.current = false;
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    setConnState('connecting');
    setErrorMsg('');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    let opened = false;
    const timeoutId = window.setTimeout(() => {
      if (!opened) {
        setConnState('unsupported');
        setErrorMsg(
          'Live multiplayer server could not be reached over WebSockets on this host. You can deploy an instant Solo Arena match right now.'
        );
        try {
          ws.close();
        } catch {}
      }
    }, 3800);

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const isTeamMode =
      gameMode === 'tdm' || gameMode === 'tdm_warzone' || gameMode === 'search_and_destroy';

    ws.onopen = () => {
      opened = true;
      window.clearTimeout(timeoutId);
      setConnState('waiting');
      const prog = getProgression();
      const equippedCosmetics = prog.equipped;
      ws.send(
        JSON.stringify({
          type: 'join_queue',
          name: playerName,
          heroId: selectedHero,
          gameMode,
          mapId,
          team: isTeamMode ? selectedTeam || 'alpha' : undefined,
          roomId: (overrideRoomCode ?? requestedRoomId ?? '').trim(),
          weaponId,
          effectId,
          turretCount,
          skinId: equippedCosmetics.skinId,
          trailId: equippedCosmetics.trailId,
          skills: (prog.equippedSkills || []).slice(0, 2),
          customConfig: {
            roomName,
            maxPlayers: configuredMaxPlayers,
            botCount: typeof botCount === 'number' ? botCount : Math.max(0, configuredMaxPlayers - 1),
            isPrivate,
          },
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'waiting_room_update') {
          setConnState('waiting');
          setRoomId(msg.roomId || '');
          setSecondsRemaining(typeof msg.secondsRemaining === 'number' ? msg.secondsRemaining : 45);
          setMaxPlayers(typeof msg.maxPlayers === 'number' ? msg.maxPlayers : configuredMaxPlayers);
          setWaitingPlayers(Array.isArray(msg.players) ? msg.players : []);
        } else if (msg.type === 'match_started') {
          handedOffRef.current = true;
          window.clearTimeout(timeoutId);
          onMatchStarted({
            ws,
            playerId: msg.playerId,
            roomId: msg.roomId,
            mapId: msg.mapId || mapId,
            gameMode: msg.gameMode || gameMode,
            walls: msg.walls || [],
            bushes: msg.bushes || [],
            world: msg.world,
          });
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onerror = () => {
      window.clearTimeout(timeoutId);
      if (!handedOffRef.current) {
        setConnState('unsupported');
        setErrorMsg(
          'WebSocket multiplayer is unavailable on this serverless deployment (use a Node server host like Railway/Render/Fly or play Solo Arena).'
        );
      }
    };

    ws.onclose = () => {
      window.clearTimeout(timeoutId);
      if (!handedOffRef.current && opened) {
        setConnState((prev) => (prev === 'waiting' ? 'error' : prev));
      }
    };
  };

  const fetchOpenRooms = (modeFilter: string = roomFilterMode) => {
    const q = modeFilter && modeFilter !== 'all' ? `?mode=${encodeURIComponent(modeFilter)}` : '';
    fetch(`/api/rooms${q}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.rooms)) {
          setActiveRooms(d.rooms);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!isOpen) return;

    setSelectedHero(heroId);
    setSelectedTeam(team);
    setCustomCodeInput(requestedRoomId || '');

    let cancelled = false;

    fetch('/api/health')
      .then((r) => r.json())
      .then((health) => {
        if (cancelled) return;
        if (health && health.websocketSupported === false) {
          setConnState('unsupported');
          setErrorMsg(
            'This host is running in serverless mode (Vercel), which supports persistent accounts & leaderboards but cannot host live WebSocket match rooms. Deploy on Railway/Render/Fly for live PvP, or launch Solo Arena.'
          );
          return;
        }
        connectToQueue(requestedRoomId);
        fetchOpenRooms(roomFilterMode);
      })
      .catch(() => {
        if (!cancelled) {
          connectToQueue(requestedRoomId);
        }
      });

    return () => {
      cancelled = true;
      if (wsRef.current && !handedOffRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const mapMeta = MAP_OPTIONS.find((m) => m.id === mapId) || MAP_OPTIONS[0];
  const emptyCrewSlots = Math.max(0, maxPlayers - waitingPlayers.length);
  const progressPct = Math.max(0, Math.min(100, (secondsRemaining / 45) * 100));
  const isTeamMode =
    gameMode === 'tdm' || gameMode === 'tdm_warzone' || gameMode === 'search_and_destroy';
  const availableTeams: TeamId[] =
    gameMode === 'tdm_warzone' ? ['alpha', 'bravo', 'charlie', 'delta'] : ['alpha', 'bravo'];

  const handleUpdatePrefs = (nextHero: HeroId, nextTeam?: TeamId) => {
    setSelectedHero(nextHero);
    if (nextTeam) setSelectedTeam(nextTeam);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'update_lobby_prefs',
          heroId: nextHero,
          team: isTeamMode ? nextTeam || selectedTeam : undefined,
        })
      );
    }
  };

  const handleDeployNow = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'start_match_now' }));
    }
  };

  const handleCopyCode = () => {
    if (!roomId) return;
    try {
      navigator.clipboard.writeText(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 touch-pan-y overscroll-contain">
      <div className="bg-[#080d19] border-2 border-amber-500/60 rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-[0_0_50px_rgba(245,158,11,0.3)] text-white overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400 flex items-center justify-center text-amber-400 shrink-0">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold truncate">
                OSE ENGINE // MATCH STAGING &amp; WAITING LIST
              </div>
              <h2 className="text-base sm:text-xl font-black italic uppercase font-mono text-white truncate">
                {gameMode.toUpperCase()} · {mapMeta.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Leave Waiting Room"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5 space-y-4 font-mono text-xs"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {connState === 'connecting' && (
            <div className="py-10 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <div className="text-sm font-bold text-white uppercase">
                Connecting to Oyeku Killzone 0 Matchmaking Room...
              </div>
              <p className="text-[11px] text-slate-400">
                Joining staging queue ({gameMode.toUpperCase()} on {mapMeta.name}).
              </p>
            </div>
          )}

          {(connState === 'unsupported' || connState === 'error') && (
            <div className="bg-amber-950/35 border border-amber-500/50 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-300">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="font-black uppercase text-sm text-white">
                    Live Match Server Not Available Here
                  </div>
                  <p className="text-xs text-amber-100/90 mt-1 leading-relaxed">
                    {errorMsg || 'Connection to the live room server dropped.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onFallbackSolo({
                      mapId,
                      gameMode,
                      roomId: requestedRoomId || `solo-${gameMode}`,
                      team: selectedTeam,
                      botCount: typeof botCount === 'number' ? botCount : Math.max(1, configuredMaxPlayers - 1),
                    })
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-black" />
                  <span>Deploy Solo Arena Instead</span>
                </button>
                <button
                  type="button"
                  onClick={() => connectToQueue(customCodeInput)}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold uppercase text-xs flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Room Connection</span>
                </button>
              </div>
            </div>
          )}

          {connState === 'waiting' && (
            <>
              {/* Waiting Countdown Card */}
              <div className="bg-slate-900/90 border border-amber-500/40 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span className="font-black uppercase text-white text-sm">
                      Waiting for Warriors ({waitingPlayers.length}/{maxPlayers})
                    </span>
                  </div>
                  <div className="px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-base tabular-nums">
                    {secondsRemaining}s
                  </div>
                </div>

                <div className="h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Share Room Code <strong className="text-white">{roomId}</strong> so friends join this exact match.
                  If no additional players join before <strong className="text-amber-300">{secondsRemaining}s</strong> expires,{' '}
                  <strong className="text-emerald-400">{emptyCrewSlots} Rival Business Crews</strong> will fill open slots and trigger the 8s start countdown!
                </p>
              </div>

              {/* Room Invite Code & Custom Switcher */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-bold">ACTIVE ROOM CODE</div>
                  <div className="text-base font-black text-sky-400 tracking-wider">{roomId || 'AUTO-MATCH'}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'COPIED' : 'COPY CODE'}</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={customCodeInput}
                      onChange={(e) => setCustomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                      placeholder="Join Room..."
                      maxLength={16}
                      className="min-h-[40px] w-28 sm:w-32 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => connectToQueue(customCodeInput)}
                      className="min-h-[40px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-black text-xs uppercase cursor-pointer"
                    >
                      JOIN
                    </button>
                  </div>
                </div>
              </div>

              {/* Waiting List Roster */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase font-bold text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    <span>MATCH WAITING LIST</span>
                  </span>
                  <span className="text-emerald-400">Anti-Hotdrop Spawn Safety Active</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {waitingPlayers.map((p, idx) => {
                    const h = HERO_DEFINITIONS[p.heroId] || HERO_DEFINITIONS.assault;
                    return (
                      <div
                        key={p.id}
                        className="bg-slate-900/90 border border-emerald-500/40 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-7 h-7 rounded flex items-center justify-center font-black text-black text-xs shrink-0"
                            style={{ backgroundColor: h.color }}
                          >
                            {h.name.charAt(0)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-white font-bold truncate">
                              {p.name} {idx === 0 ? '' : ''}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {h.name} {p.team ? `· ${p.team.toUpperCase()}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold shrink-0">
                          READY
                        </span>
                      </div>
                    );
                  })}

                  {Array.from({ length: emptyCrewSlots }).map((_, idx) => (
                    <div
                      key={`crew-slot-${idx}`}
                      className="bg-slate-950/60 border border-dashed border-slate-800 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 text-slate-500"
                    >
                      <div className="flex items-center gap-2">
                        <Store className="w-4 h-4 text-amber-500/60" />
                        <span>Open Seat · Business Crew @ 0s</span>
                      </div>
                      <span className="text-[9px] text-slate-600 uppercase">STANDBY</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pre-Match Loadout / Squad Selector */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="text-[10px] uppercase font-bold text-slate-400">
                  SELECT WARRIOR CLASS {isTeamMode ? '& SQUAD SIDE' : 'WHILE WAITING'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['sniper', 'shotgun', 'assault', 'marksman'] as HeroId[]).map((hId) => {
                    const h = HERO_DEFINITIONS[hId];
                    const active = selectedHero === hId;
                    return (
                      <button
                        key={hId}
                        type="button"
                        onClick={() => handleUpdatePrefs(hId)}
                        className={`min-h-[44px] p-2 rounded-lg border text-left cursor-pointer transition-all ${
                          active
                            ? 'bg-slate-800 border-amber-400 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <div className="font-bold text-xs truncate" style={{ color: active ? h.color : undefined }}>
                          {h.name}
                        </div>
                        <div className="text-[9px] text-slate-500 truncate">{h.weaponName}</div>
                      </button>
                    );
                  })}
                </div>

                {isTeamMode && (
                  <div className={`grid gap-2 pt-1 ${availableTeams.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
                    {availableTeams.map((tId) => {
                      const active = (selectedTeam || 'alpha') === tId;
                      return (
                        <button
                          key={tId}
                          type="button"
                          onClick={() => handleUpdatePrefs(selectedHero, tId)}
                          className={`min-h-[44px] px-3 py-2 rounded-lg border font-bold text-xs uppercase cursor-pointer ${
                            active
                              ? 'bg-sky-950 border-amber-400 text-amber-300'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          <Shield className="w-3.5 h-3.5 inline mr-1.5" />
                          {tId}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Other Active Waiting Rooms with Mode Filters */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase font-bold text-slate-400">
                  <span>ACTIVE ONLINE ROOMS</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {['all', 'ffa', 'tdm', 'tdm_warzone', 'br', 'search_and_destroy'].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setRoomFilterMode(f);
                          fetchOpenRooms(f);
                        }}
                        className={`px-2 py-0.5 rounded text-[9px] cursor-pointer ${
                          roomFilterMode === f ? 'bg-amber-500 text-black font-black' : 'bg-slate-900 text-slate-400 hover:text-white'
                        }`}
                      >
                        {f === 'tdm_warzone' ? 'WARZONE' : f === 'search_and_destroy' ? 'S&D' : f.toUpperCase()}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => fetchOpenRooms(roomFilterMode)}
                      className="text-sky-400 hover:underline cursor-pointer ml-1"
                    >
                      REFRESH
                    </button>
                  </div>
                </div>
                {activeRooms.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-2">No other public rooms active for this filter.</div>
                ) : (
                  <div className="space-y-1.5">
                    {activeRooms.slice(0, 5).map((rm) => (
                      <div
                        key={rm.id}
                        className="flex items-center justify-between gap-2 bg-slate-900/80 border border-slate-800 px-3 py-2 rounded-lg"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-white">{rm.name || rm.id}</span>
                          <span className="text-slate-400 ml-2">
                            {rm.gameMode.replace(/_/g, ' ').toUpperCase()} · {rm.playerCount}/{rm.maxPlayers}
                          </span>
                        </div>
                        {rm.id !== roomId ? (
                          <button
                            type="button"
                            onClick={() => connectToQueue(rm.id)}
                            className="px-2.5 py-1 rounded bg-sky-500 text-black font-black text-[10px] uppercase cursor-pointer"
                          >
                            JOIN
                          </button>
                        ) : (
                          <span className="text-[10px] text-emerald-400 font-bold">CURRENT</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono font-bold text-xs uppercase cursor-pointer"
          >
            Cancel
          </button>

          {connState === 'waiting' && (
            <button
              type="button"
              onClick={handleDeployNow}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-mono font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.35)]"
            >
              <Zap className="w-4 h-4 fill-black" />
              <span>Deploy Now ({emptyCrewSlots > 0 ? `Fill ${emptyCrewSlots} Crews` : 'Full Room'})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
