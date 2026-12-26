import ts from 'typescript-eslint'
import config from './eslint.config.mjs'

// The config of ESLint in WebStorm: eslint.config.mjs without the rules that need type information. For those rules
// ESLint builds the TypeScript program of tsconfig.json and keeps it in the memory of its process in the IDE.
// The commit hook runs eslint.config.mjs, so it still reports what those rules find
export default [
  ...config,
  {
    ...ts.configs.disableTypeChecked,
    files: ['**/*.ts'],
  },
]
