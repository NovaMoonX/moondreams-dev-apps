# Live: what follows the road-trip build (0.1.3)

Live shipped in #1746 (commit be3e116a). That release went out with known limits. This page lists the work that
follows it and the questions still open for the owner. Each piece of work becomes its own PR, linked here.

## Work
- **A still phone stays Live with its screen off.** In Android's Doze, the 60-second "still here" send runs about
  once every 9 to 15 minutes, so a still phone drops to its spot's age. The fix: Live keeps its own wake while the
  phone is still. It's checked on the CI emulator with the phone forced into Doze
  (`adb shell dumpsys deviceidle force-idle`).
- **Battery slows Live.** `useLiveDriver` passes no battery reading, so Live never slows for low battery or
  Battery Saver. The fix: read the level and the saver from the phone and pass them to `readLiveState`, which already
  has the rule: slowed at 20%, back at 25%.
- **Live comes back at once after tracking restarts.** Stop clears Live in the core. The driver sends it again at
  its next renewal, which can take up to 4 minutes. The fix: call `setTrackingLive` again right after tracking starts.

## Open for the owner (carried from #1737)
These weren't answered on #1746 and stay open until checked on a real phone.
