#!/usr/bin/env bash
# CI builds only, after expo prebuild: the Expo dev menu never opens or floats by itself. By default it opens at launch
# once the bundle has loaded, which can land seconds into a flow, over whatever screen it reached (#1716: over the
# Places tab, so "Add a place" was hidden), and its floating gear sits over the app in every screenshot. These are the
# dev menu's own manifest settings (expo-dev-menu DevMenuPreferences); people's builds never have the dev menu at all.
set -euo pipefail
manifest=android/app/src/main/AndroidManifest.xml
[ -f "$manifest" ] || { echo "::error::$manifest is missing; run expo prebuild first."; exit 1; }
for entry in EXDevMenuShowsAtLaunch:false EXDevMenuIsOnboardingFinished:true EXDevMenuShowFloatingActionButton:false; do
  key="${entry%%:*}"; value="${entry#*:}"
  grep -q "android:name=\"$key\"" "$manifest" && continue
  KEY="$key" VALUE="$value" perl -0pi -e 's|(<application\b[^>]*>)|$1\n    <meta-data android:name="$ENV{KEY}" android:value="$ENV{VALUE}"/>|s' "$manifest"
done
grep -c 'EXDevMenu' "$manifest" | grep -qx 3 || { echo "::error::Couldn't set the dev menu's settings in $manifest."; exit 1; }
echo "Dev menu: doesn't open at launch, no floating button (CI build)."
