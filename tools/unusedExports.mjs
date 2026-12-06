/**
 * The unused-export check, part of `npm run lint`: every `export` in `src/` must be imported by another file
 * (in `src/`, `tests/` or `tools/`). An export only its own file uses is un-exported; one nobody uses is deleted.
 * It reads import lines with the TypeScript parser, so it costs about a second and needs no type check.
 *
 * Usage: `node tools/unusedExports.mjs` (exit 1 and a list when anything is unused).
 *
 * @module
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCANNED = ['src', 'tests', 'tools'];
const CODE = /\.(ts|tsx|mjs|js|cjs)$/;
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'release', 'public']);
/** The pages whose inline module scripts import `src/` (the game's page and the dev pages). */
const PAGE_DIRS = ['.', 'look'];
const MODULE_SCRIPT = /<script[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/g;

/** Every code file under a folder, as a path relative to the repo with forward slashes. */
function listCode(root, dir, out = []) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) { if (!SKIPPED_DIRS.has(entry.name)) listCode(root, rel, out); }
    else if (CODE.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(rel);
  }
  return out;
}

/** The repo file an import's specifier names, or undefined for a package or a file that isn't code. */
function resolveImport(root, fromRel, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return undefined;
  const base = spec.startsWith('/') ? spec.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  const stem = base.replace(/\.(js|mjs)$/, '');
  for (const candidate of [base, `${stem}.ts`, `${stem}.tsx`, `${stem}.mjs`, `${base}.ts`, `${base}/index.ts`]) {
    if (CODE.test(candidate) && fs.existsSync(path.join(root, candidate))) return candidate;
  }
  return undefined;
}

const hasExportModifier = (node) => ts.canHaveModifiers(node)
  && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** The names a source file exports itself (re-exports from other files are uses of those files, not exports here). */
function ownExports(sf) {
  const names = [];
  for (const stmt of sf.statements) {
    if (ts.isExportDeclaration(stmt) && !stmt.moduleSpecifier && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const el of stmt.exportClause.elements) names.push(el.name.text);
    } else if (ts.isExportAssignment(stmt)) {
      names.push('default');
    } else if (hasExportModifier(stmt)) {
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) if (ts.isIdentifier(decl.name)) names.push(decl.name.text);
      } else if (stmt.name && ts.isIdentifier(stmt.name)) {
        const isDefault = (ts.getModifiers(stmt) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
        names.push(isDefault ? 'default' : stmt.name.text);
      }
    }
  }
  return names;
}

/** Whether `node` is Vite's `import.meta.glob('<pattern>', ...)`, its pattern a plain string. */
const isGlobCall = (node) => ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'glob'
  && ts.isMetaProperty(node.expression.expression) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0]);

/** The repo's code files (relative, forward slashes) that glob `pattern` (`*` within one folder's name) matches from
 * file `fromRel`. */
function globbed(root, fromRel, pattern) {
  const full = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), pattern));
  const dir = full.slice(0, full.lastIndexOf('/'));
  if (dir.includes('*') || !fs.existsSync(path.join(root, dir))) return [];
  const name = new RegExp('^' + full.slice(dir.length + 1).split('*').map((part) => part.replace(/[.+?^$|()[\]{}\\]/g, '\\$&')).join('[^/]*') + '$');
  return fs.readdirSync(path.join(root, dir)).filter((n) => name.test(n) && CODE.test(n)).map((n) => `${dir}/${n}`);
}

/** Marks, in `used`, every name a file takes from another file: `target -> Set(name)`, `'*'` for all of them. */
function collectUses(root, rel, sf, used) {
  const mark = (spec, name) => {
    const target = resolveImport(root, rel, spec);
    if (!target) return;
    if (!used.has(target)) used.set(target, new Set());
    used.get(target).add(name);
  };
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause) mark(spec, '*');
        else {
          if (clause.name) mark(spec, 'default');
          const bindings = clause.namedBindings;
          if (bindings && ts.isNamespaceImport(bindings)) mark(spec, '*');
          if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) mark(spec, (el.propertyName ?? el.name).text);
        }
      } else if (!node.exportClause || ts.isNamespaceExport(node.exportClause)) mark(spec, '*');
      else for (const el of node.exportClause.elements) mark(spec, (el.propertyName ?? el.name).text);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])
      && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'mock'))) {
      mark(node.arguments[0].text, '*');
    } else if (isGlobCall(node)) {
      const options = node.arguments[1];
      const picked = options && ts.isObjectLiteralExpression(options) ? options.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === 'import') : undefined;
      const name = picked && ts.isStringLiteralLike(picked.initializer) ? picked.initializer.text : '*';
      for (const file of globbed(root, rel, node.arguments[0].text)) mark(`/${file}`, name);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      mark(node.argument.literal.text, node.qualifier && ts.isIdentifier(node.qualifier) ? node.qualifier.text : '*');
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

/** The unused exports of `src/` in the repo at `root`, each `{ file, name, usedInside }`. */
export function findUnusedExports(root = ROOT) {
  const files = SCANNED.filter((d) => fs.existsSync(path.join(root, d))).flatMap((d) => listCode(root, d));
  const used = new Map();
  const exportsOf = new Map();
  const texts = new Map();
  for (const dir of PAGE_DIRS.filter((d) => fs.existsSync(path.join(root, d)))) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith('.html'))) {
      const rel = dir === '.' ? name : `${dir}/${name}`;
      for (const [, script] of fs.readFileSync(path.join(root, rel), 'utf8').matchAll(MODULE_SCRIPT)) {
        collectUses(root, rel, ts.createSourceFile(rel, script, ts.ScriptTarget.Latest, true), used);
      }
    }
  }
  for (const rel of files) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true);
    collectUses(root, rel, sf, used);
    if (rel.startsWith('src/') && rel.endsWith('.ts')) { exportsOf.set(rel, ownExports(sf)); texts.set(rel, text); }
  }
  const unused = [];
  for (const [file, names] of exportsOf) {
    const uses = used.get(file) ?? new Set();
    if (uses.has('*')) continue;
    for (const name of names) {
      if (uses.has(name)) continue;
      const word = new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g');
      unused.push({ file, name, usedInside: (texts.get(file).match(word) ?? []).length > 1 });
    }
  }
  return unused;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'tools/unusedExports.mjs')) {
  const unused = findUnusedExports();
  for (const u of unused) console.log(`${u.file}: ${u.name} ${u.usedInside ? '(used only inside its file: un-export it)' : '(used nowhere: delete it)'}`);
  if (unused.length > 0) {
    console.log(`\n${unused.length} unused export(s) (tools/unusedExports.mjs).`);
    process.exit(1);
  }
}
