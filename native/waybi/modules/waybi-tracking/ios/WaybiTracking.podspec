# Waybi's iOS tracking (#1593): Swift adapters around the shared Kotlin core, built as an XCFramework.
core_dir = File.expand_path('../core', __dir__)
xcframework = File.join(__dir__, 'WaybiTrackingCore.xcframework')

# The core is built from its Kotlin sources when the framework is missing or older than any of its inputs.
# Needs a JDK 17 or newer and Gradle 8.14 on the Mac. The JDK is the app's .tools/jdk when there (put there on EAS by
# scripts/easPreInstall.sh), else JAVA_HOME; Gradle is WAYBI_GRADLE when set, else .tools/; then the usual places,
# Homebrew's included.
app_tools = File.expand_path('../../../.tools', __dir__)
inputs = Dir.glob(File.join(core_dir, 'src', 'commonMain', '**', '*.kt')) +
         %w[build.gradle.kts settings.gradle.kts gradle.properties].map { |f| File.join(core_dir, f) }.select { |f| File.exist?(f) }
stale = !File.exist?(xcframework) || inputs.any? { |f| File.mtime(f) > File.mtime(xcframework) }

waybi_java_home = lambda do
  # .tools/jdk first: the EAS hook checked it is 17 to 21, while the machine's JAVA_HOME may be any version.
  return File.join(app_tools, 'jdk') if File.exist?(File.join(app_tools, 'jdk', 'bin', 'java'))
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
  candidates = [File.join(app_tools, 'gradle', 'bin', 'gradle')] + ENV['PATH'].to_s.split(File::PATH_SEPARATOR).map { |d| File.join(d, 'gradle') } +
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
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # No Firebase dependency: uploads reach the Firebase SDK that React Native Firebase links into the app at run time
  # (FirebaseBridge.swift), since linking it here too breaks React Native Firebase's own pods under Swift Package Manager.

  s.source_files = '*.swift'
  s.vendored_frameworks = 'WaybiTrackingCore.xcframework'
  s.frameworks = 'CoreLocation', 'CoreMotion', 'UserNotifications'
  s.libraries = 'sqlite3', 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
