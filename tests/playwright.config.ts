import { defineConfig } from '@playwright/test'
import { chromiumLaunchOptions } from 'deepspace/testing'

const port = Number(process.env.DEEPSPACE_PORT ?? 5191)
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 35_000,
  use: { baseURL, launchOptions: { ...chromiumLaunchOptions(), executablePath: process.env.CHROMIUM_PATH } },
  webServer: {
    command: `node node_modules/vite/bin/vite.js --bypass-lock --port ${port} --strictPort --host 127.0.0.1`,
    cwd: '..',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
