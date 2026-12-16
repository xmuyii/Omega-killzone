import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  PlayerState,
  GameWorldState,
  Wall,
  Bush,
  HeroId,
  KillEvent,
  GameMode,
  MapId,
  TeamId,
  WeaponId,
  EffectId,
  StreakEvent,
  LeaderboardData,
} from './types/game';
import { HERO_DEFINITIONS } from './game/constants';
import { CanvasRenderer } from './game/canvasRenderer';
import { sounds } from './game/audio';
import { SoloGameEngine, SoloMatchSummary } from './game/soloEngine';
import { TacticalHUD } from './components/TacticalHUD';
import { HeroSelectModal } from './components/HeroSelectModal';
import { JoinLobbyModal } from './components/JoinLobbyModal';
import { TouchControls } from './components/TouchControls';
import { MiniMap } from './components/MiniMap';
import { KillScreenModal } from './components/KillScreenModal';
import { KillBanner } from './components/KillBanner';
import { KillstreakAnnouncer } from './components/KillstreakAnnouncer';
import { ShopModal } from './components/ShopModal';
import { MatchEndVoteModal } from './components/MatchEndVoteModal';
import { ScoreboardModal } from './components/ScoreboardModal';
import { MilitaryMainMenu, MenuView } from './components/MilitaryMainMenu';
import { LastWeekWinnersModal } from './components/LastWeekWinnersModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { OperativeAuthModal } from './components/OperativeAuthModal';
import { OnboardingModal, ONBOARDING_STORAGE_KEY } from './components/OnboardingModal';
import { ControlCalibrationPanel } from './components/ControlCalibrationPanel';
import { MatchLobbyModal, MultiplayerMatchStartPayload } from './components/MatchLobbyModal';
import { ControlsConfig, getControlsConfig, saveControlsConfig } from './game/controlsConfig';
import { isBotPlayer } from './game/botUtils';
import { OrientationGuard } from './components/OrientationGuard';
import { LegalModal } from './components/LegalModal';
import { LegalDocTab, LEGAL_DOCUMENTS } from './config/legal';
import { requestLandscapeMode } from './utils/orientation';
import { X } from 'lucide-react';
import {
  INITIAL_LEADERBOARD_DATA,
  getLeaderboardData,
  recordPlayerMatchResult,
  saveLeaderboardData,
} from './game/leaderboardData';
import {
  addPlayerCoins,
  getPlayerCoins,
  getEquippedLoadout,
  getTurretInventory,
  setTurretInventory,
  saveEquippedLoadout,
  CUSTOM_WEAPONS,
  getProgression,
} from './game/loadoutData';
import {
  setProgressionAuthToken,
  pullProgressionFromServer,
  applySubmitResponse,
} from './utils/progressionApi';
import * as juiceAudio from './game/juiceAudio';

function sanitizeLeaderboardPayload(raw: any): LeaderboardData {
  const cleanList = (list: any) =>
    (Array.isArray(list) ? list : []).filter((e: any) => e && !isBotPlayer(e.name));
  return {
    daily: cleanList(raw?.daily || raw?.today),
    thisWeek: cleanList(raw?.thisWeek),
    lastWeek: cleanList(raw?.lastWeek),
    allTime: cleanList(raw?.allTime),
  };
}

function getLegalTabFromPath(pathname: string): LegalDocTab | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/terms' || clean === '/terms-of-service') return 'terms';
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/refunds' || clean === '/refund-policy') return 'refunds';
  return null;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const engineRef = useRef<SoloGameEngine | null>(null);

  // Session & Operative Identity
  const [hasJoined, setHasJoined] = useState<boolean>(false);
  const [playerId, setPlayerId] = useState<string>('solo-local-player');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem('be_player_name') || localStorage.getItem('be_player_name');
      if (saved) return saved;
      const generated = `Agent-${Math.floor(Math.random() * 900 + 100)}`;
      sessionStorage.setItem('be_player_name', generated);
      return generated;
    } catch {
      return `Agent-${Math.floor(Math.random() * 900 + 100)}`;
    }
  });
  const [currentHeroId, setCurrentHeroId] = useState<HeroId>(() => {
    try {
      const saved = (localStorage.getItem('be_hero_id') as HeroId) || 'assault';
      if (saved === 'bastion') return 'marksman';
      if (saved === 'mirage' || saved === 'valkyrie') return 'sniper';
      if (saved === 'titan' || saved === 'stalker') return 'assault';
      if (['sniper', 'shotgun', 'assault', 'marksman'].includes(saved)) return saved;
    } catch {}
    return 'assault';
  });

  const [roomId, setRoomId] = useState<string>('solo-arena');
  const [gameMode, setGameMode] = useState<GameMode>('ffa');
  const [mapId, setMapId] = useState<MapId>('cyber-complex');

  // Arena World State
  const [worldState, setWorldState] = useState<GameWorldState | null>(null);
  const [lastKillEvent, setLastKillEvent] = useState<KillEvent | null>(null);
  const [activeStreakEvent, setActiveStreakEvent] = useState<StreakEvent | null>(null);
  const [walls, setWalls] = useState<Wall[]>([]);
  const [bushes, setBushes] = useState<Bush[]>([]);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isHeroSelectOpen, setIsHeroSelectOpen] = useState<boolean>(false);

  // Economy, Shop & Loadout
  const [isShopOpen, setIsShopOpen] = useState<boolean>(false);
  const [playerCoins, setPlayerCoins] = useState<number>(() => getPlayerCoins());
  const [turretInventory, setTurretInventoryState] = useState<number>(() => getTurretInventory());
  const [equippedLoadout, setEquippedLoadout] = useState<{ weaponId: WeaponId; effectId: EffectId }>(() =>
    getEquippedLoadout()
  );

  // Persistent Async Leaderboard & Debrief Sync
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardData>(() => getLeaderboardData() || INITIAL_LEADERBOARD_DATA);
  const [isRefreshingLeaderboard, setIsRefreshingLeaderboard] = useState<boolean>(false);
  const [matchSummary, setMatchSummary] = useState<SoloMatchSummary | null>(null);
  const [isSyncingScore, setIsSyncingScore] = useState<boolean>(false);
  const [syncStatusText, setSyncStatusText] = useState<string>('Ready');
  const [syncedRank, setSyncedRank] = useState<number | null>(null);
  const [requiresAuthToRank, setRequiresAuthToRank] = useState<boolean>(false);

  // In-memory operative session (never persisted in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authenticatedCallsign, setAuthenticatedCallsign] = useState<string | null>(null);

  // Controls Calibration & Onboarding
  const [controlsConfig, setControlsConfig] = useState<ControlsConfig>(() => getControlsConfig());
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(ONBOARDING_STORAGE_KEY);
    } catch {
      return false;
    }
  });
  const [isCalibrationModalOpen, setIsCalibrationModalOpen] = useState<boolean>(false);
  const [menuViewRequest, setMenuViewRequest] = useState<{ view: MenuView; nonce: number } | null>(null);

  // Modals & Pause State
  const [isSatOpen, setIsSatOpen] = useState<boolean>(false);
  const [showDeployModal, setShowDeployModal] = useState<boolean>(false);
  const [onlineQueueConfig, setOnlineQueueConfig] = useState<{
    mapId: MapId;
    gameMode: GameMode;
    roomId?: string;
    team?: TeamId;
  } | null>(null);
  const [matchModeType, setMatchModeType] = useState<'solo' | 'multiplayer'>('solo');
  const [pingMs, setPingMs] = useState<number>(0);

  const [showLastWeekWinners, setShowLastWeekWinners] = useState<boolean>(() => {
    try {
      const hasCompletedOnboarding = Boolean(localStorage.getItem(ONBOARDING_STORAGE_KEY));
      return hasCompletedOnboarding && !sessionStorage.getItem('be_seen_last_week_v2');
    } catch {
      return false;
    }
  });
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isScoreboardOpen, setIsScoreboardOpen] = useState<boolean>(false);
  const [standaloneLegalTab, setStandaloneLegalTab] = useState<LegalDocTab | null>(() =>
    typeof window !== 'undefined' ? getLegalTabFromPath(window.location.pathname) : null
  );
  const [legalModalTab, setLegalModalTab] = useState<LegalDocTab | null>(null);

  // Refs for 60fps engine loop & latest auth/multiplayer state
  const playerNameRef = useRef<string>(playerName);
  const currentHeroIdRef = useRef<HeroId>(currentHeroId);
  const authTokenRef = useRef<string | null>(authToken);
  const authenticatedCallsignRef = useRef<string | null>(authenticatedCallsign);
  const pendingRunRef = useRef<{ summary: SoloMatchSummary; heroUsed: HeroId; activeRoomId: string } | null>(null);
  const playerIdRef = useRef<string>('solo-local-player');
  const worldStateRef = useRef<GameWorldState | null>(null);
  const remoteWorldRef = useRef<GameWorldState | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const matchModeTypeRef = useRef<'solo' | 'multiplayer'>('solo');
  const isPausedRef = useRef<boolean>(false);
  const wallsRef = useRef<Wall[]>([]);
  const bushesRef = useRef<Bush[]>([]);
  const keysPressed = useRef<Record<string, boolean>>({});
  const mousePos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchMove = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchAimAngle = useRef<number | null>(null);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    currentHeroIdRef.current = currentHeroId;
  }, [currentHeroId]);

  useEffect(() => {
    authTokenRef.current = authToken;
    authenticatedCallsignRef.current = authenticatedCallsign;
  }, [authToken, authenticatedCallsign]);

  const fetchLeaderboard = useCallback(async () => {
    setIsRefreshingLeaderboard(true);
    try {
      const res = await fetch('/api/leaderboard');
      if (res.ok) {
        const data = await res.json();
        if (data?.leaderboard) {
          const clean = sanitizeLeaderboardPayload(data.leaderboard);
          setLeaderboardData(clean);
          saveLeaderboardData(clean);
        }
      }
    } catch {
      // Keep local fallback leaderboard if offline
    } finally {
      setIsRefreshingLeaderboard(false);
    }
  }, []);

  // Load leaderboard & persistent operative profile on startup
  useEffect(() => {
    fetchLeaderboard();
    if (playerName) {
      fetch(`/api/player/${encodeURIComponent(playerName)}`)
        .then((r) => r.json())
        .then((data) => {
          if (data?.profile?.tokens !== undefined) {
            setPlayerCoins(data.profile.tokens);
          }
        })
        .catch(() => {});
    }
  }, [fetchLeaderboard, playerName]);

  useEffect(() => {
    const onPopState = () => {
      const tabFromUrl = getLegalTabFromPath(window.location.pathname);
      setStandaloneLegalTab(tabFromUrl);
      if (!tabFromUrl) {
        setLegalModalTab(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openLegalPage = useCallback((tab: LegalDocTab) => {
    setLegalModalTab(tab);
    try {
      window.history.pushState({}, '', LEGAL_DOCUMENTS[tab].path);
    } catch {}
  }, []);

  const closeLegalPage = useCallback(() => {
    setLegalModalTab(null);
    setStandaloneLegalTab(null);
    try {
      if (getLegalTabFromPath(window.location.pathname)) {
        window.history.pushState({}, '', '/');
      }
    } catch {}
  }, []);

  const isAnyOverlayOpen =
    isSatOpen ||
    isCalibrationModalOpen ||
    isShopOpen ||
    isLeaderboardOpen ||
    isAuthModalOpen ||
    isHeroSelectOpen ||
    isScoreboardOpen ||
    isOnboardingOpen ||
    showLastWeekWinners ||
    Boolean(legalModalTab) ||
    Boolean(matchSummary);

  useEffect(() => {
    isPausedRef.current = isAnyOverlayOpen;
    matchModeTypeRef.current = matchModeType;
  }, [isAnyOverlayOpen, matchModeType]);

  // Lock document scrolling ONLY during active unpaused arena combat so pause menus & modals scroll cleanly on mobile
  useEffect(() => {
    const activeArena = hasJoined && !isAnyOverlayOpen;
    document.body.classList.toggle('in-arena', activeArena);
    return () => {
      document.body.classList.remove('in-arena');
    };
  }, [hasJoined, isAnyOverlayOpen]);

  const handleUpdateControlsConfig = useCallback((next: ControlsConfig) => {
    const saved = saveControlsConfig(next);
    setControlsConfig(saved);
  }, []);

  // Initialize Canvas Renderer
  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new CanvasRenderer(canvasRef.current);
    rendererRef.current = renderer;

    const handleResize = () => {
      if (canvasRef.current && rendererRef.current) {
        rendererRef.current.resize(window.innerWidth, window.innerHeight);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const syncMatchScoreToLeaderboard = useCallback(
    async (
      summary: SoloMatchSummary,
      activeCallsign: string,
      heroUsed: HeroId,
      activeRoomId: string,
      options?: { tokenOverride?: string; callsignOverride?: string; skipLocalCoins?: boolean }
    ) => {
      const token = options?.tokenOverride ?? authTokenRef.current;
      const verifiedCallsign = options?.callsignOverride ?? authenticatedCallsignRef.current;

      // Update local coin economy once per completed run
      if (!options?.skipLocalCoins && summary.coinsAwarded > 0) {
        const updatedCoins = addPlayerCoins(summary.coinsAwarded);
        setPlayerCoins(updatedCoins);
      }

      // Enforce PIN-verified operative callsign before submitting to Leaderboard
      if (!token || !verifiedCallsign) {
        pendingRunRef.current = { summary, heroUsed, activeRoomId };
        setRequiresAuthToRank(true);
        setSyncedRank(null);
        setIsSyncingScore(false);
        setSyncStatusText('Set a Callsign + PIN to post to Leaderboard');
        return;
      }

      pendingRunRef.current = null;
      setRequiresAuthToRank(false);
      setIsSyncingScore(true);
      setSyncStatusText('Submitting run to global leaderboard...');
      setSyncedRank(null);

      try {
        const isSector8 = activeRoomId.toLowerCase().includes('sector-8');
        const res = await fetch('/api/leaderboard/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: verifiedCallsign,
            score: summary.score,
            kills: summary.kills,
            deaths: summary.deaths,
            assists: summary.assists,
            wins: summary.isVictory ? 1 : 0,
            gameMode: summary.gameMode,
            heroId: heroUsed,
            coinsAwarded: summary.coinsAwarded,
            roomId: activeRoomId,
            sectorNumber: isSector8 ? 8 : undefined,
            isBot: false,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          applySubmitResponse(data);
          if (data?.leaderboard) {
            const clean = sanitizeLeaderboardPayload(data.leaderboard);
            setLeaderboardData(clean);
            saveLeaderboardData(clean);
            const found = clean.thisWeek.find(
              (entry) => entry.name.toUpperCase() === verifiedCallsign.trim().toUpperCase()
            );
            setSyncedRank(found ? found.rank : null);
          } else {
            const localUpdated = recordPlayerMatchResult({
              playerName: verifiedCallsign,
              heroId: heroUsed,
              kills: summary.kills,
              deaths: summary.deaths,
              score: summary.score,
              isWin: summary.isVictory,
            });
            setLeaderboardData(localUpdated);
          }
          if (data?.profile?.tokens !== undefined) {
            setPlayerCoins(data.profile.tokens);
          }
          setSyncStatusText('Persisted to Global Standings');
        } else if (res.status === 401 || res.status === 403) {
          pendingRunRef.current = { summary, heroUsed, activeRoomId };
          setRequiresAuthToRank(true);
          setSyncStatusText('Session expired — Sign in with PIN to rank');
        } else {
          setSyncStatusText('Leaderboard sync failed — try again');
        }
      } catch {
        setSyncStatusText('Network error syncing score');
      } finally {
        setIsSyncingScore(false);
      }
    },
    []
  );

  // Start / Restart a Solo Match
  const startSoloMatch = useCallback(
    (config: {
      mapId: MapId;
      gameMode: GameMode;
      roomId?: string;
      team?: TeamId;
      heroId?: HeroId;
      playerNameOverride?: string;
    }) => {
      requestLandscapeMode().catch(() => {});

      const activeName = (config.playerNameOverride || playerNameRef.current || 'Agent').trim().slice(0, 16);
      const activeHero = config.heroId || currentHeroIdRef.current || 'assault';
      const activeRoom = config.roomId || `solo-${config.gameMode}`;
      const loadout = getEquippedLoadout();
      const turretStock = getTurretInventory();
      const equippedCosmetics = getProgression().equipped;

      setPlayerName(activeName);
      setCurrentHeroId(activeHero);
      setGameMode(config.gameMode);
      setMapId(config.mapId);
      setRoomId(activeRoom);
      setMatchSummary(null);
      setLastKillEvent(null);
      setActiveStreakEvent(null);
      setSyncedRank(null);
      setIsScoreboardOpen(false);
      setShowDeployModal(false);

      const engine = new SoloGameEngine(
        {
          playerName: activeName,
          heroId: activeHero,
          gameMode: config.gameMode,
          mapId: config.mapId,
          team: config.team,
          weaponId: loadout.weaponId,
          effectId: loadout.effectId,
          turretCount: turretStock,
          skinId: equippedCosmetics.skinId,
          trailId: equippedCosmetics.trailId,
          roomId: activeRoom,
        },
        {
          onKill: (kill) => {
            setLastKillEvent(kill);
            if (kill.killerId === 'solo-local-player') {
              sounds.playKill();
              const target = engineRef.current?.players[kill.victimId];
              if (target && rendererRef.current) {
                const vHero = HERO_DEFINITIONS[kill.victimHero] || HERO_DEFINITIONS.assault;
                rendererRef.current.addJuicyKillSplatter(target.x, target.y, vHero.color, true);
              }
            }
          },
          onStreak: (streak) => {
            setActiveStreakEvent(streak);
          },
          onShot: (heroId, isLocal, x, y, angle, color, shooterId) => {
            const localP = worldStateRef.current?.players?.[playerIdRef.current];
            const dist = !isLocal && localP ? Math.hypot(x - localP.x, y - localP.y) : 0;
            const pan = !isLocal && localP ? Math.max(-0.9, Math.min(0.9, (x - localP.x) / 600)) : 0;
            if (isLocal || (dist < 1100 && Math.random() < 0.6)) {
              sounds.playGunshot(heroId, isLocal, { distance: dist, pan });
            }
            rendererRef.current?.addMuzzleFlash(
              x,
              y,
              angle,
              color,
              heroId,
              shooterId || (isLocal ? playerIdRef.current : 'bot'),
              isLocal
            );
          },
          onHit: (e) => {
            if (rendererRef.current) {
              rendererRef.current.hitFeedback(e);
            } else {
              sounds.playHit(e.isArmor);
            }
          },
          onShieldBlock: () => {
            sounds.playShieldHit();
          },
          onExplosion: (x, y) => {
            rendererRef.current?.addExplosion(x, y, 150);
          },
          onMatchEnd: (summary) => {
            setMatchSummary(summary);
            syncMatchScoreToLeaderboard(summary, activeName, currentHeroIdRef.current, activeRoom);
          },
        }
      );

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      remoteWorldRef.current = null;
      setMatchModeType('solo');
      matchModeTypeRef.current = 'solo';
      setOnlineQueueConfig(null);
      setIsSatOpen(false);
      setPingMs(0);

      engineRef.current = engine;
      playerIdRef.current = engine.localPlayerId;
      wallsRef.current = engine.walls;
      bushesRef.current = engine.bushes;
      const initialWorld = engine.getWorldState();
      worldStateRef.current = initialWorld;

      setPlayerId(engine.localPlayerId);
      setWalls(engine.walls);
      setBushes(engine.bushes);
      setWorldState(initialWorld);
      setHasJoined(true);
    },
    [syncMatchScoreToLeaderboard]
  );

  // Enter Live Shared WebSocket Arena from MatchLobbyModal
  const handleStartOnlineMatch = useCallback(
    (payload: MultiplayerMatchStartPayload) => {
      requestLandscapeMode().catch(() => {});

      engineRef.current = null;
      if (wsRef.current && wsRef.current !== payload.ws) {
        try {
          wsRef.current.close();
        } catch {}
      }

      wsRef.current = payload.ws;
      remoteWorldRef.current = payload.world;
      worldStateRef.current = payload.world;
      playerIdRef.current = payload.playerId;
      wallsRef.current = payload.walls;
      bushesRef.current = payload.bushes;
      matchModeTypeRef.current = 'multiplayer';

      const activeName = (playerNameRef.current || 'OPERATIVE').trim().slice(0, 16);
      const activeRoom = payload.roomId;

      setMatchModeType('multiplayer');
      setOnlineQueueConfig(null);
      setIsSatOpen(false);
      setPlayerId(payload.playerId);
      setRoomId(payload.roomId);
      setMapId(payload.mapId);
      setGameMode(payload.gameMode);
      setWalls(payload.walls);
      setBushes(payload.bushes);
      setWorldState(payload.world);
      setMatchSummary(null);
      setLastKillEvent(null);
      setActiveStreakEvent(null);
      setSyncedRank(null);
      setIsScoreboardOpen(false);
      setHasJoined(true);

      const ws = payload.ws;
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'world_update' && msg.world) {
            remoteWorldRef.current = msg.world;
            worldStateRef.current = msg.world;
          } else if (msg.type === 'kill' && msg.kill) {
            const kill: KillEvent = msg.kill;
            setLastKillEvent(kill);
            if (kill.killerId === playerIdRef.current) {
              sounds.playKill();
              const target = remoteWorldRef.current?.players?.[kill.victimId];
              if (target && rendererRef.current) {
                const vHero = HERO_DEFINITIONS[kill.victimHero] || HERO_DEFINITIONS.assault;
                rendererRef.current.addJuicyKillSplatter(target.x, target.y, vHero.color, true);
              }
            }
          } else if (msg.type === 'streak' && msg.streak) {
            setActiveStreakEvent(msg.streak);
          } else if (msg.type === 'shot_fx') {
            const shooterId = msg.shooterId || msg.playerId || 'remote';
            const isLocal = shooterId === playerIdRef.current;
            const localP = remoteWorldRef.current?.players?.[playerIdRef.current];
            const dist = !isLocal && localP ? Math.hypot(msg.x - localP.x, msg.y - localP.y) : 0;
            const pan = !isLocal && localP ? Math.max(-0.9, Math.min(0.9, (msg.x - localP.x) / 600)) : 0;
            if (isLocal || (dist < 1100 && Math.random() < 0.6)) {
              sounds.playGunshot(msg.heroId || 'assault', isLocal, { distance: dist, pan });
            }
            rendererRef.current?.addMuzzleFlash(
              msg.x,
              msg.y,
              msg.angle,
              msg.color,
              msg.heroId || 'assault',
              shooterId,
              isLocal
            );
          } else if (msg.type === 'shield_fx') {
            sounds.playShieldHit();
          } else if (msg.type === 'damage_fx') {
            const isIncoming = msg.victimId === playerIdRef.current;
            const dealerId = msg.attackerId || msg.shooterId;
            const isLocalDealer = !dealerId || dealerId === playerIdRef.current;
            if (rendererRef.current && (isIncoming || isLocalDealer)) {
              const wJuice =
                msg.weaponId && CUSTOM_WEAPONS[msg.weaponId as WeaponId]
                  ? CUSTOM_WEAPONS[msg.weaponId as WeaponId].juice
                  : undefined;
              rendererRef.current.hitFeedback({
                x: msg.x,
                y: msg.y,
                damage: Math.round(msg.damage || 1),
                crit: Boolean(msg.isCrit || msg.isHeadshot),
                isArmor: Boolean(msg.isArmor),
                isKill: Boolean(msg.isKill),
                killStreak: typeof msg.killStreak === 'number' ? msg.killStreak : undefined,
                weaponId: msg.weaponId as WeaponId | undefined,
                juice: wJuice,
                incoming: isIncoming,
              });
            } else {
              sounds.playHit(Boolean(msg.isArmor));
              rendererRef.current?.addImpactSparks(msg.x, msg.y, '#ef4444');
            }
          } else if (msg.type === 'explosion_fx') {
            rendererRef.current?.addExplosion(msg.x, msg.y, 150);
          } else if (msg.type === 'pong' && typeof msg.clientTime === 'number') {
            setPingMs(Math.max(1, Math.round(Date.now() - msg.clientTime)));
          } else if (msg.type === 'match_ended' && msg.summary) {
            setMatchSummary(msg.summary);
            syncMatchScoreToLeaderboard(msg.summary, activeName, currentHeroIdRef.current, activeRoom);
          }
        } catch {
          // ignore malformed packets
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
      };
    },
    [syncMatchScoreToLeaderboard]
  );

  const handleFinishAndSync = useCallback(() => {
    engineRef.current?.finishAndSyncEarly();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    remoteWorldRef.current = null;
    engineRef.current = null;
    worldStateRef.current = null;
    setMatchModeType('solo');
    matchModeTypeRef.current = 'solo';
    setOnlineQueueConfig(null);
    setIsSatOpen(false);
    setHasJoined(false);
    setWorldState(null);
    setMatchSummary(null);
    setLastKillEvent(null);
    setActiveStreakEvent(null);
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  const handleSelectHero = useCallback((heroId: HeroId) => {
    setCurrentHeroId(heroId);
    try {
      localStorage.setItem('be_hero_id', heroId);
    } catch {}
    engineRef.current?.selectHero(heroId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'select_hero', heroId }));
    }
  }, []);

  const handleUseAbility = useCallback(() => {
    if (matchModeTypeRef.current === 'multiplayer') {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'use_ability' }));
        sounds.playAbility();
      }
      return;
    }
    if (!engineRef.current) return;
    engineRef.current.useAbility();
    sounds.playAbility();
  }, []);

  const handleReload = useCallback(() => {
    if (matchModeTypeRef.current === 'multiplayer') {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'reload' }));
        sounds.playReload(currentHeroIdRef.current);
      }
      return;
    }
    if (!engineRef.current) return;
    engineRef.current.reload();
    sounds.playReload(currentHeroIdRef.current);
  }, []);

  const handleDeployTurret = useCallback(() => {
    if (turretInventory <= 0) return;
    if (matchModeTypeRef.current === 'multiplayer') {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'place_turret' }));
        const nextCount = Math.max(0, turretInventory - 1);
        setTurretInventory(nextCount);
        setTurretInventoryState(nextCount);
        sounds.playAbility();
      }
      return;
    }
    if (!engineRef.current) return;
    if (engineRef.current.deployTurret()) {
      const nextCount = Math.max(0, turretInventory - 1);
      setTurretInventory(nextCount);
      setTurretInventoryState(nextCount);
      sounds.playAbility();
    }
  }, [turretInventory]);

  const handleThrowGrenade = useCallback(() => {
    if (matchModeTypeRef.current === 'multiplayer') {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'throw_grenade' }));
        sounds.playAbility();
      }
      return;
    }
    if (!engineRef.current) return;
    if (engineRef.current.throwGrenade()) {
      sounds.playAbility();
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const muted = sounds.toggleMute();
    juiceAudio.setMuted(muted);
    setIsMuted(muted);
  }, []);

  const handleEquipChange = (weaponId: WeaponId, effectId: EffectId) => {
    setEquippedLoadout({ weaponId, effectId });
    saveEquippedLoadout(weaponId, effectId);
    engineRef.current?.equipLoadout(weaponId, effectId);
  };

  const handleTurretBuy = (newCount: number) => {
    setTurretInventoryState(newCount);
    setPlayerCoins(getPlayerCoins());
    engineRef.current?.setTurrets(newCount);
  };

  // Keyboard & Mouse Listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        setIsScoreboardOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        setIsScoreboardOpen(false);
        setIsHeroSelectOpen(false);
        setIsShopOpen(false);
        return;
      }

      keysPressed.current[e.key.toLowerCase()] = true;

      if (e.code === 'Space') {
        e.preventDefault();
        handleUseAbility();
      } else if (e.key.toLowerCase() === 'r') {
        handleReload();
      } else if (e.key.toLowerCase() === 't') {
        handleDeployTurret();
      } else if (e.key.toLowerCase() === 'g') {
        handleThrowGrenade();
      } else if (e.key.toLowerCase() === 'h') {
        setIsHeroSelectOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute();
      } else if (e.key === '1') {
        handleSelectHero('sniper');
      } else if (e.key === '2') {
        handleSelectHero('shotgun');
      } else if (e.key === '3') {
        handleSelectHero('assault');
      } else if (e.key === '4') {
        handleSelectHero('marksman');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressed.current[e.key.toLowerCase()] = false;
    };

    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current = { x: e.clientX, y: e.clientY };
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [handleDeployTurret, handleReload, handleSelectHero, handleThrowGrenade, handleToggleMute, handleUseAbility]);

  // 60fps Combat Simulation (Solo & Live Multiplayer) & Canvas Render Loop
  useEffect(() => {
    if (!hasJoined) return;
    let animId: number;
    let lastFrameTime = performance.now();
    let lastHudSync = 0;
    let lastWsInputSend = 0;
    let lastPingSend = 0;

    const loop = (now: number) => {
      animId = requestAnimationFrame(loop);

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const myId = playerIdRef.current;
      const isPaused = isPausedRef.current;

      if (matchModeTypeRef.current === 'multiplayer') {
        const latestWorld = remoteWorldRef.current;
        if (!latestWorld) return;
        const localPlayer = latestWorld.players[myId];

        let moveX = 0;
        let moveY = 0;
        if (!isPaused) {
          if (keysPressed.current['w'] || keysPressed.current['arrowup']) moveY -= 1;
          if (keysPressed.current['s'] || keysPressed.current['arrowdown']) moveY += 1;
          if (keysPressed.current['a'] || keysPressed.current['arrowleft']) moveX -= 1;
          if (keysPressed.current['d'] || keysPressed.current['arrowright']) moveX += 1;

          if (touchMove.current.x !== 0 || touchMove.current.y !== 0) {
            moveX = touchMove.current.x;
            moveY = touchMove.current.y;
          }
        }

        let aimAngle = localPlayer?.angle || 0;
        if (touchAimAngle.current !== null) {
          aimAngle = touchAimAngle.current;
        } else if (mousePos.current.x !== 0 || mousePos.current.y !== 0) {
          aimAngle = Math.atan2(mousePos.current.y - window.innerHeight / 2, mousePos.current.x - window.innerWidth / 2);
        } else if (moveX !== 0 || moveY !== 0) {
          aimAngle = Math.atan2(moveY, moveX);
        }

        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          if (now - lastWsInputSend >= 40) {
            lastWsInputSend = now;
            ws.send(
              JSON.stringify({
                type: 'input',
                moveX,
                moveY,
                angle: aimAngle,
                isSprint: !isPaused && Boolean(keysPressed.current['shift']),
              })
            );
          }
          if (now - lastPingSend >= 3000) {
            lastPingSend = now;
            ws.send(JSON.stringify({ type: 'ping', clientTime: Date.now() }));
          }
        }

        if (now - lastHudSync >= 60) {
          lastHudSync = now;
          setWorldState(latestWorld);
        }

        if (rendererRef.current) {
          const updatedLocal = latestWorld.players[myId];
          const isRadarActive = updatedLocal?.abilityActive?.type === 'scan';
          rendererRef.current.render(
            myId,
            latestWorld.players,
            latestWorld.bullets,
            latestWorld.pickups,
            wallsRef.current,
            bushesRef.current,
            latestWorld.soundEchoes,
            isRadarActive,
            latestWorld.turrets,
            latestWorld.safeZone,
            undefined,
            latestWorld.grenades
          );
        }
        return;
      }

      // Solo Arena Engine Path
      const engine = engineRef.current;
      if (!engine) return;
      const localPlayer = engine.players[myId];

      let moveX = 0;
      let moveY = 0;
      if (!isPaused) {
        if (keysPressed.current['w'] || keysPressed.current['arrowup']) moveY -= 1;
        if (keysPressed.current['s'] || keysPressed.current['arrowdown']) moveY += 1;
        if (keysPressed.current['a'] || keysPressed.current['arrowleft']) moveX -= 1;
        if (keysPressed.current['d'] || keysPressed.current['arrowright']) moveX += 1;

        if (touchMove.current.x !== 0 || touchMove.current.y !== 0) {
          moveX = touchMove.current.x;
          moveY = touchMove.current.y;
        }
      }

      let aimAngle = localPlayer?.angle || 0;
      if (touchAimAngle.current !== null) {
        aimAngle = touchAimAngle.current;
      } else if (mousePos.current.x !== 0 || mousePos.current.y !== 0) {
        const screenCenterX = window.innerWidth / 2;
        const screenCenterY = window.innerHeight / 2;
        aimAngle = Math.atan2(mousePos.current.y - screenCenterY, mousePos.current.x - screenCenterX);
      } else if (moveX !== 0 || moveY !== 0) {
        aimAngle = Math.atan2(moveY, moveX);
      }

      if (!isPaused) {
        const isSprint = Boolean(keysPressed.current['shift']);
        engine.setLocalInput(moveX, moveY, aimAngle, isSprint);
        engine.tick(dt);
      }

      const latestWorld = engine.getWorldState();
      worldStateRef.current = latestWorld;

      if (now - lastHudSync >= 60) {
        lastHudSync = now;
        setWorldState(latestWorld);
      }

      if (rendererRef.current) {
        const updatedLocal = latestWorld.players[myId];
        const isRadarActive = updatedLocal?.abilityActive?.type === 'scan';
        rendererRef.current.render(
          myId,
          latestWorld.players,
          latestWorld.bullets,
          latestWorld.pickups,
          wallsRef.current,
          bushesRef.current,
          latestWorld.soundEchoes,
          isRadarActive,
          latestWorld.turrets,
          latestWorld.safeZone,
          undefined,
          latestWorld.grenades
        );
      }
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [hasJoined]);

  const activeHero = HERO_DEFINITIONS[currentHeroId] || HERO_DEFINITIONS.assault;
  const localPlayerState = worldState?.players[playerId];

  if (standaloneLegalTab && !hasJoined) {
    return (
      <LegalModal
        standalone
        activeTab={standaloneLegalTab}
        onChangeTab={(nextTab) => {
          setStandaloneLegalTab(nextTab);
          try {
            window.history.replaceState({}, '', LEGAL_DOCUMENTS[nextTab].path);
          } catch {}
        }}
        onClose={closeLegalPage}
      />
    );
  }

  return (
    <div
      id="game-app-root"
      className={
        hasJoined && !isAnyOverlayOpen
          ? 'relative w-screen h-dvh overflow-hidden bg-[#050506] text-slate-200 font-sans select-none flex flex-col'
          : hasJoined
          ? 'relative w-screen h-dvh overflow-y-auto touch-pan-y bg-[#050506] text-slate-200 font-sans flex flex-col'
          : 'relative min-h-screen w-full overflow-x-hidden bg-[#050506] text-slate-200 font-sans flex flex-col'
      }
      style={{
        backgroundImage: 'radial-gradient(#1a1a2e 1px, transparent 1px)',
        backgroundSize: '32px 32px',
      }}
    >
      {/* Immersive UI Ambient Radial Vignette */}
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          background: 'radial-gradient(circle at center, rgba(16, 24, 39, 0) 0%, rgba(5, 5, 6, 0.75) 70%)',
        }}
      />

      {/* HTML5 Game Canvas */}
      <canvas
        id="game-viewport"
        ref={canvasRef}
        className={`block w-full h-full cursor-crosshair touch-none absolute inset-0 z-0 ${
          hasJoined ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Tactical HUD */}
      {hasJoined && (
        <TacticalHUD
          player={localPlayerState}
          hero={activeHero}
          kills={worldState?.recentKills || []}
          allPlayers={worldState?.players || {}}
          ping={pingMs}
          roomId={roomId}
          isMuted={isMuted}
          gameMode={worldState?.gameMode || gameMode}
          teamScores={worldState?.teamScores}
          enableBots={true}
          turretInventory={localPlayerState?.turretInventory ?? turretInventory}
          playerCoins={playerCoins}
          coinsEarnedMatch={matchSummary?.coinsAwarded || 0}
          safeZone={worldState?.safeZone}
          matchTimeRemaining={worldState?.matchTimeRemaining}
          sectorMmoInfo={worldState?.sectorMmoInfo}
          isMultiplayer={matchModeType === 'multiplayer'}
          isSatOpen={isSatOpen}
          onSatOpenChange={setIsSatOpen}
          onFinishAndSync={matchModeType === 'solo' ? handleFinishAndSync : undefined}
          onOpenScoreboard={() => setIsScoreboardOpen(true)}
          onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onToggleMute={handleToggleMute}
          onOpenHeroSelect={() => setIsHeroSelectOpen(true)}
          onSelectHero={handleSelectHero}
          onUseAbility={handleUseAbility}
          onReload={handleReload}
          onDeployTurret={handleDeployTurret}
          onThrowGrenade={handleThrowGrenade}
          onOpenShop={() => setIsShopOpen(true)}
          onReturnToMenu={handleReturnToMenu}
          onOpenCalibration={() => setIsCalibrationModalOpen(true)}
          onOpenHowToPlay={() => setIsOnboardingOpen(true)}
        />
      )}

      {/* Tactical Mini-Map Radar */}
      {hasJoined && (
        <MiniMap
          player={localPlayerState || null}
          players={worldState?.players || {}}
          walls={walls}
          soundEchoes={worldState?.soundEchoes || []}
          gameMode={worldState?.gameMode || gameMode}
          teamScores={worldState?.teamScores}
          radarActive={localPlayerState?.abilityActive?.type === 'scan'}
          safeZone={worldState?.safeZone}
          turrets={worldState?.turrets}
        />
      )}

      {/* Kill & Killstreak Banners */}
      {hasJoined && <KillBanner lastKill={lastKillEvent} localPlayerId={playerId} />}
      {hasJoined && <KillstreakAnnouncer streak={activeStreakEvent} localPlayerId={playerId} />}

      {/* Respawn Overlay (only when run is still active) */}
      {hasJoined && !matchSummary && localPlayerState && !localPlayerState.isAlive && (
        <KillScreenModal
          player={localPlayerState}
          lastKillEvent={lastKillEvent}
          selectedHeroId={currentHeroId}
          onSelectHero={handleSelectHero}
          gameMode={worldState?.gameMode || gameMode}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {/* Solo Match Debrief & Async Leaderboard Sync Modal */}
      {hasJoined && matchSummary && (
        <MatchEndVoteModal
          localPlayer={localPlayerState || null}
          summary={matchSummary}
          isSyncingScore={isSyncingScore}
          syncStatusText={syncStatusText}
          syncedRank={syncedRank}
          requiresAuthToRank={requiresAuthToRank}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          leaderboardData={leaderboardData}
          onDeployNext={(nextMap, nextMode) =>
            startSoloMatch({
              mapId: nextMap,
              gameMode: nextMode,
              roomId: roomId.includes('sector-8') ? 'sector-8' : `solo-${nextMode}`,
            })
          }
          onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {/* Mobile Touch Controls (Hidden while paused or inside modals so scrolling is unobstructed) */}
      {hasJoined && !isAnyOverlayOpen && (
        <TouchControls
          onMove={(x, y) => {
            touchMove.current = { x, y };
          }}
          onAim={(angle) => {
            touchAimAngle.current = angle;
          }}
          onUseAbility={handleUseAbility}
          onReload={handleReload}
          onThrowGrenade={handleThrowGrenade}
          onDeployTurret={handleDeployTurret}
          grenadeCount={localPlayerState?.grenadeInventory ?? 0}
          turretCount={localPlayerState?.turretInventory ?? turretInventory}
          abilityReady={Boolean(localPlayerState && localPlayerState.abilityReadyAt <= Date.now())}
          controlsConfig={controlsConfig}
        />
      )}

      {/* Hero Selection Modal */}
      {isHeroSelectOpen && (
        <HeroSelectModal
          currentHeroId={currentHeroId}
          onSelectHero={handleSelectHero}
          onClose={() => setIsHeroSelectOpen(false)}
        />
      )}

      {/* Armory Shop */}
      {isShopOpen && (
        <ShopModal
          onClose={() => {
            setIsShopOpen(false);
            setPlayerCoins(getPlayerCoins());
            const updatedTurrets = getTurretInventory();
            setTurretInventoryState(updatedTurrets);
            engineRef.current?.setTurrets(updatedTurrets);
          }}
          onEquipChange={handleEquipChange}
          onTurretBuy={handleTurretBuy}
          onCosmeticChange={() => setPlayerCoins(getPlayerCoins())}
          onOpenLegal={openLegalPage}
        />
      )}

      {/* Arena Scoreboard Modal */}
      {hasJoined && (
        <ScoreboardModal
          isOpen={isScoreboardOpen}
          onClose={() => setIsScoreboardOpen(false)}
          players={worldState?.players || {}}
          localPlayerId={playerId}
          gameMode={worldState?.gameMode || gameMode}
          teamScores={worldState?.teamScores}
          roomId={roomId}
          maxCapacity={6}
        />
      )}

      {/* Home Screen / Command Center (Native Document Flow for Full Mobile Scrollability) */}
      {!hasJoined && !showDeployModal && (
        <div className="relative z-30 w-full">
          <MilitaryMainMenu
            playerName={playerName}
            playerCoins={playerCoins}
            selectedHeroId={currentHeroId}
            onSelectHero={(heroId) => {
              setCurrentHeroId(heroId);
              try {
                localStorage.setItem('be_hero_id', heroId);
              } catch {}
            }}
            onUpdatePlayerName={(newName) => {
              setPlayerName(newName);
              try {
                sessionStorage.setItem('be_player_name', newName);
                localStorage.setItem('be_player_name', newName);
              } catch {}
            }}
            onStartSoloMatch={(cfg) => startSoloMatch(cfg)}
            onJoinOnlineMatch={(cfg) => setOnlineQueueConfig(cfg)}
            onRefreshLeaderboard={fetchLeaderboard}
            isRefreshingLeaderboard={isRefreshingLeaderboard}
            onOpenCustomLobby={() => setShowDeployModal(true)}
            onOpenShop={() => setIsShopOpen(true)}
            onOpenLastWeekWinners={() => setShowLastWeekWinners(true)}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            isAuthenticated={Boolean(authToken && authenticatedCallsign)}
            leaderboardData={leaderboardData}
            controlsConfig={controlsConfig}
            onChangeControlsConfig={handleUpdateControlsConfig}
            onOpenOnboarding={() => setIsOnboardingOpen(true)}
            onOpenLegal={openLegalPage}
            externalViewRequest={menuViewRequest}
          />
        </div>
      )}

      {/* Custom Solo Briefing Modal */}
      {!hasJoined && showDeployModal && (
        <div className="relative z-50">
          <JoinLobbyModal
            initialName={playerName}
            initialRoomId={roomId}
            initialHeroId={currentHeroId}
            initialMapId={mapId}
            equippedWeaponId={equippedLoadout.weaponId}
            equippedEffectId={equippedLoadout.effectId}
            playerCoins={playerCoins}
            turretCount={turretInventory}
            onOpenShop={() => setIsShopOpen(true)}
            onOpenSettings={() => setShowDeployModal(false)}
            onJoin={(name, targetRoom, hero, mode, chosenMap, team) => {
              setShowDeployModal(false);
              try {
                sessionStorage.setItem('be_player_name', name);
                localStorage.setItem('be_hero_id', hero);
              } catch {}
              startSoloMatch({
                playerNameOverride: name,
                roomId: targetRoom,
                heroId: hero,
                gameMode: mode,
                mapId: chosenMap,
                team,
              });
            }}
          />
          <button
            onClick={() => setShowDeployModal(false)}
            className="fixed top-4 left-4 z-50 px-3.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-white font-mono text-xs uppercase cursor-pointer backdrop-blur-md shadow-xl"
          >
            ← BACK TO COMMAND TERMINAL
          </button>
        </div>
      )}

      {/* Last Week Winners */}
      {showLastWeekWinners && (
        <LastWeekWinnersModal
          winners={leaderboardData.lastWeek}
          onClose={() => {
            setShowLastWeekWinners(false);
            try {
              sessionStorage.setItem('be_seen_last_week_v2', 'true');
            } catch {}
          }}
        />
      )}

      {/* Human-Only Async Global Leaderboard Modal */}
      {isLeaderboardOpen && (
        <LeaderboardModal
          isOpen={isLeaderboardOpen}
          onClose={() => setIsLeaderboardOpen(false)}
          leaderboardData={leaderboardData}
          data={leaderboardData}
        />
      )}

      {/* Operative Account & Leaderboard PIN Modal */}
      <OperativeAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentCallsign={playerName}
        authenticatedCallsign={authenticatedCallsign}
        hasPendingRunToSync={Boolean(pendingRunRef.current)}
        onCallsignChange={(newName) => {
          setPlayerName(newName);
          try {
            sessionStorage.setItem('be_player_name', newName);
            localStorage.setItem('be_player_name', newName);
          } catch {}
        }}
        onLoginSuccess={(profile, token) => {
          const verified = profile.callsign.toUpperCase();
          setPlayerName(verified);
          setAuthenticatedCallsign(verified);
          authenticatedCallsignRef.current = verified;
          setProgressionAuthToken(token || null);
          if (token) {
            setAuthToken(token);
            authTokenRef.current = token;
            void pullProgressionFromServer();
          }
          try {
            sessionStorage.setItem('be_player_name', verified);
            localStorage.setItem('be_player_name', verified);
          } catch {}
          if (profile.tokens !== undefined) {
            setPlayerCoins(profile.tokens);
          }

          // If the player just finished a guest match, submit that run now under their verified account
          if (pendingRunRef.current && token) {
            const pending = pendingRunRef.current;
            syncMatchScoreToLeaderboard(pending.summary, verified, pending.heroUsed, pending.activeRoomId, {
              tokenOverride: token,
              callsignOverride: verified,
              skipLocalCoins: true,
            });
          }
        }}
        onLogout={() => {
          setProgressionAuthToken(null);
          setAuthToken(null);
          setAuthenticatedCallsign(null);
          authTokenRef.current = null;
          authenticatedCallsignRef.current = null;
          const guestName = `GUEST_${Math.floor(1000 + Math.random() * 9000)}`;
          setPlayerName(guestName);
          try {
            sessionStorage.setItem('be_player_name', guestName);
            localStorage.setItem('be_player_name', guestName);
          } catch {}
        }}
      />

      {/* First-Time & Re-openable New Player Onboarding Guide */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        controlsConfig={controlsConfig}
        onChangeControlsConfig={handleUpdateControlsConfig}
        onOpenCalibrationSettings={() => {
          if (hasJoined) {
            setIsCalibrationModalOpen(true);
          } else {
            setMenuViewRequest({ view: 'settings', nonce: Date.now() });
          }
        }}
        onStartPracticeRun={
          !hasJoined
            ? () =>
                startSoloMatch({
                  mapId: 'cyber-complex',
                  gameMode: 'training',
                  roomId: 'solo-training',
                })
            : undefined
        }
      />

      {/* Shared Multiplayer Match Lobby & 60s Waiting List */}
      <MatchLobbyModal
        isOpen={Boolean(onlineQueueConfig)}
        playerName={playerName}
        heroId={currentHeroId}
        gameMode={onlineQueueConfig?.gameMode || 'ffa'}
        mapId={onlineQueueConfig?.mapId || 'cyber-complex'}
        team={onlineQueueConfig?.team}
        requestedRoomId={onlineQueueConfig?.roomId}
        weaponId={equippedLoadout.weaponId}
        effectId={equippedLoadout.effectId}
        turretCount={turretInventory}
        onCancel={() => setOnlineQueueConfig(null)}
        onFallbackSolo={(cfg) => {
          setOnlineQueueConfig(null);
          startSoloMatch(cfg);
        }}
        onMatchStarted={handleStartOnlineMatch}
      />

      {/* In-Match Control Calibration Modal (Accessible from SAT -> Controls) */}
      {isCalibrationModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto touch-pan-y overscroll-contain">
          <div className="bg-[#080d19] border border-sky-500/50 rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
              <span className="font-mono font-black text-sm uppercase text-white">
                IN-MATCH CONTROL CALIBRATION
              </span>
              <button
                type="button"
                onClick={() => setIsCalibrationModalOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Close Calibration"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div
              className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain p-4 sm:p-5"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <ControlCalibrationPanel
                config={controlsConfig}
                onChange={handleUpdateControlsConfig}
              />
            </div>
          </div>
        </div>
      )}

      {legalModalTab && (
        <LegalModal
          activeTab={legalModalTab}
          onChangeTab={(nextTab) => {
            setLegalModalTab(nextTab);
            try {
              window.history.replaceState({}, '', LEGAL_DOCUMENTS[nextTab].path);
            } catch {}
          }}
          onClose={closeLegalPage}
        />
      )}

      {hasJoined && !matchSummary && <OrientationGuard />}
    </div>
  );
}
