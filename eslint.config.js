/**
 * The lint: typescript-eslint's recommended rules, and the house rule a tool can check (docs/HOUSE-RULES.md): the
 * rules decide and never draw, so src/rules and src/area import neither three nor the page, and never read the wall
 * clock or unseeded randomness; every test and tool opens with its `@module` comment (tools/lint/moduleComment.mjs);
 * and nothing outside src/render/look imports it: look/ assembles the battle's view, its foundation is src/render/core
 * (the game's page, src/lookMain.ts, the one entry that builds the view; the dev pages, src/dev, build it too).
 *
 * @module
 */
import tseslint from 'typescript-eslint';
import { moduleComment } from './tools/lint/moduleComment.mjs';

export default tseslint.config(
  { ignores: ['dist/**', 'release/**', 'node_modules/**', 'public/**'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  // Every test and tool opens with its /** @module */ comment (docs/ARCHITECTURE.md), as every file in src does.
  { files: ['tests/**/*.{ts,mjs,js}', 'tools/**/*.{ts,mjs,js}'], plugins: { 'module-comment': moduleComment }, rules: { 'module-comment/first': 'error' } },
  // look/ is the top of the picture (the battle's view, its scene and post chain): nothing below it imports it. The
  // pieces read across src/render are in src/render/core. (Before the rules' own block, which wins for src/rules and
  // src/area, whose patterns already keep the picture out.)
  {
    files: ['src/**/*.ts'],
    ignores: ['src/render/look/**', 'src/lookMain.ts', 'src/dev/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ regex: '^(\.\.?/)+(render/)?look/', message: 'look/ assembles the view: import its foundation from src/render/core instead.' }] }] },
  },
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
