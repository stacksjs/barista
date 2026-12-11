/**
 * Keeping the Mac awake.
 *
 * A thin, named layer over the desktop power API so the rest of the app talks
 * about caffeinating rather than about `caffeinate(1)` flags.
 */
import type { CaffeinateInstance } from '@stacksjs/stx/desktop'
import {
  caffeinate,
  decaffeinate,
  extendCaffeinate,
  formatCompactRemainingTime,
  formatDuration,
  formatElapsedTime,
  formatRemainingTime,
  getCaffeinateStatus,
  isCaffeinated,
} from '@stacksjs/stx/desktop'

export interface CaffeinateModeOptions {
  /** Keep the system awake while allowing the display to dim and sleep. */
  allowDisplaySleep?: boolean
}

/** A snapshot of the caffeinate state, ready to render or serialize. */
export interface CaffeinateSnapshot {
  active: boolean
  /** Session minutes: `-1` is indefinite; `null` means inactive. */
  durationMinutes: number | null
  /** Countdown to wake, e.g. "1:23:45" */
  remainingFormatted: string
  /** Compact countdown for the menu bar, e.g. "1h 23m" or "45m" */
  remainingCompact: string
  /** Elapsed awake duration, e.g. "< 1m" or "1h 12m" */
  elapsedFormatted: string
  /** Human-readable duration, e.g. "4 hours" */
  durationFormatted: string
  /** True when display sleep is allowed while keeping the Mac awake. */
  allowDisplaySleep: boolean
  /** Fraction of timed session remaining (0..1), or null when indefinite/inactive. */
  progress: number | null
  startedAt: Date | null
  endsAt: Date | null
}

/**
 * Stay awake for `durationMinutes`, or indefinitely when it is `-1`.
 *
 * By default display, idle and system sleep are all held off — a Mac that dims
 * its screen mid-presentation has not really stayed awake. Pass
 * `allowDisplaySleep: true` to let the screen sleep while keeping builds,
 * downloads or servers alive.
 */
export function enableCaffeinate(durationMinutes: number, options: CaffeinateModeOptions = {}): CaffeinateInstance {
  const preventDisplaySleep = !options.allowDisplaySleep
  return caffeinate({
    reason: 'Barista: keeping your Mac awake',
    duration: durationMinutes > 0 ? durationMinutes : undefined,
    preventDisplaySleep,
    preventIdleSleep: true,
    preventSystemSleep: true,
    assertUserActivity: preventDisplaySleep,
  })
}

export function disableCaffeinate(): void {
  decaffeinate()
}

/** Flip the current state, and report what it became. */
export function toggleCaffeinate(durationMinutes: number, options: CaffeinateModeOptions = {}): boolean {
  if (isCaffeinated()) {
    disableCaffeinate()
    return false
  }

  enableCaffeinate(durationMinutes, options)
  return true
}

/** Extend the current session by `additionalMinutes` without dropping assertions. */
export function extendSession(additionalMinutes: number): CaffeinateInstance | null {
  return extendCaffeinate(additionalMinutes)
}

/** Re-apply display-sleep mode on an active session while preserving remaining time. */
export function updateActiveDisplaySleep(allowDisplaySleep: boolean): void {
  const status = getCaffeinateStatus()
  if (!status.active || !status.instance)
    return

  const currentAllows = status.instance.options.preventDisplaySleep === false
  if (currentAllows === allowDisplaySleep)
    return

  if (status.endsAt) {
    const remainingMinutes = Math.max(1 / 60, (status.endsAt.getTime() - Date.now()) / 60_000)
    enableCaffeinate(remainingMinutes, { allowDisplaySleep })
  }
  else {
    enableCaffeinate(-1, { allowDisplaySleep })
  }
}

export function caffeinateSnapshot(): CaffeinateSnapshot {
  const status = getCaffeinateStatus()
  const instance = status.instance
  const allowDisplaySleep = instance ? instance.options.preventDisplaySleep === false : false

  let progress: number | null = null
  if (status.active && status.startedAt && status.endsAt) {
    const total = status.endsAt.getTime() - status.startedAt.getTime()
    const remaining = Math.max(0, status.endsAt.getTime() - Date.now())
    progress = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0
  }

  return {
    active: status.active,
    durationMinutes: status.durationMinutes,
    remainingFormatted: formatRemainingTime(instance),
    remainingCompact: formatCompactRemainingTime(instance),
    elapsedFormatted: formatElapsedTime(instance),
    durationFormatted: status.durationMinutes ? formatDuration(status.durationMinutes) : 'Off',
    allowDisplaySleep,
    progress,
    startedAt: status.startedAt,
    endsAt: status.endsAt,
  }
}

export { isCaffeinated }
