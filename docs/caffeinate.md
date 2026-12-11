# Keep awake

Left-click Barista’s cup or press **⌘⇧C** to start or stop a session. Right-click
for durations, session extension, display sleep mode and Preferences. While keep-awake
is active, the filled cup’s steam gently animates natively in the menu bar; hover
over it for the remaining time, or enable **Show timer in menu bar** to display a
compact countdown beside the cup.

## Durations and extending

Choose **5m, 15m, 30m, 1h, 2h, 4h, 8h or ∞** in Preferences. Common durations
also appear directly in the native menu, with the rest under **More durations**.
Choosing a duration starts a session or replaces the running session’s timer.

When a timed session is active, you can add **+15m** or **+1h** from either the
popup or the right-click menu without dropping your macOS power assertions.

**∞** has no expiry timer. It stays active until you turn it off, quit Barista,
hit a battery protection limit or end the login session. Enable **Start awake**
and **Open at login** to start again automatically after signing in, using the
saved duration.

## Display sleep and battery protection

Enable **Allow display to sleep** to keep your Mac, downloads, builds and servers
awake while letting the display dim and sleep normally.

On MacBooks, **Pause on low battery** (default 20%, configurable between 10%,
15%, 20% and 30%) and **Pause when unplugged** automatically release keep-awake
assertions when running on battery so Barista never drains your laptop overnight.

## Native power assertions

Barista uses stx’s desktop power API, backed by macOS IOKit assertions. By default
it holds display-idle and system-idle sleep assertions plus a user-active
assertion; enabling **Allow display to sleep** releases only the display-idle
assertion. Turn Off, battery protection and process exit release all assertions.
Timed sessions release them when their duration expires.

These assertions control idle sleep. They do not promise to override manual
sleep, lid-close behavior, shutdown or macOS power and battery protections.

## Verification

The native E2E suite checks the packaged app against `pmset -g assertions`,
verifies native tray steam animation, tests live display-sleep assertion swaps
and session extensions, replaces timed and indefinite sessions, and verifies
release on Turn Off and shutdown. The installed app includes its own native runtime.
