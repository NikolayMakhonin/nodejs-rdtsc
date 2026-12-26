import { defineConfig, mergeConfig } from 'vitest/config'
import type { BrowserConfigOptions } from 'vitest/node'
import { playwright } from '@vitest/browser-playwright'
import configBase from './vite.config'

export default defineConfig(env => {
  const config = configBase(env)
  return mergeConfig(
    // A project with `extends: true` concatenates its include with the include of this config,
    // so this config takes no test files, and each project takes exclusively the files of its own include
    { ...config, test: { ...config.test, include: [] } },
    {
      test: {
        projects: [
          {
            extends: true,
            resolve: {
              conditions: ['node'],
            },
            test: {
              name: 'node',
              include: ['**/*.{test,node}.{js,ts}'],
              exclude: [
                '**/*.{long,stress,perf,manual}.{test,node}.{js,ts}',
                'src/browser/**',
              ],
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['node'],
            },
            test: {
              name: 'node-long',
              include: ['**/*.{long,stress}.{test,node}.{js,ts}'],
              exclude: ['src/browser/**'],
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['browser'],
            },
            test: {
              name: 'browser',
              include: ['**/*.{test,browser}.{js,ts}'],
              exclude: [
                '**/*.{long,stress,perf,manual}.{test,browser}.{js,ts}',
                'src/node/**',
              ],
              browser: createBrowserOptionsHeadless(4001),
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['browser'],
            },
            test: {
              name: 'browser-long',
              include: ['**/*.{long,stress}.{test,browser}.{js,ts}'],
              exclude: ['src/node/**'],
              browser: createBrowserOptionsHeadless(4003),
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['browser'],
            },
            test: {
              name: 'browser-perf',
              include: ['**/*.perf.{test,browser}.{js,ts}'],
              exclude: ['src/node/**'],
              browser: createBrowserOptionsHeadless(4004),
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['browser'],
            },
            test: {
              name: 'browser-manual',
              include: ['**/*.manual.{test,browser}.{js,ts}'],
              exclude: ['src/node/**'],
              browser: createBrowserOptionsHeadless(4005),
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['node'],
            },
            test: {
              name: 'node-perf',
              include: ['**/*.perf.{test,node}.{js,ts}'],
              exclude: ['src/browser/**'],
            },
          },
          {
            extends: true,
            resolve: {
              conditions: ['node'],
            },
            test: {
              name: 'node-manual',
              include: ['**/*.manual.{test,node}.{js,ts}'],
              exclude: ['src/browser/**'],
            },
          },
        ],
      },
    },
  )
})

// The headless Chromium, Firefox, and WebKit of Playwright, shared by every headless browser project
function createBrowserOptionsHeadless(port: number): BrowserConfigOptions {
  return {
    enabled: true,
    provider: playwright({
      launchOptions: {
        env: {
          ...process.env,
          // In Windows, Firefox starts in its safe mode if the Shift key is pressed at that moment, for example because
          // someone types meanwhile. The tests then pass, but their run never ends. With this variable, Firefox ignores
          // the key. Other browsers do not read the variable
          MOZ_DISABLE_SAFE_MODE_KEY: '1',
        },
      },
    }),
    headless: true,
    ui: false,
    screenshotDirectory: './tmp/test/screenshots',
    screenshotFailures: false,
    // docs: https://vitest.dev/guide/browser/playwright
    instances: [
      { browser: 'chromium' },
      { browser: 'firefox' },
      { browser: 'webkit' },
    ],
    api: {
      // By default the server can listen only on ::1, the first address of localhost.
      // Firefox can connect to 127.0.0.1 instead, and its page.goto fails
      // with NS_ERROR_CONNECTION_REFUSED
      host: '127.0.0.1',
      port,
    },
  }
}
