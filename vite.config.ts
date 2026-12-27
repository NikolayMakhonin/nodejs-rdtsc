import { configDefaults, defineConfig } from 'vitest/config'
import { builtinModules } from 'module'

export default defineConfig(({ command }) => ({
  plugins: [
    // The dts plugin works exclusively in builds, while its import would slow down every run of vitest
    command === 'build' &&
      import('vite-plugin-dts').then(({ default: dts }) =>
        dts({
          include: ['src/**/*.ts'],
          exclude: ['**/*.{test,node,browser}.ts', '**/-test/**'],
          // The declarations keep the layout of src, where the types of package.json point: dist/node/index.d.ts, etc.
          // Without it, TypeScript writes them relative to the common folder of all files of tsconfig.json, which also
          // lists the configs of the project root, and they land in dist/src
          compilerOptions: {
            rootDir: 'src',
          },
          staticImport: true,
        }),
      ),
  ],
  build: {
    lib: {
      entry: {
        'common/index': 'src/common/index.ts',
        'node/index': 'src/node/index.ts',
        'browser/index': 'src/browser/index.ts',
      },
    },
    rollupOptions: {
      // Without it, the CommonJS build turns import.meta.url into undefined, and createRequire of the binding throws
      platform: 'node',
      external: [...builtinModules, ...builtinModules.map(o => `node:${o}`)],
      // A cycle of imports must end the build. In a cycle, a module can run before a module that it imports, so a read of
      // that import can throw or give undefined. The bundler only warns about a cycle, and Vite hides this warning. So
      // onLog throws an error instead
      checks: { circularDependency: true },
      onLog: (level, log, defaultHandler) => {
        if (log.code === 'CIRCULAR_DEPENDENCY') {
          throw new Error(log.message)
        }
        defaultHandler(level, log)
      },
      output: [
        {
          format: 'es',
          entryFileNames: '[name].mjs',
        },
        {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          // Without it, the cjs build runs in sloppy mode, while src and its tests run in strict mode
          strict: true,
        },
      ],
    },
    target: 'node22',
    minify: true,
    sourcemap: false,
    // node-gyp builds the binding into build
    outDir: 'dist',
  },
  test: {
    include: ['**/*.{test,node,browser}.{js,ts}'],
    exclude: [
      ...configDefaults.exclude,
      '**/{tmp,temp,-tmp,-temp}/**',
      './*.ts',
    ],
    testTimeout: 10000,
    hookTimeout: 10000,
    // The tests measure time, so test files measuring in parallel processes would slow each other down
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      // The other files of src are the C++ code of the binding, which the coverage cannot parse
      include: ['src/**/*.ts'],
      exclude: ['**/{tmp,temp,-tmp,-temp}/**'],
      clean: true,
      cleanOnRerun: true,
      reportOnFailure: true,
    },
  },
}))
