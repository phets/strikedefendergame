/**
 * The lint's house rule for the video game's tests and tools (docs/ARCHITECTURE.md, Documentation comments): every
 * file opens with its `/** ... @module *\/` comment, before any import or statement (a `#!` line may come first), so
 * TypeDoc and a reader find what the file is for on its first lines.
 *
 * @module
 */

/** `module-comment/first`: the file's first comment is a doc comment holding `@module`, and nothing comes before it. */
const first = {
  meta: { type: 'suggestion', docs: { description: 'A file opens with its /** @module */ comment.' }, schema: [], messages: { missing: 'The file opens with its /** ... @module */ comment (docs/ARCHITECTURE.md).' } },
  create(context) {
    return {
      Program(program) {
        const code = context.sourceCode, head = code.getAllComments()[0];
        const firstNode = program.body[0];
        const ok = head && head.type === 'Block' && head.value.startsWith('*') && /@module\b/.test(head.value)
          && (!firstNode || head.range[0] < firstNode.range[0]);
        if (!ok) context.report({ loc: { line: 1, column: 0 }, messageId: 'missing' });
      },
    };
  },
};

/** The plugin eslint.config.js loads: its one rule. */
export const moduleComment = { rules: { first } };
