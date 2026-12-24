# Live: what follows the road-trip build (0.1.3)

Live shipped in #1746 (commit be3e116a). That release went out with known limits. This page lists the work that
follows it and the questions still open for the owner. Each piece of work becomes its own PR, linked here.

## Work
- **A still phone stays Live with its screen off.** In Android's Doze (screen off, phone still, after a while), the
  60-second "still here" send (`AlarmManager.setAndAllowWhileIdle`) runs about once every 9 to 15 minutes and the
  network opens only in short windows, so a still phone drops from **Live** to its spot's age. A moving phone isn't
  in Doze, so a drive isn't affected. A fix needs a choice from the owner, since each option has a cost:
  1. **Ask to skip battery optimization** for Waybi (Android's "Don't optimize" setting, the way most location sharing
     apps keep working). Doze then lets the wake and the network through. It costs one more ask in setup, and Google
     Play allows apps to ask for it directly only in narrow cases, so the app would open the setting page instead.
  2. **A wake that Doze lets through** (`setAlarmClock`). It works without asking, but Android shows an alarm clock
     icon in the status bar while one is set, which reads as a real alarm.
  3. **Leave it, and say it plainly.** A still phone shows "Staying put" and its spot's age once Live pauses, and the
     sharer's screen says Live may pause while the phone sleeps. This is the cheapest option and the most transparent
     one, but the circle sees updates only every 10 to 15 minutes.
  Whichever is picked gets an emulator check in CI with the phone forced into Doze
  (`adb shell dumpsys deviceidle force-idle`), counting Live writes over 20 minutes.
- **Battery slows Live** (#1756). Tracking's own battery reading now also says whether Battery Saver is on, and
  `useLiveDriver` passes both to `readLiveState`: slowed at 20%, back at 25%. Android only for now.
- **Your own pin says You** (#1757). Pip keeps a small "You" tag above it until people can add a photo.
- **Clearer words for the four sharing levels**, a copy guide for every app, and two layouts of level pictures to
  choose between (Nova's asks, Dec 23 12:12 to 12:34 AM), judged by Waybi's principles: simple, transparent,
  trustworthy.
- **Live comes back at once after tracking restarts.** Stop clears Live in the core. The driver sends it again at
  its next renewal, which can take up to 4 minutes. The fix: call `setTrackingLive` again right after tracking starts.

## Open for the owner

- **Which Doze option**, from the list above. The Live lane's pick is option 1, since it's how a still phone stays on the
  map without a false alarm icon, with option 3's plain wording until then.

### Carried from #1737
These weren't answered on #1746 and stay open until checked on a real phone.
