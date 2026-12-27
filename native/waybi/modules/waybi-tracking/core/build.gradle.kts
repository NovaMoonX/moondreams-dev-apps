import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.plugin.mpp.apple.XCFramework

plugins {
    kotlin("multiplatform") version "2.2.20"
    kotlin("plugin.serialization") version "2.2.20"
}

group = "dev.moondreams.waybi"
version = "0.1.0"

kotlin {
    // Android consumes the JVM build: the core uses no Android API, so it needs no Android Gradle plugin.
    // Bytecode for Java 17, what React Native's Android build uses, from whichever JDK runs Gradle.
    jvm {
        compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
    }
    val xcf = XCFramework("WaybiTrackingCore")
    listOf(iosArm64(), iosSimulatorArm64(), iosX64()).forEach {
        it.binaries.framework {
            baseName = "WaybiTrackingCore"
            isStatic = true
            xcf.add(this)
        }
    }
    sourceSets {
        commonMain.dependencies {
            implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
        }
        commonTest {
            kotlin.srcDir(layout.buildDirectory.dir("generated/fixtures"))
            dependencies {
                implementation(kotlin("test"))
            }
        }
    }
}

// The JSON fixtures in fixtures/ are written into a Kotlin file so every target, the iOS ones included, runs them without file access.
val embedFixtures by tasks.registering {
    val src = layout.projectDirectory.dir("fixtures")
    val out = layout.buildDirectory.file("generated/fixtures/dev/moondreams/waybi/tracking/EmbeddedFixtures.kt")
    // The app's table of cases for waiting level changes and breaks (#1832), run by WaitingChoiceTest too.
    val pending = layout.projectDirectory.file("../../../src/data/pendingCases.json")
    inputs.dir(src)
    inputs.file(pending)
    outputs.file(out)
    doLast {
        val files = src.asFile.listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
        // Ordinary string literals, escaped character by character, so no fixture text can break the file.
        fun literal(text: String) = buildString {
            append('"')
            for (c in text) when (c) {
                '\\' -> append("\\\\")
                '"' -> append("\\\"")
                '$' -> append("\\$")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> append(c)
            }
            append('"')
        }
        val body = files.joinToString(",\n") { f -> "    ${literal(f.nameWithoutExtension)} to ${literal(f.readText())}" }
        out.get().asFile.apply {
            parentFile.mkdirs()
            writeText("package dev.moondreams.waybi.tracking\n\n// Generated from fixtures/*.json by the embedFixtures task. Do not edit.\ninternal val embeddedFixtures: List<Pair<String, String>> = listOf(\n$body\n)\n\ninternal val embeddedPendingCases: String = ${literal(pending.asFile.readText())}\n")
        }
    }
}
tasks.matching { it.name.startsWith("compileTestKotlin") || (it.name.startsWith("compile") && it.name.contains("Test")) }.configureEach {
    dependsOn(embedFixtures)
}

tasks.withType<JavaCompile>().configureEach { options.release.set(17) }
