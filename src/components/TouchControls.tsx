import React, { useRef, useState, useEffect } from 'react';
import { RotateCw, Zap, Bomb, Shield, Move, Crosshair } from 'lucide-react';
import { ControlsConfig, getControlsConfig } from '../game/controlsConfig';

interface TouchControlsProps {
  onMove: (x: number, y: number) => void;
  onAim: (angle: number) => void;
  onUseAbility: () => void;
  onReload: () => void;
  onThrowGrenade?: () => void;
  onDeployTurret?: () => void;
  grenadeCount?: number;
  turretCount?: number;
  abilityReady?: boolean;
  controlsConfig?: ControlsConfig;
}

interface StickState {
  active: boolean;
  pointerId: number | null;
  dx: number;
  dy: number;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  onMove,
  onAim,
  onUseAbility,
  onReload,
  onThrowGrenade,
  onDeployTurret,
  grenadeCount = 0,
  turretCount = 0,
  abilityReady = true,
  controlsConfig: externalConfig,
}) => {
  const [hasTouchCapable, setHasTouchCapable] = useState(false);
  const [config, setConfig] = useState<ControlsConfig>(() => externalConfig || getControlsConfig());

  const movePadRef = useRef<HTMLDivElement>(null);
  const aimPadRef = useRef<HTMLDivElement>(null);
  const lastAimAngleRef = useRef<number | null>(null);

  const [moveStick, setMoveStick] = useState<StickState>({
    active: false,
    pointerId: null,
    dx: 0,
    dy: 0,
  });

  const [aimStick, setAimStick] = useState<StickState>({
    active: false,
    pointerId: null,
    dx: 0,
    dy: 0,
  });

  useEffect(() => {
    if (externalConfig) setConfig(externalConfig);
  }, [externalConfig]);

  useEffect(() => {
    const checkTouch = () => {
      const touchCapable =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 768;
      setHasTouchCapable(touchCapable);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);

    const onCfgUpdate = (e: Event) => {
      const custom = e as CustomEvent<ControlsConfig>;
      if (custom.detail) setConfig(custom.detail);
      else setConfig(getControlsConfig());
    };
    window.addEventListener('be_controls_config_updated', onCfgUpdate);

    return () => {
      window.removeEventListener('resize', checkTouch);
      window.removeEventListener('be_controls_config_updated', onCfgUpdate);
    };
  }, []);

  const shouldRender =
    config.touchMode === 'always' ||
    (config.touchMode === 'auto' && hasTouchCapable);

  if (!shouldRender) return null;

  const stickDiameter =
    config.stickScale === 'compact' ? 104 : config.stickScale === 'large' ? 140 : 120;
  const knobSize =
    config.stickScale === 'compact' ? 42 : config.stickScale === 'large' ? 54 : 48;
  const maxRadius = stickDiameter / 2 - knobSize / 2 + 4;

  const btnSizeClass =
    config.buttonScale === 'compact'
      ? 'w-11 h-11 text-[10px]'
      : config.buttonScale === 'large'
      ? 'w-14 h-14 text-xs'
      : 'w-12 h-12 text-[11px]';

  const updateMoveFromPointer = (clientX: number, clientY: number, pointerId: number) => {
    const rect = movePadRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(rawDy, rawDx);

    const dx = Math.cos(angle) * clamped;
    const dy = Math.sin(angle) * clamped;
    setMoveStick({ active: true, pointerId, dx, dy });

    const normMag = maxRadius > 0 ? clamped / maxRadius : 0;
    if (normMag < config.moveDeadzone) {
      onMove(0, 0);
    } else {
      const rescaled = (normMag - config.moveDeadzone) / (1 - config.moveDeadzone);
      onMove(Math.cos(angle) * rescaled, Math.sin(angle) * rescaled);
    }
  };

  const updateAimFromPointer = (clientX: number, clientY: number, pointerId: number) => {
    const rect = aimPadRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(dist, maxRadius);
    const targetAngle = Math.atan2(rawDy, rawDx);

    const dx = Math.cos(targetAngle) * clamped;
    const dy = Math.sin(targetAngle) * clamped;
    setAimStick({ active: true, pointerId, dx, dy });

    if (dist / Math.max(1, maxRadius) >= 0.14) {
      if (lastAimAngleRef.current === null) {
        lastAimAngleRef.current = targetAngle;
      } else {
        let diff = targetAngle - lastAimAngleRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const factor = Math.min(1, 0.45 * config.aimSensitivity);
        lastAimAngleRef.current = lastAimAngleRef.current + diff * factor;
      }
      onAim(lastAimAngleRef.current);
    }
  };

  const renderMoveStick = () => (
    <div className="flex flex-col items-center gap-1 pointer-events-auto">
      <div
        ref={movePadRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateMoveFromPointer(e.clientX, e.clientY, e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!moveStick.active || moveStick.pointerId !== e.pointerId) return;
          e.preventDefault();
          updateMoveFromPointer(e.clientX, e.clientY, e.pointerId);
        }}
        onPointerUp={(e) => {
          if (moveStick.pointerId !== e.pointerId) return;
          setMoveStick({ active: false, pointerId: null, dx: 0, dy: 0 });
          onMove(0, 0);
        }}
        onPointerCancel={(e) => {
          if (moveStick.pointerId !== e.pointerId) return;
          setMoveStick({ active: false, pointerId: null, dx: 0, dy: 0 });
          onMove(0, 0);
        }}
        style={{
          width: stickDiameter,
          height: stickDiameter,
          opacity: config.joystickOpacity,
        }}
        className={`relative rounded-full border-2 flex items-center justify-center backdrop-blur-sm touch-none select-none transition-colors ${
          moveStick.active
            ? 'bg-sky-950/60 border-sky-400 shadow-[0_0_25px_rgba(56,189,248,0.35)]'
            : 'bg-slate-950/65 border-slate-500/70 shadow-lg'
        }`}
      >
        {/* Deadzone boundary indicator */}
        <div
          className="rounded-full border border-dashed border-sky-400/35 pointer-events-none absolute"
          style={{
            width: `${Math.max(20, config.moveDeadzone * 100)}%`,
            height: `${Math.max(20, config.moveDeadzone * 100)}%`,
          }}
        />

        {/* Directional Arrows */}
        {config.showDirectionGuides && (
          <>
            <span className="absolute top-1.5 text-[10px] font-bold text-slate-300/80 pointer-events-none">▲</span>
            <span className="absolute bottom-1.5 text-[10px] font-bold text-slate-300/80 pointer-events-none">▼</span>
            <span className="absolute left-2 text-[10px] font-bold text-slate-300/80 pointer-events-none">◄</span>
            <span className="absolute right-2 text-[10px] font-bold text-slate-300/80 pointer-events-none">►</span>
          </>
        )}

        {/* Resting / Active Thumb Knob */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(${moveStick.dx}px, ${moveStick.dy}px)`,
          }}
          className={`rounded-full border-2 flex items-center justify-center pointer-events-none shadow-lg transition-colors ${
            moveStick.active
              ? 'bg-sky-400 border-white text-black'
              : 'bg-slate-800/95 border-sky-400/80 text-sky-300'
          }`}
        >
          <Move className="w-4 h-4" />
        </div>
      </div>
      <span className="text-[10px] font-mono font-bold tracking-wider text-sky-300/90 bg-slate-950/75 px-2 py-0.5 rounded">
        MOVE
      </span>
    </div>
  );

  const renderAimStick = () => (
    <div className="flex flex-col items-center gap-1 pointer-events-auto">
      <div
        ref={aimPadRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateAimFromPointer(e.clientX, e.clientY, e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!aimStick.active || aimStick.pointerId !== e.pointerId) return;
          e.preventDefault();
          updateAimFromPointer(e.clientX, e.clientY, e.pointerId);
        }}
        onPointerUp={(e) => {
          if (aimStick.pointerId !== e.pointerId) return;
          setAimStick({ active: false, pointerId: null, dx: 0, dy: 0 });
          lastAimAngleRef.current = null;
        }}
        onPointerCancel={(e) => {
          if (aimStick.pointerId !== e.pointerId) return;
          setAimStick({ active: false, pointerId: null, dx: 0, dy: 0 });
          lastAimAngleRef.current = null;
        }}
        style={{
          width: stickDiameter,
          height: stickDiameter,
          opacity: config.joystickOpacity,
        }}
        className={`relative rounded-full border-2 flex items-center justify-center backdrop-blur-sm touch-none select-none transition-colors ${
          aimStick.active
            ? 'bg-amber-950/60 border-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.35)]'
            : 'bg-slate-950/65 border-slate-500/70 shadow-lg'
        }`}
      >
        {config.showDirectionGuides && (
          <>
            <div className="absolute inset-x-3 h-[1px] bg-amber-400/20 pointer-events-none" />
            <div className="absolute inset-y-3 w-[1px] bg-amber-400/20 pointer-events-none" />
          </>
        )}

        {/* Resting / Active Aim Knob */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(${aimStick.dx}px, ${aimStick.dy}px)`,
          }}
          className={`rounded-full border-2 flex items-center justify-center pointer-events-none shadow-lg transition-colors ${
            aimStick.active
              ? 'bg-amber-400 border-white text-black'
              : 'bg-slate-800/95 border-amber-400/80 text-amber-300'
          }`}
        >
          <Crosshair className="w-4 h-4" />
        </div>
      </div>
      <span className="text-[10px] font-mono font-bold tracking-wider text-amber-300/90 bg-slate-950/75 px-2 py-0.5 rounded">
        AIM &amp; FIRE
      </span>
    </div>
  );

  return (
    <div
      className="fixed inset-x-0 bottom-0 pointer-events-none z-30 flex items-end justify-between px-3 sm:px-6"
      style={{
        paddingBottom: `${Math.max(10, config.verticalOffset)}px`,
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
      }}
    >
      {/* Left Stick (Move by default, Aim if swapped) */}
      {config.swapSticks ? renderAimStick() : renderMoveStick()}

      {/* Center-Bottom Compact Tactical Action Cluster */}
      <div
        className="pointer-events-auto grid grid-cols-2 gap-2 mb-3"
        style={{ opacity: Math.min(1, config.joystickOpacity + 0.1) }}
      >
        <button
          type="button"
          onClick={onReload}
          aria-label="Reload Weapon"
          className={`${btnSizeClass} rounded-full bg-slate-900/90 hover:bg-slate-800 border-2 border-slate-500 flex flex-col items-center justify-center text-slate-100 active:scale-95 shadow-lg cursor-pointer`}
        >
          <RotateCw className="w-4 h-4 text-amber-400" />
          <span className="text-[8px] font-mono font-bold leading-none mt-0.5">RLD</span>
        </button>

        <button
          type="button"
          onClick={onUseAbility}
          aria-label="Use Hero Ability"
          className={`${btnSizeClass} rounded-full border-2 flex flex-col items-center justify-center active:scale-95 shadow-lg cursor-pointer ${
            abilityReady
              ? 'bg-sky-500 border-white text-black shadow-[0_0_15px_rgba(56,189,248,0.6)]'
              : 'bg-slate-900/80 border-slate-700 text-slate-400 opacity-70'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span className="text-[8px] font-mono font-bold leading-none mt-0.5">SKILL</span>
        </button>

        {onThrowGrenade && (
          <button
            type="button"
            onClick={onThrowGrenade}
            disabled={grenadeCount <= 0}
            aria-label="Throw Grenade"
            className={`${btnSizeClass} rounded-full border-2 flex flex-col items-center justify-center active:scale-95 shadow-lg cursor-pointer ${
              grenadeCount > 0
                ? 'bg-amber-950/90 border-amber-400 text-amber-300'
                : 'bg-slate-950/70 border-slate-800 text-slate-500 opacity-55'
            }`}
          >
            <Bomb className="w-3.5 h-3.5" />
            <span className="text-[8px] font-mono font-bold leading-none mt-0.5">{grenadeCount}</span>
          </button>
        )}

        {onDeployTurret && (
          <button
            type="button"
            onClick={onDeployTurret}
            disabled={turretCount <= 0}
            aria-label="Deploy Turret"
            className={`${btnSizeClass} rounded-full border-2 flex flex-col items-center justify-center active:scale-95 shadow-lg cursor-pointer ${
              turretCount > 0
                ? 'bg-emerald-950/90 border-emerald-400 text-emerald-300'
                : 'bg-slate-950/70 border-slate-800 text-slate-500 opacity-55'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="text-[8px] font-mono font-bold leading-none mt-0.5">{turretCount}</span>
          </button>
        )}
      </div>

      {/* Right Stick (Aim by default, Move if swapped) */}
      {config.swapSticks ? renderMoveStick() : renderAimStick()}
    </div>
  );
};
