import { defineConfig, mergeConfig } from 'vitest/config'
import configBase from './vite.config'

// The tests of `fallow mutation`, which runs them against every mutant: the tests of the project node of
// vite.projects.ts without a duration, because a slow test would repeat its minutes for every mutant, and the other
// excluded tests start exclusively by a command that names them
export default defineConfig(env => {
  const config = mergeConfig(configBase(env), {
    resolve: { conditions: ['node'] },
    test: {
      exclude: ['**/*.{slow,long,stress,perf,manual}.*', 'src/browser/**'],
    },
  })
  return {
    ...config,
    // The include of vite.config.ts takes the tests of every environment, which mergeConfig would add to this one
    test: { ...config.test, include: ['**/*.{test,node}.{js,ts}'] },
  }
})
