const { spawnSync } = require("child_process")
const fs = require("fs")
const path = require("path")

const root = path.resolve(__dirname, "..")
const isWin = process.platform === "win32"

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    env: process.env,
    stdio: "inherit",
    shell: Boolean(options.shell),
  })
  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status === null ? 1 : result.status)
}

function javaBin(home) {
  return path.join(home, "bin", isWin ? "java.exe" : "java")
}

function javaMajor(home) {
  if (!home || !fs.existsSync(javaBin(home))) return 0
  const result = spawnSync(javaBin(home), ["-version"], { encoding: "utf8" })
  const text = `${result.stdout || ""}\n${result.stderr || ""}`
  const match = text.match(/version "(?:1\.)?(\d+)/)
  return match ? Number(match[1]) : 0
}

function jdkHomes() {
  const homes = []
  const roots = [
    path.join(process.env.USERPROFILE || process.env.HOME || "", ".jdks"),
    "C:\\Program Files\\Eclipse Adoptium",
    "C:\\Program Files\\Java",
    "C:\\Program Files\\Microsoft",
    "C:\\Program Files\\Android\\Android Studio\\jbr",
  ]
  if (process.env.JAVA_HOME) homes.push(process.env.JAVA_HOME)
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue
    if (fs.existsSync(javaBin(root))) homes.push(root)
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const dir = path.join(root, entry.name)
      if (fs.existsSync(javaBin(dir))) homes.push(dir)
    }
  }
  return homes
}

function ensureJava() {
  // Gradle 8.14 runs on Java 17–24. Android Studio's bundled JDK 25
  // (class file major version 69) makes the build script fail.
  const compatible = jdkHomes().filter((home) => {
    const major = javaMajor(home)
    return major >= 17 && major <= 24
  })
  compatible.sort((a, b) => {
    const score = (home) => {
      const major = javaMajor(home)
      if (major === 21) return 0
      if (major === 17) return 1
      return 2
    }
    return score(a) - score(b)
  })
  const home = compatible[0]
  if (!home) {
    console.error("Gradle 8.14 needs JDK 17 or 21. Android Studio's Java 25 is too new for this build.")
    process.exit(1)
  }
  process.env.JAVA_HOME = home
  process.env.PATH = `${path.join(home, "bin")}${path.delimiter}${process.env.PATH || ""}`
  console.log(`Using Java ${javaMajor(home)}: ${home}`)
  const ipv4 = "-Djava.net.preferIPv4Stack=true"
  if (!String(process.env.JAVA_TOOL_OPTIONS || "").includes("preferIPv4Stack")) {
    process.env.JAVA_TOOL_OPTIONS = process.env.JAVA_TOOL_OPTIONS
      ? `${process.env.JAVA_TOOL_OPTIONS} ${ipv4}`
      : ipv4
  }
}

function ensureAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk"),
  ].filter(Boolean)
  const sdk = candidates.find((dir) => fs.existsSync(path.join(dir, "platforms")))
  if (!sdk) {
    console.error("Android SDK was not found. Install Android Studio, then run this again.")
    process.exit(1)
  }
  process.env.ANDROID_HOME = sdk
  process.env.ANDROID_SDK_ROOT = sdk
  const props = path.join(root, "android", "local.properties")
  const line = `sdk.dir=${sdk.replace(/\\/g, "\\\\")}`
  const current = fs.existsSync(props) ? fs.readFileSync(props, "utf8") : ""
  if (!current.includes("sdk.dir=")) {
    fs.writeFileSync(props, `${current}${line}\n`)
  }
  console.log(`Using Android SDK: ${sdk}`)
}

ensureJava()
ensureAndroidSdk()

const liveUrl = (process.env.CAPACITOR_LIVE_URL || "").trim()
const bundled = !liveUrl
if (bundled) {
  process.env.CAPACITOR_BUNDLE = "1"
  delete process.env.CAPACITOR_LIVE_URL
  // .env.local points the website at localhost. The installed app must call the live API.
  process.env.NEXT_PUBLIC_API_URL = "https://api.inventory.chairbordsolar.com/api"
  process.env.NEXT_PUBLIC_USE_API = "true"
  console.log("Building the app UI into the APK")
  console.log(`API: ${process.env.NEXT_PUBLIC_API_URL}`)
  process.env.NEXT_PRIVATE_SKIP_TURBO = "1"
  run(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "build"])
  const exportIndex = path.join(root, "out", "index.html")
  if (!fs.existsSync(exportIndex)) {
    console.error(`ERROR: Static export did not produce ${exportIndex}`)
    process.exit(1)
  }
} else {
  process.env.CAPACITOR_LIVE_URL = liveUrl
  console.log(`Capacitor WebView URL: ${liveUrl}`)
}

const capCli = path.join(root, "node_modules", "@capacitor", "cli", "bin", "capacitor")
run(process.execPath, [capCli, "sync", "android"])

function copyRegularFiles(fromDir, toDir) {
  fs.mkdirSync(toDir, { recursive: true })
  for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
    const from = path.join(fromDir, entry.name)
    const to = path.join(toDir, entry.name)
    if (entry.isDirectory()) {
      copyRegularFiles(from, to)
      continue
    }
    // Read the bytes so OneDrive placeholders become normal files Gradle can package.
    fs.writeFileSync(to, fs.readFileSync(from))
  }
}

if (process.env.LOCALAPPDATA) {
  const assetsSrc = path.join(root, "android", "app", "src", "main", "assets")
  const assetsDest = path.join(process.env.LOCALAPPDATA, "solar-quotation-android-assets")
  fs.rmSync(assetsDest, { recursive: true, force: true })
  copyRegularFiles(assetsSrc, assetsDest)
  console.log(`Copied app assets to ${assetsDest}`)
}

function localGradle() {
  const home = process.env.USERPROFILE || process.env.HOME
  if (!home) return null
  const distRoot = path.join(home, ".gradle", "wrapper", "dists", "gradle-8.14.3-all")
  if (!fs.existsSync(distRoot)) return null
  for (const hash of fs.readdirSync(distRoot)) {
    const bin = path.join(distRoot, hash, "gradle-8.14.3", "bin", isWin ? "gradle.bat" : "gradle")
    if (fs.existsSync(bin)) return bin
  }
  return null
}

const androidDir = path.join(root, "android")
// The wrapper re-downloads Gradle when java.exe cannot reach services.gradle.org.
// Use the copy already unpacked in the Gradle cache when it is present.
const gradle = localGradle() || path.join(androidDir, isWin ? "gradlew.bat" : "gradlew")
console.log(`Using Gradle: ${gradle}`)
run(gradle, ["assembleDebug", "--no-daemon"], {
  cwd: androidDir,
  shell: isWin,
})

function debugApkPath() {
  const candidates = []
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, "solar-quotation-android-build", "app", "outputs", "apk", "debug", "app-debug.apk"))
  }
  candidates.push(path.join(root, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk"))
  return candidates
    .filter((file) => fs.existsSync(file))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
}

const src = debugApkPath()
if (!src) {
  console.error("ERROR: Gradle did not produce app-debug.apk")
  process.exit(1)
}

const outDir = path.join(root, "apk")
fs.mkdirSync(outDir, { recursive: true })
const out = path.join(outDir, "solar-quotation-debug.apk")
fs.copyFileSync(src, out)
console.log("")
console.log("APK ready:")
console.log(`  ${out}`)
console.log("")
