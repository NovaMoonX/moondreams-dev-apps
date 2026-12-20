require 'json'
# Waybi's iOS tracking (#1593): Swift adapters around the shared Kotlin core, built as an XCFramework.
core_dir = File.expand_path('../core', __dir__)
# Uploads use the Firebase SDK that React Native Firebase brings in (through Swift Package Manager), at its version.
rnfb_app = File.dirname(IO.popen(['node', '--print', "require.resolve('@react-native-firebase/app/package.json')"], chdir: __dir__, &:read).strip)
require File.join(rnfb_app, 'firebase_spm')
firebase_sdk_version = JSON.parse(File.read(File.join(rnfb_app, 'package.json')))['sdkVersions']['ios']['firebase']
xcframework = File.join(__dir__, 'WaybiTrackingCore.xcframework')

# The core is built from its Kotlin sources when the framework is missing or older than any of its inputs.
# Needs a JDK 17 or newer and Gradle 8.14 on the Mac. WAYBI_GRADLE can point at a Gradle binary and JAVA_HOME
# at a JDK; otherwise both are looked for in the usual places, Homebrew's included.
inputs = Dir.glob(File.join(core_dir, 'src', 'commonMain', '**', '*.kt')) +
         %w[build.gradle.kts settings.gradle.kts gradle.properties].map { |f| File.join(core_dir, f) }.select { |f| File.exist?(f) }
stale = !File.exist?(xcframework) || inputs.any? { |f| File.mtime(f) > File.mtime(xcframework) }

waybi_java_home = lambda do
  return ENV['JAVA_HOME'] if ENV['JAVA_HOME'] && File.exist?(File.join(ENV['JAVA_HOME'], 'bin', 'java'))
  if File.executable?('/usr/libexec/java_home')
    home = `/usr/libexec/java_home -v 17+ 2>/dev/null`.strip
    return home if $?.success? && !home.empty?
  end
  # Homebrew's openjdk is keg-only, so java_home doesn't list it.
  %w[/opt/homebrew/opt /usr/local/opt].product(%w[openjdk@17 openjdk@21 openjdk]).each do |prefix, keg|
    home = File.join(prefix, keg, 'libexec', 'openjdk.jdk', 'Contents', 'Home')
    return home if File.exist?(File.join(home, 'bin', 'java'))
  end
  nil
end

waybi_gradle = lambda do
  return ENV['WAYBI_GRADLE'] if ENV['WAYBI_GRADLE']
  candidates = ENV['PATH'].to_s.split(File::PATH_SEPARATOR).map { |d| File.join(d, 'gradle') } +
               %w[/opt/homebrew/opt/gradle@8/bin/gradle /usr/local/opt/gradle@8/bin/gradle /opt/homebrew/bin/gradle /usr/local/bin/gradle]
  candidates.find { |g| File.executable?(g) }
end

if stale
  java_home = waybi_java_home.call
  gradle = waybi_gradle.call
  help = 'Install a JDK 17+ and Gradle 8.14 (for example brew install openjdk@17 gradle@8), or set JAVA_HOME and ' \
         'WAYBI_GRADLE, then run pod install again.'
  raise "[waybi-tracking] No JDK 17 or newer found. #{help}" unless java_home
  raise "[waybi-tracking] No Gradle found. #{help}" unless gradle
  env = { 'JAVA_HOME' => java_home }
  version = IO.popen(env, [gradle, '--version'], err: File::NULL, &:read).to_s[/Gradle (\d+)\./, 1].to_i
  Pod::UI.warn "[waybi-tracking] #{gradle} is Gradle #{version}; the core is tested with Gradle 8.14." if version != 8
  Pod::UI.puts "[waybi-tracking] Building WaybiTrackingCore.xcframework with #{gradle}"
  ok = system(env, gradle, '-p', core_dir, '--console=plain', 'assembleWaybiTrackingCoreReleaseXCFramework')
  raise "[waybi-tracking] Building the Kotlin core failed. #{help}" unless ok
  built = File.join(core_dir, 'build', 'XCFrameworks', 'release', 'WaybiTrackingCore.xcframework')
  FileUtils.rm_rf(xcframework)
  FileUtils.cp_r(built, xcframework)
end

Pod::Spec.new do |s|
  s.name           = 'WaybiTracking'
  s.version        = '0.1.0'
  s.summary        = "Waybi's background location tracking"
  s.description    = "Waybi's background location tracking: the shared Kotlin core with Core Location adapters."
  s.license        = 'UNLICENSED'
  s.author         = 'Moondreams Dev'
  s.homepage       = 'https://github.com/NovaMoonX/moondreams-dev-apps'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/NovaMoonX/moondreams-dev-apps.git' }
  # Dynamic, like React Native Firebase's pods: the app uses dynamic frameworks so Firebase is linked once.
  s.static_framework = false

  s.dependency 'ExpoModulesCore'
  s.dependency 'RNFBApp'
  firebase_dependency(s, firebase_sdk_version, ['FirebaseAuth', 'FirebaseDatabase'], ['Firebase/Auth', 'Firebase/Database'])

  s.source_files = '*.swift'
  s.vendored_frameworks = 'WaybiTrackingCore.xcframework'
  s.frameworks = 'CoreLocation', 'CoreMotion'
  s.libraries = 'sqlite3', 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
