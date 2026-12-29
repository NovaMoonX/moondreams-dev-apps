Pod::Spec.new do |s|
  s.name           = 'WaybiPicture'
  s.version        = '0.1.0'
  s.summary        = "A picture of Waybi's own screen"
  s.description    = "A picture of Waybi's own screen, for a problem report."
  s.license        = 'UNLICENSED'
  s.author         = 'Moondreams Dev'
  s.homepage       = 'https://github.com/NovaMoonX/moondreams-dev-apps'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/NovaMoonX/moondreams-dev-apps.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
