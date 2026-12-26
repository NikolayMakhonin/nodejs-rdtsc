import js from '@eslint/js'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import sonarjs from 'eslint-plugin-sonarjs'
import ts from 'typescript-eslint'

// The rules that the whole project moves to: they apply to the polished modules listed in FILES,
// while old code keeps the rules of eslint.config.mjs.
// When no old code remains, these rules move to eslint.config.mjs and this file goes away

// The files of every polished module, such as 'src/types.*'
const FILES = []
// The tests, and the data and helpers of tests in -test folders
const TEST_FILES = ['**/*.{test,node,browser}.ts', '**/-test/**/*.ts']

// ESLint refuses a block with an empty list of files, so the config holds no block while FILES is empty
export default FILES.length === 0
  ? []
  : ts.config(
      {
        files: FILES,
        extends: [
          js.configs.all,
          ...ts.configs.strictTypeChecked,
          ...ts.configs.stylisticTypeChecked,
          prettierRecommended,
        ].map(toWarnLevel),
        plugins: { sonarjs },
        languageOptions: {
          parserOptions: {
            // The rules that need type information get it from this config
            project: './tsconfig.json',
            tsconfigRootDir: import.meta.dirname,
          },
        },
        rules: {
          ...allSonarRules(),

          // Set to enforce the rules of the project: id-length those of names in
          // ai/project/base/docs/rules/common/naming.md, the others those of code in
          // ai/project/base/docs/rules/code/TypeScript/rules/lib.md
          'func-style': ['warn', 'declaration'],
          'id-length': [
            'warn',
            {
              exceptions: ['i', 'j', 'k', 'o', 'a', 'b', 'x', 'y', '_'],
              properties: 'never',
            },
          ],
          eqeqeq: ['warn', 'always', { null: 'ignore' }],
          'no-restricted-properties': [
            'warn',
            {
              object: 'Object',
              property: 'assign',
              message:
                'Use the spread or assignments. TypeScript does not check the properties that Object.assign writes',
            },
          ],

          // Configured so that they allow what the code rules of the project allow
          camelcase: ['warn', { properties: 'never' }],
          'capitalized-comments': [
            'warn',
            'always',
            {
              ignoreConsecutiveComments: true,
              ignorePattern:
                'fallow-ignore|noinspection|docs:|from:|see:|benchmark:|console\\.',
            },
          ],
          'max-lines-per-function': [
            'warn',
            { skipBlankLines: true, skipComments: true },
          ],
          'no-duplicate-imports': ['warn', { allowSeparateTypeImports: true }],
          'no-implicit-coercion': ['warn', { boolean: false }],
          // Replaced by the version of typescript-eslint, which exempts the numbers of an enum: their names tell
          // already what a constant per number would tell
          'no-magic-numbers': 'off',
          '@typescript-eslint/no-magic-numbers': [
            'warn',
            { ignore: [-1, 0, 1], ignoreEnums: true },
          ],
          'no-void': ['warn', { allowAsStatement: true }],
          'prefer-destructuring': [
            'warn',
            {
              VariableDeclarator: { array: false, object: true },
              AssignmentExpression: { array: false, object: false },
            },
          ],
          '@typescript-eslint/no-confusing-void-expression': [
            'warn',
            { ignoreArrowShorthand: true },
          ],
          '@typescript-eslint/restrict-template-expressions': [
            'warn',
            { allowBoolean: true, allowNullish: true, allowNumber: true },
          ],
          // A loop that ends in its middle, such as the one of calcPerformance, which checks its end after a call,
          // reads best as while (true) with a break there, and nobody writes this literal by mistake
          '@typescript-eslint/no-unnecessary-condition': [
            'warn',
            { allowConstantLoopConditions: 'only-allowed-literals' },
          ],

          // Off because the code rules of the project prescribe what they reject
          // ai/project/base/docs/rules/code/TypeScript/rules/lib.md declares a class interface with interface and every
          // other type with type, while this rule asks for one of the two everywhere
          '@typescript-eslint/consistent-type-definitions': 'off',
          'no-console': 'off',
          'no-eq-null': 'off',
          'no-nested-ternary': 'off',
          'no-plusplus': 'off',
          'no-use-before-define': 'off',
          'no-warning-comments': 'off',
          'prefer-object-has-own': 'off',
          '@typescript-eslint/prefer-for-of': 'off',
          'sonarjs/bool-param-default': 'off',
          'sonarjs/fixme-tag': 'off',
          'sonarjs/no-nested-conditional': 'off',
          'sonarjs/no-undefined-assignment': 'off',
          'sonarjs/no-wildcard-import': 'off',
          'sonarjs/todo-tag': 'off',
          'sonarjs/void-use': 'off',

          // Off because following them clutters the code: forced order, forced shape, more nesting,
          // or data formats that the project has on purpose
          'init-declarations': 'off',
          'max-statements': 'off',
          'no-bitwise': 'off',
          'no-continue': 'off',
          'no-inline-comments': 'off',
          'no-ternary': 'off',
          'no-undefined': 'off',
          'no-underscore-dangle': 'off',
          'one-var': 'off',
          'sort-imports': 'off',
          'sort-keys': 'off',
          'sort-vars': 'off',
          'sonarjs/elseif-without-else': 'off',
          'sonarjs/file-header': 'off',
          'sonarjs/max-union-size': 'off',
          'sonarjs/pseudo-random': 'off',
          'sonarjs/shorthand-property-grouping': 'off',
          'sonarjs/too-many-break-or-continue-in-loop': 'off',

          // Off because tsc reports the same
          '@typescript-eslint/no-unused-vars': 'off',
          'sonarjs/no-reference-error': 'off',
          'sonarjs/no-unused-function-argument': 'off',
          'sonarjs/no-unused-vars': 'off',
          'sonarjs/unused-import': 'off',

          // Replaces sonarjs/cyclomatic-complexity with the same limit, because that rule prints its message as long JSON
          complexity: ['warn', 10],
          'sonarjs/cyclomatic-complexity': 'off',

          // Off because the code rejects NaN together with a number outside a bound by a negated comparison, such as
          // !(value <= MAX_NUMBER), while the form that the rule asks for, value > MAX_NUMBER, lets NaN pass
          'sonarjs/no-inverted-boolean-check': 'off',

          // Off because other rules of this config report the same: camelcase, max-lines,
          // max-lines-per-function, no-deprecated, prefer-regexp-exec, prettier
          'sonarjs/class-name': 'off',
          'sonarjs/deprecation': 'off',
          'sonarjs/function-name': 'off',
          'sonarjs/max-lines': 'off',
          'sonarjs/max-lines-per-function': 'off',
          'sonarjs/no-tab': 'off',
          'sonarjs/prefer-regexp-exec': 'off',
          'sonarjs/variable-name': 'off',
        },
      },
      {
        files: FILES.flatMap(o => TEST_FILES.map(testFiles => [o, testFiles])),
        rules: {
          // A test lists its cases with their expected values in full, so its length counts its cases, not complexity,
          // and a repeated expected value reads better in place than as a constant
          'max-lines': 'off',
          'sonarjs/no-duplicate-string': 'off',
          'max-lines-per-function': 'off',
          '@typescript-eslint/no-magic-numbers': 'off',
          '@typescript-eslint/no-empty-function': 'off',
          // A test runs its steps in order, each on the state that the steps before it left, so an await in a loop of a
          // test waits for each step on purpose, where the rule assumes operations that could run at the same time
          'no-await-in-loop': 'off',
          // A value that a test asserts by ! and that is missing fails the test with a TypeError at its first use, so
          // the assertion hides no defect there
          '@typescript-eslint/no-non-null-assertion': 'off',
        },
      },
      {
        files: FILES.map(o => [o, '**/*.{perf,variants,stress}.*.ts']),
        rules: {
          // A perf test measures and logs by design. A random test checks in the function that createTestVariants gets,
          // and the rule does not follow the calls as deep as that
          'sonarjs/assertions-in-tests': 'off',
        },
      },
    )

/**
 * Turns on every rule of Sonar, because its recommended config leaves out rules such as nested-control-flow
 */
function allSonarRules() {
  return Object.fromEntries(
    Object.keys(sonarjs.rules).map(name => [`sonarjs/${name}`, 'warn']),
  )
}

/**
 * Makes the rules of a config report warnings, because a linter points at problems and should never refuse a commit
 */
function toWarnLevel(config) {
  return {
    ...config,
    rules: Object.fromEntries(
      Object.entries(config.rules ?? {}).map(([name, value]) => [
        name,
        Array.isArray(value)
          ? [toWarnSeverity(value[0]), ...value.slice(1)]
          : toWarnSeverity(value),
      ]),
    ),
  }
}

function toWarnSeverity(severity) {
  return severity === 'off' || severity === 0 ? severity : 'warn'
}
