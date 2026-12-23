# Tracking behaviour fixtures

Each JSON file is one scenario the tracking core must handle. They describe behaviour, not code, so the same files can test a separate Kotlin or Swift core if Kotlin Multiplatform is dropped (doc v0.4 §7.3). The build embeds them in the tests, so every target runs them.

```json
{
  "name": "05-walk-starts",
  "description": "What the scenario shows, in plain words.",
  "config": { "stopDwellMs": 120000 },
  "steps": [
    {
      "event": {
        "type": "sample",
        "at": 60,
        "north": 150,
        "accuracy": 10,
        "speed": 1.4
      },
      "note": "150 m out",
      "expect": {
        "mode": "CONFIRMING",
        "commands": [{ "type": "profile", "profile": "BALANCED" }],
        "absent": ["persist"]
      }
    }
  ]
}
```

- **Times** are seconds from the start of the scenario. **Places** are metres `north` and `east` of a fixed origin. A sample's `measuredAt` (seconds) defaults to `at`; `accuracy` defaults to 10 m; `source` is `gps`, `network`, `fused` or `passive`.
- **Events:** `start`, `stop`, `sample`, `activity` (`activity`: still, walking, running, cycling, driving, unknown; `confidence` 0 to 100; `sure`, optional, the platform's own word on whether that confidence is high, as the iPhone sends it), `tick`, `demand` (`until`, seconds; a time in the past means every viewer left), `connectivity` (`online`), `synced` (`count` of points uploaded; leave it out for all of them), `live` (`mode`: off, on, slowed).
- **Commands** as the fixtures name them: `profile` (`profile`, `interval` in seconds), `persist` (`reason`: START, HEARTBEAT, MOVING, STOP, DEMAND; `at`, the point's time), `sync` (`urgency`: BATCHED, SOON, NOW), `freshness` (`status`: NO_FIX, FRESH, STALE), `wake` (`at`, or null), `demand` (`until`, or null when the window ends), `discard` (`reason`: TOO_OLD, INACCURATE, OUT_OF_ORDER, IMPLAUSIBLE_JUMP, NOT_TRACKING), `live` (`at`, the point's time; `moving`; `travel`: WALKING, RUNNING, CYCLING, VEHICLE, or null when no travel sign goes with it).
- **Expectations:** `mode` after the step; `commands` that must appear (matched on the fields given); `absent`, a type or a partial command that must not appear; `exactly`, the full list in order. `config` overrides any `TrackingConfig` value. An unknown key anywhere fails the run, so a typo can't quietly skip a check, and each actual command satisfies at most one expected entry.

Add a fixture whenever a real-phone run shows a case the rules get wrong, named for what happened.
