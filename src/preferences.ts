/**
 * Everything Barista remembers between launches.
 *
 * The store itself is created by `createMenuBarApp` from these defaults and
 * persisted to `~/Library/Application Support/barista/`.
 */
export interface BaristaPreferences extends Record<string, unknown> {
  /** Start Barista when you log in */
  autoLaunch: boolean
  /** Caffeinate as soon as the app starts */
  caffeinateOnStartup: boolean
  /** Minutes to stay awake. `-1` means indefinitely. */
  caffeinateDurationMinutes: number
  /** Keep a Dock icon. Off by default — Barista lives in the menu bar. */
  showInDock: boolean
  /** One compact native arrow for a manually chosen group of menu bar icons. */
  menuBarGrouping: boolean
  /** Gently animate the menu bar cup's rising steam while awake. */
  animateSteam: boolean
  /** Keep the Mac awake for background tasks while letting the display dim and sleep. */
  allowDisplaySleep: boolean
  /** Show compact remaining countdown beside the menu bar cup during timed sessions. */
  showMenuBarTimer: boolean
  /** Automatically pause keep-awake when unplugged and battery drops to the threshold. */
  pauseOnLowBattery: boolean
  /** Battery percentage threshold for automatic pause (10, 15, 20, or 30). */
  lowBatteryThreshold: number
  /** Automatically pause keep-awake when unplugged from AC power. */
  pauseOnUnplug: boolean
}

export const LOW_BATTERY_THRESHOLDS: readonly number[] = [10, 15, 20, 30]

export function isKnownBatteryThreshold(value: number): boolean {
  return LOW_BATTERY_THRESHOLDS.includes(value)
}

export const DEFAULT_PREFERENCES: BaristaPreferences = {
  autoLaunch: true,
  caffeinateOnStartup: true,
  caffeinateDurationMinutes: -1,
  showInDock: false,
  menuBarGrouping: true,
  animateSteam: true,
  allowDisplaySleep: false,
  showMenuBarTimer: false,
  pauseOnLowBattery: true,
  lowBatteryThreshold: 20,
  pauseOnUnplug: false,
}
