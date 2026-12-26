import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, '.test-dist');
const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

rmSync(outDir, { recursive: true, force: true });

try {
  execFileSync(process.execPath, [tscBin, '-p', join(root, 'tsconfig.test.json')], {
    cwd: root,
    stdio: 'inherit',
  });

  const testDir = join(root, 'tests');
  const testFiles = readdirSync(testDir)
    .filter(name => name.endsWith('.test.mjs'))
    .map(name => join(testDir, name));

  if (!testFiles.length) {
    throw new Error('No test files found in tests/.');
  }

  execFileSync(process.execPath, ['--test', ...testFiles], {
    cwd: root,
    stdio: 'inherit',
  });
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
