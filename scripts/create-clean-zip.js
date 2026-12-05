const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const outPath = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.resolve(rootDir, '..', 'DriveMate-source.zip');

const EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.angular',
  'tmp',
  'temp',
  '.idea',
  '.vscode'
]);

function shouldExclude(relPosix) {
  const parts = relPosix.split('/');
  if (parts.some(p => EXCLUDED_DIRS.has(p))) return true;
  const base = parts[parts.length - 1];
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) {
    return true;
  }
  if (base.endsWith('.log') || base.endsWith('.zip')) return true;
  return false;
}

function collectCleanFiles(dir, prefix = '') {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (shouldExclude(rel)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCleanFiles(full, rel));
    } else if (entry.isFile()) {
      results.push({ rel, full });
    }
  }
  return results;
}

if (require.main === module) {
  const files = collectCleanFiles(rootDir);
  if (fs.existsSync(outPath)) {
    fs.unlinkSync(outPath);
  }

  const pyScript = [
    'import json, sys, zipfile',
    'out_path = sys.argv[1]',
    'items = json.loads(sys.stdin.read())',
    'with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:',
    '    for item in items:',
    '        zf.write(item["full"], f"DriveMate/{item[\'rel\']}")',
    'print(f"Created {out_path} with {len(items)} files")'
  ].join('\n');

  execFileSync('python', ['-c', pyScript, outPath], {
    input: JSON.stringify(files),
    stdio: ['pipe', 'inherit', 'inherit']
  });
}

module.exports = {
  EXCLUDED_DIRS,
  shouldExclude,
  collectCleanFiles
};
