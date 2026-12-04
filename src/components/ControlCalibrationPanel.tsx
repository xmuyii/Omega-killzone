import React, { useState, useRef } from 'react';
import {
  ControlsConfig,
  DEFAULT_CONTROLS_CONFIG,
  saveControlsConfig,
  ControlScale,
  TouchDisplayMode,
} from '../game/controlsConfig';
import {
  Sliders,
  RotateCcw,
  ArrowLeftRight,
  Compass,
  Crosshair,
  Move,
  Check,
} from 'lucide-react';

interface ControlCalibrationPanelProps {
  config: ControlsConfig;
  onChange: (next: ControlsConfig) => void;
}

export const ControlCalibrationPanel: React.FC<ControlCalibrationPanelProps> = ({
  config,
  onChange,
}) => {
  const [savedToast, setSavedToast] = useState(false);
  const [testVector, setTestVector] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const padRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const update = (patch: Partial<ControlsConfig>) => {
    const next = saveControlsConfig({ ...config, ...patch });
    onChange(next);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1200);
  };

  const resetDefaults = () => {
    const next = saveControlsConfig({ ...DEFAULT_CONTROLS_CONFIG });
    onChange(next);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1200);
  };

  const handlePadPointer = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width / 2 - 14;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const nx = maxR > 0 ? (Math.cos(angle) * clamped) / maxR : 0;
    const ny = maxR > 0 ? (Math.sin(angle) * clamped) / maxR : 0;
    setTestVector({ x: nx, y: ny });
  };

  const stickDiameterPx =
    config.stickScale === 'compact' ? 88 : config.stickScale === 'large' ? 124 : 104;

  const rawMagnitude = Math.min(1, Math.hypot(testVector.x, testVector.y));
  const activePastDeadzone = rawMagnitude > config.moveDeadzone;

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400" />
            <span>Control Calibration</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Tune joystick size, deadzone, sensitivity, and handedness for comfortable play.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {savedToast && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
          <button
            type="button"
            onClick={resetDefaults}
            className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Live Calibration Test Pad */}
      <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex flex-col items-center gap-2">
          <div
            ref={padRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              handlePadPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              handlePadPointer(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
              setTestVector({ x: 0, y: 0 });
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
              setTestVector({ x: 0, y: 0 });
            }}
            style={{
              width: stickDiameterPx,
              height: stickDiameterPx,
              opacity: config.joystickOpacity,
            }}
            className="relative rounded-full bg-slate-900 border-2 border-sky-400/60 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shadow-inner"
          >
            {/* Deadzone Ring */}
            <div
              className="rounded-full border border-dashed border-amber-400/60 pointer-events-none absolute"
              style={{
                width: `${config.moveDeadzone * 100}%`,
                height: `${config.moveDeadzone * 100}%`,
              }}
            />

            {/* Directional Arrows */}
            {config.showDirectionGuides && (
              <>
                <span className="absolute top-1.5 text-[9px] text-slate-400 pointer-events-none">▲</span>
                <span className="absolute bottom-1.5 text-[9px] text-slate-400 pointer-events-none">▼</span>
                <span className="absolute left-2 text-[9px] text-slate-400 pointer-events-none">◄</span>
                <span className="absolute right-2 text-[9px] text-slate-400 pointer-events-none">►</span>
              </>
            )}

            {/* Resting / Dragging Knob */}
            <div
              className={`w-10 h-10 rounded-full border-2 flex items-center justify-center pointer-events-none transition-colors ${
                activePastDeadzone
                  ? 'bg-sky-500 border-white text-black shadow-[0_0_15px_rgba(56,189,248,0.6)]'
                  : 'bg-slate-800 border-sky-400/80 text-sky-300'
              }`}
              style={{
                transform: `translate(${testVector.x * (stickDiameterPx / 2 - 20)}px, ${
                  testVector.y * (stickDiameterPx / 2 - 20)
                }px)`,
              }}
            >
              {config.swapSticks ? <Crosshair className="w-4 h-4" /> : <Move className="w-4 h-4" />}
            </div>
          </div>
          <span className="text-[11px] text-slate-400">
            Drag pad to test deadzone
          </span>
        </div>

        <div className="flex-1 w-full space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-300 border-b border-slate-800 pb-1.5">
            <span>Left Thumb Zone</span>
            <span className="font-semibold text-sky-400">
              {config.swapSticks ? 'Aim & Fire Cone' : 'Movement Stick'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300 border-b border-slate-800 pb-1.5">
            <span>Right Thumb Zone</span>
            <span className="font-semibold text-amber-400">
              {config.swapSticks ? 'Movement Stick' : 'Aim & Fire Cone'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Test Input Status</span>
            <span className={`font-mono tabular-nums ${activePastDeadzone ? 'text-emerald-400' : 'text-slate-400'}`}>
              {rawMagnitude === 0
                ? 'Centered'
                : activePastDeadzone
                ? `Active (${Math.round(rawMagnitude * 100)}%)`
                : `Inside Deadzone (${Math.round(rawMagnitude * 100)}%)`}
            </span>
          </div>
        </div>
      </div>

      {/* Touch Visibility Mode */}
      <div>
        <label className="block text-xs font-semibold text-slate-300 mb-2">
          On-Screen Touch Joysticks
        </label>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'auto', label: 'Auto-Detect' },
              { id: 'always', label: 'Always On' },
              { id: 'off', label: 'Off (Mouse/Keys)' },
            ] as Array<{ id: TouchDisplayMode; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => update({ touchMode: opt.id })}
              className={`px-3 py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                config.touchMode === opt.id
                  ? 'bg-sky-500 text-black border-sky-400'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stick Size & Action Button Size */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            Joystick Size
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['compact', 'standard', 'large'] as ControlScale[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => update({ stickScale: s })}
                className={`px-2 py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold capitalize cursor-pointer transition-colors ${
                  config.stickScale === s
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            Action Button Size
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['compact', 'standard', 'large'] as ControlScale[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => update({ buttonScale: s })}
                className={`px-2 py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold capitalize cursor-pointer transition-colors ${
                  config.buttonScale === s
                    ? 'bg-amber-500 text-black border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300 font-medium">Movement Deadzone</span>
            <span className="font-mono text-amber-400 tabular-nums">
              {Math.round(config.moveDeadzone * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={35}
            step={1}
            value={Math.round(config.moveDeadzone * 100)}
            onChange={(e) => update({ moveDeadzone: Number(e.target.value) / 100 })}
            className="w-full accent-amber-500 cursor-pointer h-6"
          />
          <p className="text-[11px] text-slate-500">
            Higher values ignore slight thumb drift before moving.
          </p>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300 font-medium">Aim Responsiveness</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {config.aimSensitivity.toFixed(1)}x
            </span>
          </div>
          <input
            type="range"
            min={0.6}
            max={1.8}
            step={0.1}
            value={config.aimSensitivity}
            onChange={(e) => update({ aimSensitivity: Number(e.target.value) })}
            className="w-full accent-sky-500 cursor-pointer h-6"
          />
          <p className="text-[11px] text-slate-500">
            Adjusts how quickly your aim cone follows thumb rotation.
          </p>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300 font-medium">Control Opacity</span>
            <span className="font-mono text-emerald-400 tabular-nums">
              {Math.round(config.joystickOpacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={40}
            max={100}
            step={5}
            value={Math.round(config.joystickOpacity * 100)}
            onChange={(e) => update({ joystickOpacity: Number(e.target.value) / 100 })}
            className="w-full accent-emerald-500 cursor-pointer h-6"
          />
          <p className="text-[11px] text-slate-500">
            Keep higher for clear visibility or lower for more map view.
          </p>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300 font-medium">Bottom Thumb Lift</span>
            <span className="font-mono text-slate-200 tabular-nums">{config.verticalOffset}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            step={4}
            value={config.verticalOffset}
            onChange={(e) => update({ verticalOffset: Number(e.target.value) })}
            className="w-full accent-amber-500 cursor-pointer h-6"
          />
          <p className="text-[11px] text-slate-500">
            Raises controls higher above the phone bottom edge.
          </p>
        </div>
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => update({ swapSticks: !config.swapSticks })}
          className={`p-3.5 min-h-[48px] rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
            config.swapSticks
              ? 'bg-sky-950/50 border-sky-500 text-white'
              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="w-4 h-4 text-sky-400 shrink-0" />
            <div>
              <div className="text-xs font-semibold">Swap Left / Right Sticks</div>
              <div className="text-[11px] text-slate-400">Left-handed aim &amp; move swap</div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
              config.swapSticks ? 'bg-sky-500 text-black' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {config.swapSticks ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => update({ showDirectionGuides: !config.showDirectionGuides })}
          className={`p-3.5 min-h-[48px] rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
            config.showDirectionGuides
              ? 'bg-amber-950/40 border-amber-500/70 text-white'
              : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Compass className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <div className="text-xs font-semibold">Directional Pad Guides</div>
              <div className="text-[11px] text-slate-400">Show arrows &amp; thumb center knob</div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
              config.showDirectionGuides ? 'bg-amber-500 text-black' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {config.showDirectionGuides ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>
    </div>
  );
};
