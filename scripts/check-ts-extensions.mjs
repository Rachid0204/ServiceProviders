import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const ALWAYS_IGNORE_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  '.git',
  '.playwright-cli',
  '.aistudio',
]);

const KNOWN_NON_TS_ASSET_EXT_RE = /\.(json|css|scss|less|svg|png|jpg|jpeg|webp|gif|ico|woff2?|ttf|eot|mp4|webm|mp3|wav)$/i;
const VALID_TS_EXT_RE = /\.(ts|tsx|mts|cts)$/i;
const VITEST_MOCK_METHODS = new Set([
  'mock',
  'doMock',
  'unmock',
  'doUnmock',
  'importActual',
  'importMock',
]);

function walkTsFiles(targetPath, rootDir, out = []) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    if (/\.(ts|tsx|mts|cts)$/.test(targetPath)) {
      out.push(targetPath);
    }
    return out;
  }

  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (ALWAYS_IGNORE_DIR_NAMES.has(entry.name)) continue;
    const full = path.join(targetPath, entry.name);
    // Only ignore the top-level static `public/` directory — never `src/pages/public/`!
    if (entry.isDirectory() && full === path.join(rootDir, 'public')) continue;
    if (entry.isDirectory()) {
      walkTsFiles(full, rootDir, out);
    } else if (/\.(ts|tsx|mts|cts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Recursively scans `scanTargets` (defaults to `[rootDir]`) and verifies that every local
 * (`./`, `../`, or `@/`) import, re-export, dynamic `import()`, `import()` type reference,
 * or Vitest mock pointing to a TypeScript module explicitly includes `.ts` or `.tsx`.
 */
export function auditTsImportExtensions(rootDir = process.cwd(), scanTargets = [rootDir]) {
  const tsFiles = [];
  for (const target of scanTargets) {
    const resolvedTarget = path.isAbsolute(target) ? target : path.resolve(rootDir, target);
    if (fs.existsSync(resolvedTarget)) {
      walkTsFiles(resolvedTarget, rootDir, tsFiles);
    }
  }

  const violations = [];
  let checkedImports = 0;

  for (const file of tsFiles) {
    const code = fs.readFileSync(file, 'utf8');
    const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, scriptKind);

    function checkLiteral(node) {
      if (!node || !ts.isStringLiteralLike(node)) return;
      const spec = node.text;
      let base;
      if (spec.startsWith('./') || spec.startsWith('../')) {
        base = path.resolve(path.dirname(file), spec);
      } else if (spec.startsWith('@/')) {
        base = path.resolve(rootDir, spec.slice(2));
      } else {
        return;
      }

      if (KNOWN_NON_TS_ASSET_EXT_RE.test(spec)) {
        return;
      }

      if (VALID_TS_EXT_RE.test(spec)) {
        checkedImports++;
        return;
      }

      // Allow explicit .mjs/.cjs/.js imports only when the target JS file actually exists on disk
      if (/\.(js|mjs|cjs|jsx)$/i.test(spec) && fs.existsSync(base) && fs.statSync(base).isFile()) {
        return;
      }

      const strippedBase = base.replace(/\.(js|jsx|mjs|cjs)$/i, '');
      const strippedSpec = spec.replace(/\.(js|jsx|mjs|cjs)$/i, '');

      const expectedExt =
        fs.existsSync(strippedBase + '.ts')
          ? '.ts'
          : fs.existsSync(strippedBase + '.tsx')
            ? '.tsx'
            : fs.existsSync(path.join(strippedBase, 'index.ts'))
              ? '/index.ts'
              : fs.existsSync(path.join(strippedBase, 'index.tsx'))
                ? '/index.tsx'
                : null;

      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      violations.push({
        file: path.relative(rootDir, file),
        line: line + 1,
        specifier: spec,
        expected: expectedExt ? `${strippedSpec}${expectedExt}` : '(unresolved local module)',
      });
    }

    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        checkLiteral(node.moduleSpecifier);
      } else if (ts.isCallExpression(node)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length >= 1) {
          checkLiteral(node.arguments[0]);
        } else if (
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'vi' &&
          VITEST_MOCK_METHODS.has(node.expression.name.text) &&
          node.arguments.length >= 1
        ) {
          checkLiteral(node.arguments[0]);
        }
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
        checkLiteral(node.argument.literal);
      }
      ts.forEachChild(node, visit);
    }

    visit(sf);
  }

  return {
    filesScanned: tsFiles.length,
    checkedImports,
    violations,
  };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const cliTargets = process.argv.slice(2);
  const rootDir = process.cwd();
  const targets = cliTargets.length > 0 ? cliTargets : [rootDir];
  const result = auditTsImportExtensions(rootDir, targets);
  if (result.violations.length > 0) {
    console.error(
      `[lint:check] FAIL — Found ${result.violations.length} local TypeScript import(s) missing explicit .ts/.tsx extension:`
    );
    for (const v of result.violations) {
      console.error(`  - ${v.file}:${v.line}: "${v.specifier}" -> expected "${v.expected}"`);
    }
    process.exit(1);
  }
  const scopeLabel = cliTargets.length > 0 ? cliTargets.join(', ') : 'workspace';
  console.log(
    `[lint:check] PASS — Verified ${result.checkedImports} explicit .ts/.tsx imports across ${result.filesScanned} TypeScript files in ${scopeLabel} with 0 non-compliant local imports.`
  );
}
