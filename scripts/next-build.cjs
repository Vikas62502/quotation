process.env.NEXT_PRIVATE_SKIP_TURBO = "1"

const { spawnSync } = require("child_process")

const result = spawnSync("next", ["build"], {
  stdio: "inherit",
  env: process.env,
  shell: true,
})

process.exit(result.status === null ? 1 : result.status)
