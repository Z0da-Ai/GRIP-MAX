import test from 'node:test';
import assert from 'node:assert/strict';
import { compareDependencyMaps } from '../scripts/check-build-environment.mjs';

test('dependency comparison detects missing, mismatched, and extra lock entries', () => {
  const result = compareDependencyMaps(
    { dependencies: { a: '^1', b: '^2' }, devDependencies: { c: '^3' } },
    { dependencies: { a: '^1', b: '^1', x: '^9' }, devDependencies: {} },
  );
  assert.deepEqual(result.missing, ['devDependencies:c@^3']);
  assert.deepEqual(result.mismatched, ['dependencies:b manifest=^2 lock=^1']);
  assert.deepEqual(result.extra, ['dependencies:x@^9']);
});

test('dependency comparison accepts matching dependency sections', () => {
  const result = compareDependencyMaps(
    { dependencies: { a: '^1' }, devDependencies: { b: '^2' } },
    { dependencies: { a: '^1' }, devDependencies: { b: '^2' } },
  );
  assert.deepEqual(result, { missing: [], mismatched: [], extra: [] });
});

test('package manager declaration selects npm lockfile', async () => {
  const { selectedPackageManager, selectedLockfile } = await import('../scripts/check-build-environment.mjs');
  const manager = selectedPackageManager({ packageManager: 'npm@10.9.2' });
  assert.deepEqual(manager, { name: 'npm', version: '10.9.2' });
  assert.equal(selectedLockfile(manager.name), 'package-lock.json');
});

test('package manager defaults to npm when no declaration exists', async () => {
  const { selectedPackageManager, selectedLockfile } = await import('../scripts/check-build-environment.mjs');
  const manager = selectedPackageManager({});
  assert.deepEqual(manager, { name: 'npm', version: null });
  assert.equal(selectedLockfile(manager.name), 'package-lock.json');
});

test('minimum Node version is parsed from engines.node and compared numerically', async () => {
  const { parseMinimumVersion, versionAtLeast } = await import('../scripts/check-build-environment.mjs');
  const minimum = parseMinimumVersion('>=22.18.0');
  assert.deepEqual(minimum, { major: 22, minor: 18, patch: 0 });
  assert.equal(versionAtLeast('22.18.0', minimum), true);
  assert.equal(versionAtLeast('22.9.9', minimum), false);
  assert.equal(versionAtLeast('22.17.1', minimum), false);
  assert.equal(versionAtLeast('24.0.0', minimum), true);
  assert.equal(parseMinimumVersion('^22'), null);
});

test('.nvmrc is an exact Node version that satisfies engines.node', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseMinimumVersion, versionAtLeast } = await import('../scripts/check-build-environment.mjs');
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const nvmrc = readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim();
  assert.match(nvmrc, /^\d+\.\d+\.\d+$/);
  assert.equal(versionAtLeast(nvmrc, parseMinimumVersion(pkg.engines.node)), true);
  assert.match(pkg.packageManager, /^npm@\d+\.\d+\.\d+$/);
});

test('GitHub workflows take Node and npm from .nvmrc/package.json instead of hard-coding versions', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = [
    ...readdirSync(new URL('../.github/workflows/', import.meta.url)).map((f) => `.github/workflows/${f}`),
    '.github/actions/setup-toolchain/action.yml',
    '.github/actions/setup-deps/action.yml',
  ];
  for (const file of files) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /^\s*node-version:/m, `${file} must use node-version-file`);
    assert.doesNotMatch(text, /npm@\d/, `${file} must not hard-code an npm version`);
  }
  const toolchain = readFileSync(new URL('../.github/actions/setup-toolchain/action.yml', import.meta.url), 'utf8');
  assert.match(toolchain, /node-version-file: \.nvmrc/);
});
