export type TouchDisplayMode = 'auto' | 'always' | 'off';
export type ControlScale = 'compact' | 'standard' | 'large';

export interface ControlsConfig {
  touchMode: TouchDisplayMode;
  stickScale: ControlScale;
  buttonScale: ControlScale;
  joystickOpacity: number; // 0.4 to 1.0
  moveDeadzone: number; // 0.05 to 0.35
  aimSensitivity: number; // 0.6 to 1.8
  verticalOffset: number; // 0 to 48 px from bottom
  swapSticks: boolean;
  showDirectionGuides: boolean;
}

export const DEFAULT_CONTROLS_CONFIG: ControlsConfig = {
  touchMode: 'auto',
  stickScale: 'standard',
  buttonScale: 'standard',
  joystickOpacity: 0.85,
  moveDeadzone: 0.12,
  aimSensitivity: 1.0,
  verticalOffset: 12,
  swapSticks: false,
  showDirectionGuides: true,
};

const STORAGE_KEY = 'be_controls_config_v1';

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function getControlsConfig(): ControlsConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONTROLS_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      touchMode:
        parsed.touchMode === 'always' || parsed.touchMode === 'off' || parsed.touchMode === 'auto'
          ? parsed.touchMode
          : DEFAULT_CONTROLS_CONFIG.touchMode,
      stickScale:
        parsed.stickScale === 'compact' || parsed.stickScale === 'standard' || parsed.stickScale === 'large'
          ? parsed.stickScale
          : DEFAULT_CONTROLS_CONFIG.stickScale,
      buttonScale:
        parsed.buttonScale === 'compact' || parsed.buttonScale === 'standard' || parsed.buttonScale === 'large'
          ? parsed.buttonScale
          : DEFAULT_CONTROLS_CONFIG.buttonScale,
      joystickOpacity: clamp(parsed.joystickOpacity, 0.4, 1.0, DEFAULT_CONTROLS_CONFIG.joystickOpacity),
      moveDeadzone: clamp(parsed.moveDeadzone, 0.05, 0.35, DEFAULT_CONTROLS_CONFIG.moveDeadzone),
      aimSensitivity: clamp(parsed.aimSensitivity, 0.6, 1.8, DEFAULT_CONTROLS_CONFIG.aimSensitivity),
      verticalOffset: clamp(parsed.verticalOffset, 0, 48, DEFAULT_CONTROLS_CONFIG.verticalOffset),
      swapSticks: Boolean(parsed.swapSticks),
      showDirectionGuides:
        typeof parsed.showDirectionGuides === 'boolean'
          ? parsed.showDirectionGuides
          : DEFAULT_CONTROLS_CONFIG.showDirectionGuides,
    };
  } catch {
    return { ...DEFAULT_CONTROLS_CONFIG };
  }
}

export function saveControlsConfig(config: ControlsConfig): ControlsConfig {
  const sanitized: ControlsConfig = {
    touchMode: config.touchMode,
    stickScale: config.stickScale,
    buttonScale: config.buttonScale,
    joystickOpacity: clamp(config.joystickOpacity, 0.4, 1.0, DEFAULT_CONTROLS_CONFIG.joystickOpacity),
    moveDeadzone: clamp(config.moveDeadzone, 0.05, 0.35, DEFAULT_CONTROLS_CONFIG.moveDeadzone),
    aimSensitivity: clamp(config.aimSensitivity, 0.6, 1.8, DEFAULT_CONTROLS_CONFIG.aimSensitivity),
    verticalOffset: clamp(config.verticalOffset, 0, 48, DEFAULT_CONTROLS_CONFIG.verticalOffset),
    swapSticks: Boolean(config.swapSticks),
    showDirectionGuides: Boolean(config.showDirectionGuides),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    window.dispatchEvent(new CustomEvent('be_controls_config_updated', { detail: sanitized }));
  } catch {
    // ignore storage errors
  }
  return sanitized;
}
