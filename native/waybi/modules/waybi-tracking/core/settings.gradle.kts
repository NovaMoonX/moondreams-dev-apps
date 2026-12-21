// Waybi's tracking core: the shared Stationary, Confirming and Moving rules (issue #1591).
// A standalone Kotlin Multiplatform build; the Android and iOS adapters of the waybi-tracking module consume it.
pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositories {
        mavenCentral()
    }
}
rootProject.name = "waybi-tracking-core"
