# Waybi's iOS tracking (#1593): Swift adapters around the shared Kotlin core, built as an XCFramework.
core_dir = File.expand_path('../core', __dir__)
xcframework = File.join(__dir__, 'WaybiTrackingCore.xcframework')

# The core is built from its Kotlin sources when the framework is missing or older than any source.
# Needs a JDK (17 or newer) and Gradle 8.14 on the Mac (or set WAYBI_GRADLE to a Gradle binary).
sources = Dir.glob(File.join(core_dir, 'src', 'commonMain', '**', '*.kt')) + [File.join(core_dir, 'build.gradle.kts')]
stale = !File.exist?(xcframework) || sources.any? { |f| File.mtime(f) > File.mtime(xcframework) }
if stale
  gradle = ENV['WAYBI_GRADLE'] || 'gradle'
  Pod::UI.puts "[waybi-tracking] Building WaybiTrackingCore.xcframework with #{gradle}"
  ok = system({ 'JAVA_TOOL_OPTIONS' => ENV['JAVA_TOOL_OPTIONS'].to_s }, gradle, '-p', core_dir, '--console=plain', 'assembleWaybiTrackingCoreReleaseXCFramework')
  raise '[waybi-tracking] Building the Kotlin core failed. Install a JDK 17+ and Gradle 8.14 (brew install openjdk@17 gradle), then run pod install again.' unless ok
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
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.swift'
  s.vendored_frameworks = 'WaybiTrackingCore.xcframework'
  s.frameworks = 'CoreLocation', 'CoreMotion'
  s.libraries = 'sqlite3', 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
