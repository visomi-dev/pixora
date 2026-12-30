plugins {
    // The Android build intentionally pins AGP 9.4.0.
    //noinspection AndroidGradlePluginVersion
    id("com.android.application") version "9.4.0"
    id("org.jlleitschuh.gradle.ktlint") version "15.0.1"
}

val sdlDirectory = providers.environmentVariable("PIXORA_ANDROID_SDL")
val nativeOutput = layout.projectDirectory.dir("../../../dist/apps/native")

layout.buildDirectory.set(layout.projectDirectory.dir("../../../dist/odin/android-gradle"))

android {
    namespace = "dev.visomi.pixora.android"
    compileSdk {
        version = release(37) { minorApiLevel = 0 }
    }
    buildToolsVersion = "37.0.0"
    ndkVersion = "27.3.13750724"

    defaultConfig {
        minSdk = 29
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }

    flavorDimensions += "game"
    productFlavors {
        create("harbor") {
            dimension = "game"
            applicationId = "dev.visomi.pixora.harbor"
            manifestPlaceholders["gameLabel"] = "Lantern Harbor"
            manifestPlaceholders["gameOrientation"] = "portrait"
        }
        create("workbench") {
            dimension = "game"
            applicationId = "dev.visomi.pixora.workbench"
            manifestPlaceholders["gameLabel"] = "Pixora Workbench"
            manifestPlaceholders["gameOrientation"] = "landscape"
        }
    }
    sourceSets {
        getByName("harbor").jniLibs.directories.add(nativeOutput.dir("lantern-harbor-android").asFile.path)
        getByName("workbench").jniLibs.directories.add(nativeOutput.dir("workbench-android").asFile.path)
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        jniLibs.useLegacyPackaging = false
    }

    lint {
        warningsAsErrors = true
    }
}

androidComponents {
    beforeVariants(selector().withBuildType("release")) {
        it.enable = false
    }
}

kotlin {
    compilerOptions {
        allWarningsAsErrors.set(true)
    }
}

ktlint {
    version.set("1.8.0")
}

dependencies {
    compileOnly("androidx.annotation:annotation-jvm:1.11.0")
    implementation(files(sdlDirectory.map { "$it/SDL3.aar" }))
}
