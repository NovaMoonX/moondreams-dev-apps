# Live: what follows the road-trip build (0.1.3)

Live shipped in #1746 (commit be3e116a). That release went out with known limits. This page lists the work that
follows it and the questions still open for the owner. Each piece of work becomes its own PR, linked here.

## Work
- **A still phone stays Live with its screen off.** In Android's Doze, the 60-second "still here" send runs about
  once every 9 to 15 minutes, so a still phone drops to its spot's age. The fix: Live keeps its own wake while the
  phone is still. It's checked on the CI emulator with the phone forced into Doze
  (`adb shell dumpsys deviceidle force-idle`).
- **Battery slows Live** (#1756). Tracking's own battery reading now also says whether Battery Saver is on, and
  `useLiveDriver` passes both to `readLiveState`: slowed at 20%, back at 25%. Android only for now.
- **Your own pin says You** (#1757). Pip keeps a small "You" tag above it until people can add a photo.
- **Clearer words for the four sharing levels**, a copy guide for every app, and two layouts of level pictures to
  choose between (Nova's asks, Dec 23 12:12 to 12:34 AM), judged by Waybi's principles: simple, transparent,
  trustworthy.
- **Live comes back at once after tracking restarts.** Stop clears Live in the core. The driver sends it again at
  its next renewal, which can take up to 4 minutes. The fix: call `setTrackingLive` again right after tracking starts.

## Open for the owner (carried from #1737)
These weren't answered on #1746 and stay open until checked on a real phone.
