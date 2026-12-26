import js from '@eslint/js'
import ts from 'typescript-eslint'
import jsoncPlugin from 'eslint-plugin-jsonc'
import globals from 'globals'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import { includeIgnoreFile } from '@eslint/compat'
import * as path from 'path'
import { fileURLToPath } from 'url'
import newConfig from './eslint.config.new.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default ts.config([
  // ESLint reads no .gitignore by itself, and the files that git ignores are no code of the project
  includeIgnoreFile(path.resolve(__dirname, '.gitignore')),
  // The files that ESLint skips beyond those of .gitignore, such as temporary folders inside src
  includeIgnoreFile(path.resolve(__dirname, 'eslintignore')),

  js.configs.recommended,
  prettierRecommended,

  ...jsoncPlugin.configs['flat/base'],

  {
    languageOptions: {
      // The code of the project runs in browsers and in Node.js.
      // With their globals, no-global-assign rejects an assignment to one of them, such as document = null.
      // In JavaScript files, no-undef accepts a read of them
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },

    rules: {
      // The eslint --fix of lint-staged in package.json formats the staged files at a commit.
      // So a formatting difference needs no error to stay out of the commits
      'prettier/prettier': 'warn',
      // typescript-eslint turns this rule on for TypeScript files alone, as an error.
      // A let that is never assigned again tells the reader that the value changes
      'prefer-const': 'error',
    },
  },

  {
    files: ['**/*.ts'],
    extends: ts.configs.recommended,
  },

  ...newConfig,
])
