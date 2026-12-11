import { describe, expect, it } from 'bun:test'
import { evaluateBatteryGuard } from '../src/battery'
import { DEFAULT_PREFERENCES, isKnownBatteryThreshold } from '../src/preferences'

const laptop = {
  hasBattery: true,
  level: 50,
  pluggedIn: false,
  charging: false,
  timeRemainingMinutes: 120,
  state: 'unplugged' as const,
}

const desktop = {
  hasBattery: false,
  level: null,
  pluggedIn: true,
  charging: false,
  timeRemainingMinutes: null,
  state: 'noBattery' as const,
}

describe('battery guard', () => {
  it('validates supported battery thresholds', () => {
    expect(isKnownBatteryThreshold(10)).toBe(true)
    expect(isKnownBatteryThreshold(20)).toBe(true)
    expect(isKnownBatteryThreshold(25)).toBe(false)
  })

  it('never pauses when inactive or on a desktop Mac with no battery', () => {
    expect(evaluateBatteryGuard({ ...laptop, level: 5 }, DEFAULT_PREFERENCES, { active: false, wasPluggedIn: false }).pause).toBe(false)
    expect(evaluateBatteryGuard(desktop, DEFAULT_PREFERENCES, { active: true, wasPluggedIn: true }).pause).toBe(false)
  })

  it('pauses when unplugged and battery drops to or below threshold', () => {
    const decision = evaluateBatteryGuard(
      { ...laptop, level: 20, pluggedIn: false },
      { pauseOnLowBattery: true, lowBatteryThreshold: 20, pauseOnUnplug: false },
      { active: true, wasPluggedIn: false },
    )
    expect(decision.pause).toBe(true)
    expect(decision.reason).toContain('20%')
  })

  it('does not pause for low battery while plugged in on AC power', () => {
    const decision = evaluateBatteryGuard(
      { ...laptop, level: 12, pluggedIn: true, charging: true, state: 'charging' },
      { pauseOnLowBattery: true, lowBatteryThreshold: 20, pauseOnUnplug: false },
      { active: true, wasPluggedIn: true },
    )
    expect(decision.pause).toBe(false)
  })

  it('pauses immediately on AC-to-battery transition when pauseOnUnplug is enabled', () => {
    const decision = evaluateBatteryGuard(
      { ...laptop, level: 85, pluggedIn: false },
      { pauseOnLowBattery: true, lowBatteryThreshold: 20, pauseOnUnplug: true },
      { active: true, wasPluggedIn: true },
    )
    expect(decision.pause).toBe(true)
    expect(decision.reason).toContain('unplugged')
  })

  it('does not pause again if already unplugged when session started', () => {
    const decision = evaluateBatteryGuard(
      { ...laptop, level: 85, pluggedIn: false },
      { pauseOnLowBattery: true, lowBatteryThreshold: 20, pauseOnUnplug: true },
      { active: true, wasPluggedIn: false },
    )
    expect(decision.pause).toBe(false)
  })
})
