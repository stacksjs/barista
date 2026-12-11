/**
 * Battery protection rules for MacBooks.
 *
 * Pure decision logic so the server's background monitor and the unit tests
 * evaluate the exact same conditions.
 */
import type { HostBatterySnapshot } from '@stacksjs/stx/desktop'
import type { BaristaPreferences } from './preferences'

export interface BatteryGuardDecision {
  pause: boolean
  reason: string | null
}

export interface BatteryGuardContext {
  active: boolean
  wasPluggedIn: boolean | null
}

export function evaluateBatteryGuard(
  battery: HostBatterySnapshot,
  prefs: Pick<BaristaPreferences, 'pauseOnLowBattery' | 'lowBatteryThreshold' | 'pauseOnUnplug'>,
  context: BatteryGuardContext,
): BatteryGuardDecision {
  if (!context.active || !battery.hasBattery)
    return { pause: false, reason: null }

  if (prefs.pauseOnUnplug && context.wasPluggedIn === true && !battery.pluggedIn) {
    return {
      pause: true,
      reason: 'Paused when unplugged from power',
    }
  }

  if (
    prefs.pauseOnLowBattery
    && !battery.pluggedIn
    && battery.level !== null
    && battery.level <= prefs.lowBatteryThreshold
  ) {
    return {
      pause: true,
      reason: `Paused at ${battery.level}% battery`,
    }
  }

  return { pause: false, reason: null }
}
