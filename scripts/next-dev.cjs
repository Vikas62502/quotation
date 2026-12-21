process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, "--max-old-space-size=4096"]
  .filter(Boolean)
  .join(" ")

const { spawn } = require("child_process")

const nextBin = require.resolve("next/dist/bin/next")
const child = spawn(process.execPath, [nextBin, "dev", "--turbo", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: process.env,
})

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code === null ? 1 : code)
})
