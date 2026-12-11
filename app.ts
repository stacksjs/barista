/**
 * Barista — keep your Mac awake, one click from the menu bar.
 *
 * The whole app is a template, a few endpoints and a tray menu; `createMenuBarApp`
 * turns those into a native window.
 */
import type { HostBatterySnapshot } from '@stacksjs/stx/desktop'
import type { MenuBarApp } from '@stacksjs/stx/menubar'
import type { MenuBarState } from './src/menu-bar'
import type { BaristaPreferences } from './src/preferences'
import { resolve } from 'node:path'
import process from 'node:process'
import { getHostBatteryInfo } from '@stacksjs/stx/desktop'
import { createMenuBarApp } from '@stacksjs/stx/menubar'
import pkg from './package.json' with { type: 'json' }
// Embedded at build time so the compiled binary carries the popup with it —
// a shipped .app has no src/barista.stx on disk to read.
import templateSource from './src/barista.stx' with { type: 'text' }
import { evaluateBatteryGuard } from './src/battery'
import {
  caffeinateSnapshot,
  disableCaffeinate,
  enableCaffeinate,
  extendSession,
  toggleCaffeinate,
  updateActiveDisplaySleep,
} from './src/caffeinate'
import { DURATIONS, isKnownDuration } from './src/durations'
import { DEFAULT_PREFERENCES, isKnownBatteryThreshold, LOW_BATTERY_THRESHOLDS } from './src/preferences'
import {
  BREWING_FRAME_INTERVAL_MS,
  buildTrayMenu,
  trayIcon,
  trayIconFrames,
  trayTitle,
  trayTooltip,
} from './src/tray'

const BATTERY_POLL_MS = 15_000

export async function createBaristaApp(): Promise<MenuBarApp<BaristaPreferences>> {
  const appStore = process.env.BARISTA_DISTRIBUTION === 'app-store'
  let nativeReady = false
  let menuBar: MenuBarState = { initialized: false, collapsed: false }
  let shortcutRegistered = false
  let trayAnimating = false
  let trayFrameCount = 0
  let pauseReason: string | null = null
  let battery: HostBatterySnapshot = getHostBatteryInfo()
  let lastPluggedIn: boolean | null = battery.hasBattery ? battery.pluggedIn : null
  let batteryTimer: ReturnType<typeof setInterval> | undefined

  // The Store binary omits the external updater when compiled for that channel.
  const updates = process.env.BARISTA_DISTRIBUTION === 'app-store'
    ? null
    : await (await import('./src/updates')).createUpdateChecker(pkg.version, () => {
        app.stop()
        process.exit(0)
      })

  function checkBatteryGuard(prefs: { get: <K extends keyof BaristaPreferences>(key: K) => BaristaPreferences[K] }): void {
    battery = getHostBatteryInfo()
    const caffeinate = caffeinateSnapshot()
    const decision = evaluateBatteryGuard(
      battery,
      {
        pauseOnLowBattery: prefs.get('pauseOnLowBattery'),
        lowBatteryThreshold: prefs.get('lowBatteryThreshold'),
        pauseOnUnplug: prefs.get('pauseOnUnplug'),
      },
      {
        active: caffeinate.active,
        wasPluggedIn: lastPluggedIn,
      },
    )
    if (battery.hasBattery)
      lastPluggedIn = battery.pluggedIn
    if (decision.pause) {
      disableCaffeinate()
      pauseReason = decision.reason
    }
  }

  /** The shape both the popup and the tray read from. */
  function baristaState(prefs: { getAll: () => BaristaPreferences }) {
    const caffeinate = caffeinateSnapshot()
    const allPrefs = prefs.getAll()

    return {
      ...allPrefs,
      ...caffeinate,
      // Keep the user's configured display-sleep preference authoritative even while off.
      allowDisplaySleep: caffeinate.active ? caffeinate.allowDisplaySleep : allPrefs.allowDisplaySleep,
      pauseReason,
      battery,
      nativeReady,
      appStore,
      menuBarController: appStore ? 'none' : 'legacy',
      menuBarInitialized: menuBar.initialized,
      menuBar,
      shortcutRegistered,
      trayAnimating,
      trayFrameCount,
    }
  }

  function trayState(prefs: { get: <K extends keyof BaristaPreferences>(key: K) => BaristaPreferences[K] }) {
    const caffeinate = caffeinateSnapshot()
    return {
      caffeinated: caffeinate.active,
      remaining: caffeinate.remainingFormatted,
      remainingCompact: caffeinate.remainingCompact,
      elapsed: caffeinate.elapsedFormatted,
      durationMinutes: caffeinate.durationMinutes ?? prefs.get('caffeinateDurationMinutes'),
      allowDisplaySleep: caffeinate.active ? caffeinate.allowDisplaySleep : prefs.get('allowDisplaySleep'),
      animateSteam: prefs.get('animateSteam'),
      showMenuBarTimer: prefs.get('showMenuBarTimer'),
      pauseReason,
      menuBarGrouping: prefs.get('menuBarGrouping'),
      updatesSupported: !appStore,
      menuBar,
    }
  }

  const app = createMenuBarApp<BaristaPreferences>({
    name: 'Barista',
    template: resolve(import.meta.dir, 'src/barista.stx'),
    templateSource,
    host: appStore ? 'craft' : 'application',
    preferences: appStore ? { ...DEFAULT_PREFERENCES, autoLaunch: false, menuBarGrouping: false } : DEFAULT_PREFERENCES,
    preferencesPath: process.env.BARISTA_PREFERENCES_PATH,
    // An isolated E2E profile must never remove or replace the real login item.
    launchAtLogin: appStore || process.env.BARISTA_PREFERENCES_PATH ? undefined : 'autoLaunch',

    window: prefs => ({
      width: 320,
      height: 740,
      hideDockIcon: !prefs.get('showInDock'),
    }),

    context: (prefs) => {
      // Exactly what GET /api/status returns, so the popup's signals and its
      // first paint agree by construction.
      const state = baristaState(prefs)

      return {
        ...state,
        durations: DURATIONS,
        batteryThresholds: LOW_BATTERY_THRESHOLDS,
        version: pkg.version,
        // The popup seeds its signals from this rather than waiting a round trip
        // and painting a stale panel first.
        initialState: JSON.stringify(state),
      }
    },

    menu: prefs => buildTrayMenu(trayState(prefs)),

    onStop: () => {
      if (batteryTimer) {
        clearInterval(batteryTimer)
        batteryTimer = undefined
      }
      disableCaffeinate()
      updates?.stop()
    },

    routes: {
      'POST /api/preferences': async (request, prefs) => {
        const patch: Record<string, unknown> | null = await request.json().catch(() => null)
        if (!patch || typeof patch !== 'object' || Array.isArray(patch))
          return Response.json({ error: 'Expected preferences' }, { status: 400 })
        for (const [key, value] of Object.entries(patch)) {
          if (
            !Object.hasOwn(DEFAULT_PREFERENCES, key)
            || typeof value !== typeof DEFAULT_PREFERENCES[key]
            || (key === 'caffeinateDurationMinutes' && !isKnownDuration(value as number))
            || (key === 'lowBatteryThreshold' && !isKnownBatteryThreshold(value as number))
          ) {
            return Response.json({ error: `Invalid preference: ${key}` }, { status: 400 })
          }
          if (appStore && key === 'menuBarGrouping' && value === true)
            return Response.json({ error: 'Icon grouping is available in the GitHub edition' }, { status: 400 })
        }
        for (const [key, value] of Object.entries(patch))
          prefs.set(key, value)
        if (Object.hasOwn(patch, 'allowDisplaySleep'))
          updateActiveDisplaySleep(Boolean(patch.allowDisplaySleep))
        return baristaState(prefs)
      },

      '/api/status': (_request, prefs) => baristaState(prefs),

      /** Icon, animation frames, title, tooltip and menu in one call. */
      '/api/tray': (_request, prefs) => {
        const state = trayState(prefs)

        return {
          // Craft decodes the embedded artwork as native template images.
          icon: trayIcon(state.caffeinated),
          iconFrames: trayIconFrames(state),
          iconIntervalMs: BREWING_FRAME_INTERVAL_MS,
          title: trayTitle(state),
          tooltip: trayTooltip(state),
          menu: buildTrayMenu(state),
        }
      },

      'POST /api/caffeinate/toggle': (_request, prefs) => {
        pauseReason = null
        toggleCaffeinate(prefs.get('caffeinateDurationMinutes'), {
          allowDisplaySleep: prefs.get('allowDisplaySleep'),
        })
        return baristaState(prefs)
      },

      // Picking a duration also starts a session — choosing "4 hours" while
      // asleep is a request to stay awake for four hours, not a bare preference.
      'POST /api/caffeinate/duration': async (request, prefs) => {
        const body = await request.json().catch(() => null)
        const minutes = body?.minutes
        if (typeof minutes !== 'number' || !isKnownDuration(minutes))
          return Response.json({ error: 'Choose one of the offered durations' }, { status: 400 })
        pauseReason = null
        enableCaffeinate(minutes, { allowDisplaySleep: prefs.get('allowDisplaySleep') })
        prefs.set('caffeinateDurationMinutes', minutes)
        return baristaState(prefs)
      },

      'POST /api/caffeinate/extend': async (request, prefs) => {
        const body = await request.json().catch(() => null)
        const minutes = body?.minutes
        if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 480)
          return Response.json({ error: 'Choose a valid extension between 1 and 480 minutes' }, { status: 400 })
        pauseReason = null
        const extended = extendSession(minutes)
        if (!extended)
          enableCaffeinate(minutes, { allowDisplaySleep: prefs.get('allowDisplaySleep') })
        return baristaState(prefs)
      },

      'POST /api/caffeinate/disable': (_request, prefs) => {
        pauseReason = null
        disableCaffeinate()
        return baristaState(prefs)
      },

      'POST /api/native/state': async (request) => {
        const body = await request.json().catch(() => null)
        if (
          typeof body?.menuBar?.initialized !== 'boolean'
          || typeof body?.menuBar?.collapsed !== 'boolean'
          || typeof body?.shortcutRegistered !== 'boolean'
        ) {
          return Response.json({ error: 'Expected native menu bar and shortcut state' }, { status: 400 })
        }
        menuBar = body.menuBar
        shortcutRegistered = body.shortcutRegistered
        if (typeof body.trayAnimating === 'boolean')
          trayAnimating = body.trayAnimating
        if (typeof body.trayFrameCount === 'number' && Number.isFinite(body.trayFrameCount))
          trayFrameCount = body.trayFrameCount
        nativeReady = true
        return { nativeReady, menuBar, menuBarInitialized: menuBar.initialized, shortcutRegistered, trayAnimating, trayFrameCount }
      },

      '/api/updates': () => updates?.status() ?? { supported: false, channel: 'app-store' },
      'POST /api/updates/check': () => {
        if (!updates)
          return Response.json({ error: 'Updates are managed by the Mac App Store' }, { status: 405 })
        // Downloads outlive a WebKit HTTP request. The popup polls progress.
        void updates.check()
        return updates.status()
      },
      'POST /api/updates/install': async () => {
        try {
          if (!updates)
            return Response.json({ error: 'Updates are managed by the Mac App Store' }, { status: 405 })
          await updates.install()
          return { installing: true }
        }
        catch (error) {
          return Response.json({ error: (error as Error).message }, { status: 409 })
        }
      },
    },
  })

  // Grouping is manual; retire the old separator and auto-collapse preferences.
  for (const key of ['isAutoCollapse', 'autoCollapseDelay', 'separatorHidden', 'globalHotkey', 'alwaysHiddenEnabled'])
    app.preferences.delete(key)

  if (appStore)
    app.preferences.set('menuBarGrouping', false)

  if (battery.hasBattery) {
    batteryTimer = setInterval(() => checkBatteryGuard(app.preferences), BATTERY_POLL_MS)
    batteryTimer.unref()
  }

  updates?.start()
  return app
}

if (import.meta.main) {
  const app = await createBaristaApp()
  if (app.preferences.get('caffeinateOnStartup')) {
    enableCaffeinate(app.preferences.get('caffeinateDurationMinutes'), {
      allowDisplaySleep: app.preferences.get('allowDisplaySleep'),
    })
  }

  const shutdown = () => {
    app.stop()
    process.exit(0)
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
  await app.start()
  console.log(`Barista ${pkg.version} — ${app.url}`)
}
