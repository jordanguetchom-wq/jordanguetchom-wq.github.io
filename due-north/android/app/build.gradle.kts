import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The screens are the website in the folder above. They're copied in on every build, so there's only one copy to change.
val copyScreens = tasks.register<Sync>("copyScreens") {
    from(rootDir.parentFile) { include("index.html", "style.css", "js/**", "vendor/*.js", "vendor/LICENSES.txt", "fonts/*.woff2", "icons/icon.svg") }
    into(layout.buildDirectory.dir("screens/web"))
}
tasks.named("preBuild") { dependsOn(copyScreens) }

// The key that signs releases isn't in the repo. Without it, a release gets the same test key as a debug build.
val key = Properties().apply { rootProject.file("key.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }

android {
    namespace = "io.github.jordanguetchomwq.duenorth"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.jordanguetchomwq.duenorth"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("screens"))

    signingConfigs {
        if (!key.isEmpty) create("release") {
            storeFile = rootProject.file(key.getProperty("file"))
            storePassword = key.getProperty("password")
            keyAlias = key.getProperty("alias")
            keyPassword = key.getProperty("password")
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.findByName("release") ?: signingConfigs["debug"] }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions.unitTests.isIncludeAndroidResources = true
}

kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }

// The app itself uses no libraries. These are for the tests.
dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}
