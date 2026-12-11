import { Buffer } from 'node:buffer'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { DURATIONS as ALL_DURATIONS, isKnownDuration, QUICK_DURATIONS } from '../src/durations'
import { menuBarMessage } from '../src/menu-bar'
import {
  buildTrayMenu,
  TRAY_BREWING_FRAMES,
  TRAY_ICONS,
  trayIcon,
  trayIconFrames,
  trayStatusLabel,
  trayTitle,
  trayTooltip,
} from '../src/tray'
import { BREWING_FRAME_COUNT } from '../src/tray-art'
import { bundlePath } from '../src/updates'

const asleep = {
  caffeinated: false,
  remaining: '0:00',
  durationMinutes: -1,
}

const awakeForAnHour = { ...asleep, caffeinated: true, remaining: '0:59:12', durationMinutes: 60 }
const awakeIndefinitely = { ...asleep, caffeinated: true, remaining: '∞', durationMinutes: -1 }

describe('durations', () => {
  it('offers indefinite as a real option', () => {
    expect(isKnownDuration(-1)).toBe(true)
    expect(isKnownDuration(60)).toBe(true)
    expect(isKnownDuration(7)).toBe(false)
  })
})

describe('tray icon', () => {
  it('fills the cup only while the Mac is being kept awake', () => {
    expect(trayIcon(true)).toBe(TRAY_ICONS.awake)
    expect(trayIcon(false)).toBe(TRAY_ICONS.asleep)
  })

  it('ships its own mug artwork rather than a system symbol', () => {
    // The system set has no steaming mug, so these are files Craft templates.
    expect(TRAY_ICONS.asleep).toStartWith('data:application/pdf;base64,')
    expect(TRAY_ICONS.awake).toStartWith('data:application/pdf;base64,')
    expect(TRAY_ICONS.awake).not.toBe(TRAY_ICONS.asleep)
  })

  it('generates distinct, valid vector PDF animation frames for rising steam', () => {
    expect(TRAY_BREWING_FRAMES).toHaveLength(BREWING_FRAME_COUNT)
    expect(new Set(TRAY_BREWING_FRAMES).size).toBe(BREWING_FRAME_COUNT)
    for (const frame of TRAY_BREWING_FRAMES) {
      expect(frame).toStartWith('data:application/pdf;base64,')
      const raw = Buffer.from(frame.slice('data:application/pdf;base64,'.length), 'base64').toString('utf8')
      expect(raw).toStartWith('%PDF-1.4\n')
      expect(raw).toContain('/MediaBox [0 0 32 32]')
      expect(raw).toContain('6 19 m 6 9 l')
      expect(raw).toContain('%%EOF')
    }
    expect(trayIconFrames({ caffeinated: true, animateSteam: true })).toEqual(TRAY_BREWING_FRAMES)
    expect(trayIconFrames({ caffeinated: true, animateSteam: false })).toBeNull()
    expect(trayIconFrames({ caffeinated: false, animateSteam: true })).toBeNull()
  })

  it('shows compact countdown title only when timer-in-menubar is enabled on timed sessions', () => {
    expect(trayTitle({ ...awakeForAnHour, showMenuBarTimer: false, remainingCompact: '59m' })).toBe('')
    expect(trayTitle({ ...awakeForAnHour, showMenuBarTimer: true, remainingCompact: '59m' })).toBe(' 59m')
    expect(trayTitle({ ...awakeIndefinitely, showMenuBarTimer: true, remainingCompact: '∞' })).toBe('')
    expect(trayTitle({ ...asleep, showMenuBarTimer: true, remainingCompact: '' })).toBe('')
  })
})

describe('tray tooltip and status', () => {
  it('spells out the remaining time only when a session is counting down', () => {
    expect(trayTooltip(awakeForAnHour)).toContain('0:59:12')
    expect(trayTooltip(awakeIndefinitely)).toContain('indefinitely')
    expect(trayTooltip(asleep)).toContain('can sleep')
    // The design language keeps em-dashes out of anything user-facing.
    expect(trayTooltip(awakeForAnHour)).not.toContain('—')
  })

  it('heads the menu with what Barista is doing', () => {
    expect(trayStatusLabel(asleep)).toBe('Barista is off')
    expect(trayStatusLabel(awakeForAnHour)).toBe('Awake for 0:59:12')
    expect(trayStatusLabel(awakeIndefinitely)).toBe('Awake indefinitely')
  })
})

describe('tray menu', () => {
  it('opens with a status line that cannot be clicked', () => {
    const [first] = buildTrayMenu(asleep)
    expect(first.label).toBe('Barista is off')
    expect(first.enabled).toBe(false)
    expect(first.action).toBeUndefined()
  })

  it('offers Turn Off, extend actions, and display sleep toggle appropriately', () => {
    expect(buildTrayMenu(asleep).some(i => i.action === 'disableCaffeinate')).toBe(false)
    expect(buildTrayMenu(asleep).some(i => i.action === 'extend:15')).toBe(false)
    const timedMenu = buildTrayMenu(awakeForAnHour)
    expect(timedMenu.some(i => i.action === 'disableCaffeinate')).toBe(true)
    expect(timedMenu.some(i => i.action === 'extend:15')).toBe(true)
    expect(timedMenu.some(i => i.action === 'extend:60')).toBe(true)
    expect(buildTrayMenu(awakeIndefinitely).some(i => i.action === 'extend:15')).toBe(false)
    const displayToggle = buildTrayMenu({ ...awakeForAnHour, allowDisplaySleep: true }).find(i => i.action === 'toggleDisplaySleep')
    expect(displayToggle?.checked).toBe(true)
  })

  it('puts the common durations one click away, not behind a submenu', () => {
    const menu = buildTrayMenu(asleep)
    for (const duration of QUICK_DURATIONS)
      expect(menu.some(i => i.action === `duration:${duration.minutes}`)).toBe(true)
  })

  it('says what a quick start will do before anything is running', () => {
    const menu = buildTrayMenu(asleep)
    expect(menu.find(i => i.action === 'duration:60')?.label).toBe('Keep awake for 1 hour')
    expect(menu.find(i => i.action === 'duration:-1')?.label).toBe('Keep awake indefinitely')
  })

  it('keeps the rest under More durations, with no duplicates', () => {
    const submenu = buildTrayMenu(asleep).find(i => i.type === 'submenu')?.submenu ?? []
    expect(submenu).toHaveLength(ALL_DURATIONS.length - QUICK_DURATIONS.length)
    const quick = new Set(QUICK_DURATIONS.map(d => `duration:${d.minutes}`))
    expect(submenu.some(i => quick.has(i.action ?? ''))).toBe(false)
  })

  it('checks the running duration exactly once across the whole menu', () => {
    const menu = buildTrayMenu(awakeForAnHour)
    const all = [...menu, ...(menu.find(i => i.type === 'submenu')?.submenu ?? [])]
    const checked = all.filter(i => i.checked)
    expect(checked).toHaveLength(1)
    expect(checked[0].action).toBe('duration:60')
  })

  it('checks no duration while asleep, since none is running', () => {
    const menu = buildTrayMenu(asleep)
    const all = [...menu, ...(menu.find(i => i.type === 'submenu')?.submenu ?? [])]
    expect(all.filter(i => i.checked)).toHaveLength(0)
  })

  it('offers exactly one group toggle for the current native state', () => {
    const menu = buildTrayMenu({ ...asleep, menuBarGrouping: true, menuBar: { initialized: true, collapsed: false } })
    expect(menu.filter(item => item.action === 'toggleMenuBar')).toHaveLength(1)
    expect(menu.find(item => item.action === 'toggleMenuBar')?.label).toBe('Hide Grouped Icons')
    const collapsed = buildTrayMenu({ ...asleep, menuBarGrouping: true, menuBar: { initialized: true, collapsed: true } })
    expect(collapsed.find(item => item.action === 'toggleMenuBar')?.label).toBe('Reveal Hidden Icons')
    const pending = buildTrayMenu({ ...asleep, menuBarGrouping: true, menuBar: { initialized: true, collapsed: false, busy: true } })
    expect(pending.find(item => item.action === 'toggleMenuBar')?.label).toBe('Cancel Hiding Icons')
    expect(buildTrayMenu(asleep).some(item => item.action === 'toggleMenuBar')).toBe(false)
  })

  it('explains initialization, in-flight grouping and the arrow in each settled state', () => {
    expect(menuBarMessage({ initialized: false, collapsed: false })).toContain('Preparing')
    expect(menuBarMessage({ initialized: true, collapsed: false, busy: true })).toContain('Applying')
    expect(menuBarMessage({ initialized: true, collapsed: false })).toContain('left of >')
    expect(menuBarMessage({ initialized: true, collapsed: true })).toContain('Click <')
  })

  it('carries the standard app items, including a way to update', () => {
    const actions = buildTrayMenu(asleep).map(i => i.action)
    expect(actions).toContain('preferences')
    expect(actions).toContain('about')
    expect(actions).toContain('checkForUpdates')
    expect(actions).toContain('quit')
  })

})

describe('update target', () => {
  it('finds the enclosing .app bundle for a packaged binary', () => {
    const dir = mkdtempSync(join(tmpdir(), 'barista-bundle-'))
    try {
      const bundle = join(dir, 'Barista.app')
      mkdirSync(join(bundle, 'Contents', 'MacOS'), { recursive: true })
      const binary = join(bundle, 'Contents', 'MacOS', 'Barista')
      writeFileSync(binary, '')

      expect(bundlePath(binary)).toBe(bundle)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reports no bundle when running from source', () => {
    expect(bundlePath('/usr/local/bin/bun')).toBeNull()
  })

  it('reports no bundle when the path looks packaged but nothing is there', () => {
    // Better to say "not supported" than to hand the updater a bundle it
    // cannot replace.
    expect(bundlePath('/nope/Ghost.app/Contents/MacOS/Ghost')).toBeNull()
  })
})
