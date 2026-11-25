/**
 * The lint: typescript-eslint's recommended rules, and the house rule a tool can check (docs/HOUSE-RULES.md): the
 * rules decide and never draw, so src/rules and src/area import neither three nor the page, and never read the wall
 * clock or unseeded randomness.
 *
 * @module
 */
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'release/**', 'node_modules/**', 'public/**'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  {
    files: ['src/rules/**/*.ts', 'src/area/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['three', 'three/*', '../render/*', '../ui/*', '../game/*'], message: 'The rules never draw (docs/HOUSE-RULES.md).' }] }],
      'no-restricted-syntax': ['error',
        { selector: 'MemberExpression[object.name="Math"][property.name="random"]', message: 'The rules are seeded: src/rules/rng.ts.' },
        { selector: 'NewExpression[callee.name="Date"]', message: 'The rules never read the wall clock: src/rules/clock.ts.' },
        { selector: 'MemberExpression[object.name="performance"]', message: 'The rules never read the wall clock: src/rules/clock.ts.' },
      ],
    },
  },
);
