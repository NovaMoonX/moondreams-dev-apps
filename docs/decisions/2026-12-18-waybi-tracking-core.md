# Waybi's tracking core: Kotlin Multiplatform, for now

## The question

Waybi's background tracking has to run without JavaScript, on Android and iOS, and both must follow the same rules: when the phone is still, when it is moving, how hard to work when someone is looking (doc v0.4 §7). Write those rules once in Kotlin Multiplatform, or twice, in Kotlin and in Swift? The owner chose to try Kotlin Multiplatform first and fall back to two native cores if it is painful (Dec 18, [#1591](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1591)).

## What we considered

- **Kotlin Multiplatform.** One copy of the rules, compiled to a JVM library for Android and an XCFramework for iOS. Costs: a Gradle build beside Expo's, Kotlin/Native compile times on the Mac, and Swift seeing Kotlin types through a generated header.
- **Two native cores.** No cross-language build, each side idiomatic. Costs: every rule written and kept twice, with only the fixtures keeping them in step.
- **Rust.** Not justified without a demonstrated need (doc v0.4 §7.1).

## What we chose

Kotlin Multiplatform, as a standalone Gradle build in `native/waybi/modules/waybi-tracking/core/`, with these limits:

- **No Android Gradle plugin.** The core uses no Android API. Its own build stays plain Kotlin (buildable where Google's Maven host is out of reach), and the Android module compiles the same `commonMain` sources in with the app's Kotlin and the serialization plugin ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592)), so there is no second build to link.
- **No platform API in `commonMain`**, and only one dependency (kotlinx.serialization, so adapters can save the state).
- **The fixtures are JSON, not Kotlin**, so a Swift core could run the same files if we fall back.

## Why, and what would change it

Measured so far, on a Linux cloud machine: the core is about 600 lines, a clean build and all tests (23 scenarios, plus long simulated runs) take a few seconds on the JVM, and the JVM library is under 100 KB.

Not measured yet, and the reasons this could still flip to two native cores:

- **iOS:** on GitHub's Mac, building the XCFramework from clean takes about 5 minutes, most of it downloading the Kotlin/Native toolchain once; later builds reuse it. The Swift adapter talks to the core through `JsonEngine`, a text-only door, so the generated API's awkward parts (no default arguments, Kotlin's own number and list types) never reach Swift ([#1593](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1593)). How it runs on an iPhone is still to be seen.
- **Android:** compiling the core inside the Expo module worked without friction in CI ([#1592](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1592)); how it runs on the phones is still to be seen.
- **Real phones:** whether battery and freshness on the OnePlus 12 and Galaxy Fold 8 are good enough with these rules ([#1595](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1595)).

This record is updated with those numbers as each lands, and states then whether Kotlin Multiplatform stays.
