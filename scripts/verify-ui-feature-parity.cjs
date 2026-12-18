/* Read-only source parity audit. Run from the experimental checkout with Node. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const baseline = process.argv[2] || 'faeb4e51c35fbe71ecf829b4499f3f404d9a5f6d';
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const files = git('ls-tree', '-r', '--name-only', baseline, 'src').trim().split(/\r?\n/).filter(Boolean);
const blobs = cp.execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: files.map((file) => `${baseline}:${file}`).join('\n') + '\n', maxBuffer: 32 * 1024 * 1024 });
const originals = new Map();
let cursor = 0;
for (const file of files) {
  const end = blobs.indexOf(10, cursor), header = blobs.subarray(cursor, end).toString('utf8');
  const size = Number(header.split(' ').at(-1));
  if (!Number.isFinite(size)) throw new Error(`Cannot read baseline blob for ${file}`);
  originals.set(file, blobs.subarray(end + 1, end + 1 + size).toString('utf8'));
  cursor = end + 1 + size + 1;
}
const hash = (source) => crypto.createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex');
const report = { baseline, sourceFiles: files.length, missingFiles: [], protectedFiles: 0, changedProtectedFiles: [], baselineRoutes: 0, experimentRoutes: 0, missingRoutes: [], importedApiCalls: 0, missingApiCalls: [], changedApiArguments: [], reviewedReplacements: [], missingNavigationTargets: [], changedPresentationFiles: [] };

function inspect(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const imported = new Set(), routes = [], calls = [], signatures = [], links = [];
  const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
  const memberPath = (expression) => ts.isIdentifier(expression) ? expression.text
    : ts.isPropertyAccessExpression(expression) && memberPath(expression.expression)
      ? `${memberPath(expression.expression)}.${expression.name.text}` : null;
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || !/\/(api|services)\//.test(statement.moduleSpecifier.text)) continue;
    const clause = statement.importClause;
    if (clause?.name) imported.add(clause.name.text);
    if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const name of clause.namedBindings.elements) if (!name.isTypeOnly) imported.add(name.name.text);
  }
  const walk = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(tree) === 'path' && ts.isStringLiteral(node.initializer)) routes.push(node.initializer.text);
    if (ts.isPropertyAssignment(node) && node.name.getText(tree) === 'to' && ts.isStringLiteral(node.initializer)) links.push(node.initializer.text);
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === 'path' && node.initializer && ts.isStringLiteral(node.initializer)) routes.push(node.initializer.text);
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === 'to' && node.initializer && ts.isStringLiteral(node.initializer)) links.push(node.initializer.text);
    if (ts.isCallExpression(node)) {
      // Count direct imported API/service calls, not Promise.then/catch chains.
      const expression = memberPath(node.expression), head = expression?.split('.')[0];
      if (head && imported.has(head)) {
        calls.push(expression);
        signatures.push({ call: expression, signature: `${expression}(${node.arguments.map((arg) => printer.printNode(ts.EmitHint.Unspecified, arg, tree)).join(',')})` });
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(tree);
  return { routes, calls, signatures, links };
}
function missing(before, after) {
  const remaining = new Map();
  for (const value of after) remaining.set(value, (remaining.get(value) || 0) + 1);
  return before.filter((value) => { const count = remaining.get(value) || 0; if (count) { remaining.set(value, count - 1); return false; } return true; });
}
for (const file of files) {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) { report.missingFiles.push(file); continue; }
  const before = originals.get(file), after = fs.readFileSync(target, 'utf8');
  const unchanged = hash(before) === hash(after);
  if (/^src\/(api|services|hooks|lib|types|app)\//.test(file) || ['src/App.tsx', 'src/vite-env.d.ts'].includes(file)) {
    report.protectedFiles++;
    if (!unchanged) report.changedProtectedFiles.push(file);
  } else if (!unchanged) report.changedPresentationFiles.push(file);
  if (!/\.tsx?$/.test(file)) continue;
  const a = inspect(file, before), b = inspect(file, after);
  report.baselineRoutes += a.routes.length; report.experimentRoutes += b.routes.length;
  report.missingRoutes.push(...missing(a.routes, b.routes).map((route) => ({ file, route })));
  report.importedApiCalls += a.calls.length;
  for (const call of missing(a.calls, b.calls)) {
    if (file === 'src/pages/products/catalog-header.tsx' && call === 'signOut') report.reviewedReplacements.push({ file, call, replacement: 'WorkspaceHeader -> useAuth().logout -> unchanged signOut service; RequireProfile redirects logged-out sessions.' });
    else report.missingApiCalls.push({ file, call });
  }
  for (const signature of missing(a.signatures.map((item) => item.signature), b.signatures.map((item) => item.signature))) {
    const call = a.signatures.find((item) => item.signature === signature).call;
    if (file !== 'src/pages/products/catalog-header.tsx' || call !== 'signOut') report.changedApiArguments.push({ file, call });
  }
}
const oldNavigation = ['src/components/layout/app-layout.tsx', 'src/pages/products/catalog-header.tsx'].flatMap((file) => inspect(file, originals.get(file)).links);
const newNavigation = ['src/components/layout/workspace-navigation.ts', 'src/components/layout/workspace-header.tsx'].flatMap((file) => inspect(file, fs.readFileSync(path.join(root, file), 'utf8')).links);
report.missingNavigationTargets = [...new Set(oldNavigation)].filter((to) => !newNavigation.includes(to));
report.passed = !report.missingFiles.length && !report.changedProtectedFiles.length && !report.missingRoutes.length && !report.missingApiCalls.length && !report.changedApiArguments.length && !report.missingNavigationTargets.length;
report.limitation = 'Static source inventory and imported API call-site retention; not proof of successful live backend or hardware transactions. Presentation and navigation behavior require component/browser tests.';
const destination = path.join(root, 'docs/ui-redesign/FEATURE_PARITY_RESULTS.json');
fs.writeFileSync(destination, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, changedPresentationFiles: report.changedPresentationFiles.length }, null, 2));
process.exitCode = report.passed ? 0 : 1;
