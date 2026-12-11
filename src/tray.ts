/**
 * The menu bar item: its icon, optional countdown title, tooltip and menu.
 *
 * Barista draws a steaming mug while awake (animated natively by Craft when
 * `animateSteam` is enabled) and an outlined mug while asleep. Craft renders
 * each vector PDF frame as a native template image, so macOS tints it cleanly
 * in light mode, dark mode and when the menu bar is highlighted.
 *
 * Left click brews or stops the coffee; right click opens this menu, which is
 * rebuilt only when its contents change so its labels, checkmarks, icons and
 * submenus reflect live state without redundant native allocations.
 */
import type { MenuBarMenuItem } from '@stacksjs/stx/menubar'
import type { Duration } from './durations'
import type { MenuBarState } from './menu-bar'
import { Buffer } from 'node:buffer'
import brewingIcon from './assets/tray-brewing.pdf' with { type: 'file' }
import idleIcon from './assets/tray-idle.pdf' with { type: 'file' }
import { DURATIONS, QUICK_DURATIONS } from './durations'
import { BREWING_FRAME_INTERVAL_MS, TRAY_BREWING_FRAMES } from './tray-art'

export const TRAY_ICONS: { awake: string, asleep: string } = {
  awake: `data:application/pdf;base64,${Buffer.from(await Bun.file(brewingIcon).arrayBuffer()).toString('base64')}`,
  asleep: `data:application/pdf;base64,${Buffer.from(await Bun.file(idleIcon).arrayBuffer()).toString('base64')}`,
}

export { BREWING_FRAME_INTERVAL_MS, TRAY_BREWING_FRAMES }

export interface TrayState {
  caffeinated: boolean
  /** Countdown to wake, e.g. "1:23:45". "∞" when running indefinitely. */
  remaining: string
  /** Compact countdown for the menu bar, e.g. "59m" or "1h 20m". */
  remainingCompact?: string
  /** Elapsed time for indefinite sessions, e.g. "14m". */
  elapsed?: string
  /** Minutes the current session runs for, or `-1` for indefinitely. */
  durationMinutes: number
  allowDisplaySleep?: boolean
  animateSteam?: boolean
  showMenuBarTimer?: boolean
  pauseReason?: string | null
  menuBarGrouping?: boolean
  menuBar?: MenuBarState
  updatesSupported?: boolean
}

export function trayIcon(caffeinated: boolean): string {
  return caffeinated ? TRAY_ICONS.awake : TRAY_ICONS.asleep
}

/** Looping vector PDF frames when awake with steam animation enabled, otherwise null. */
export function trayIconFrames(state: Pick<TrayState, 'caffeinated' | 'animateSteam'>): readonly string[] | null {
  if (!state.caffeinated || state.animateSteam === false)
    return null
  return TRAY_BREWING_FRAMES
}

/** Compact menu bar title beside the cup (empty unless timer-in-menubar is enabled on a timed session). */
export function trayTitle(state: Pick<TrayState, 'caffeinated' | 'showMenuBarTimer' | 'durationMinutes' | 'remainingCompact' | 'remaining'>): string {
  if (!state.caffeinated || !state.showMenuBarTimer || state.durationMinutes <= 0)
    return ''
  const compact = state.remainingCompact || state.remaining
  return compact && compact !== '∞' ? ` ${compact}` : ''
}

/** Hover text, spelling out remaining time, display mode, or battery pause reason. */
export function trayTooltip(state: TrayState): string {
  if (!state.caffeinated) {
    return state.pauseReason
      ? `Barista: ${state.pauseReason.toLowerCase()}`
      : 'Barista: your Mac can sleep'
  }
  const modeSuffix = state.allowDisplaySleep ? ' (display can sleep)' : ''
  if (state.durationMinutes > 0)
    return `Barista: awake for another ${state.remaining}${modeSuffix}`
  const elapsedSuffix = state.elapsed && state.elapsed !== '0m' ? ` (${state.elapsed})` : ''
  return `Barista: awake indefinitely${elapsedSuffix}${modeSuffix}`
}

/** First line of the menu: what Barista is currently doing. Never clickable. */
export function trayStatusLabel(state: TrayState): string {
  if (!state.caffeinated)
    return state.pauseReason || 'Barista is off'
  const modeSuffix = state.allowDisplaySleep ? ' · display can sleep' : ''
  return state.durationMinutes > 0
    ? `Awake for ${state.remaining}${modeSuffix}`
    : `Awake indefinitely${modeSuffix}`
}

/** What a duration promises when nothing is running yet. */
function quickStartLabel(duration: Duration): string {
  return duration.minutes > 0
    ? `Keep awake for ${duration.label.toLowerCase()}`
    : 'Keep awake indefinitely'
}

export function buildTrayMenu(state: TrayState): MenuBarMenuItem[] {
  const isTimed = state.caffeinated && state.durationMinutes > 0

  return [
    {
      label: trayStatusLabel(state),
      enabled: false,
      icon: state.caffeinated ? 'cup.and.saucer.fill' : state.pauseReason ? 'battery.25' : 'moon.zzz',
    },
    { type: 'separator' },

    ...(state.caffeinated
      ? [
          { label: 'Turn Off', action: 'disableCaffeinate', shortcut: 'Cmd+Shift+C', icon: 'stop.circle' } as MenuBarMenuItem,
          ...(isTimed
            ? [
                { label: 'Extend +15 minutes', action: 'extend:15', icon: 'plus.circle' } as MenuBarMenuItem,
                { label: 'Extend +1 hour', action: 'extend:60', icon: 'plus.circle' } as MenuBarMenuItem,
              ]
            : []),
          { type: 'separator' as const },
        ]
      : []),

    // The common durations sit at the top level so starting a session is one
    // click, not a hover and a click. Everything else lives under "More".
    ...QUICK_DURATIONS.map(duration => ({
      label: state.caffeinated ? duration.label : quickStartLabel(duration),
      action: `duration:${duration.minutes}`,
      type: 'radio' as const,
      checked: state.caffeinated && state.durationMinutes === duration.minutes,
    })),
    {
      label: 'More durations',
      type: 'submenu',
      icon: 'clock',
      submenu: DURATIONS.filter(duration => !QUICK_DURATIONS.includes(duration)).map(duration => ({
        label: duration.label,
        action: `duration:${duration.minutes}`,
        type: 'radio' as const,
        checked: state.caffeinated && state.durationMinutes === duration.minutes,
      })),
    },

    { type: 'separator' },
    {
      label: 'Allow Display Sleep',
      action: 'toggleDisplaySleep',
      type: 'checkbox',
      checked: state.allowDisplaySleep === true,
      icon: 'display',
    },

    { type: 'separator' },
    ...(state.menuBarGrouping
      ? [
          {
            label: state.menuBar?.busy ? 'Cancel Hiding Icons' : state.menuBar?.collapsed ? 'Reveal Hidden Icons' : 'Hide Grouped Icons',
            action: 'toggleMenuBar',
            enabled: state.menuBar?.initialized === true,
            shortcut: 'Cmd+Shift+B',
            icon: state.menuBar?.collapsed ? 'chevron.left.to.line' : 'chevron.right.to.line',
          },
          { label: 'Arrange Icons...', action: 'arrangeMenuBar', icon: 'slider.horizontal.3' },
          { type: 'separator' as const },
        ]
      : []),
    { label: 'Preferences...', action: 'preferences', shortcut: 'Cmd+,', icon: 'gearshape' },
    { label: 'About Barista', action: 'about', icon: 'info.circle' },
    ...(state.updatesSupported === false ? [] : [{ label: 'Check for Updates...', action: 'checkForUpdates', icon: 'arrow.triangle.2.circlepath' }]),

    { type: 'separator' },
    { label: 'Quit Barista', action: 'quit', shortcut: 'Cmd+Q', icon: 'power' },
  ]
}
