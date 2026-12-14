import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function compareDependencyMaps(manifest = {}, lock = {}) {
  const missing = [];
  const mismatched = [];
  const extra = [];
  for (const section of ['dependencies', 'devDependencies']) {
    const expected = manifest[section] ?? {};
    const actual = lock[section] ?? {};
    for (const [name, version] of Object.entries(expected)) {
      if (!(name in actual)) missing.push(`${section}:${name}@${version}`);
      else if (actual[name] !== version) mismatched.push(`${section}:${name} manifest=${version} lock=${actual[name]}`);
    }
    for (const [name, version] of Object.entries(actual)) {
      if (!(name in expected)) extra.push(`${section}:${name}@${version}`);
    }
  }
  return { missing, mismatched, extra };
}

export function selectedPackageManager(manifest = {}) {
  const declaration = manifest.packageManager ?? 'npm';
  const match = /^(npm|bun|pnpm)@(.+)$/.exec(declaration);
  return match ? { name: match[1], version: match[2] } : { name: declaration, version: null };
}

export function parseMinimumVersion(range = '') {
  const match = /^>=\s*(\d+)\.(\d+)\.(\d+)$/.exec(String(range).trim());
  return match ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) } : null;
}

export function versionAtLeast(version, minimum) {
  const [major, minor, patch] = String(version).split('.').map(Number);
  if ([major, minor, patch].some(Number.isNaN)) return false;
  if (major !== minimum.major) return major > minimum.major;
  if (minor !== minimum.minor) return minor > minimum.minor;
  return patch >= minimum.patch;
}

export function selectedLockfile(manager) {
  return ({ npm: 'package-lock.json', bun: 'bun.lock', pnpm: 'pnpm-lock.yaml' })[manager] ?? null;
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function report(label, ok, detail) {
  process.stdout.write(`${ok ? 'PASS' : 'BLOCKED'} | ${label} | ${detail}\n`);
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const manager = selectedPackageManager(manifest);
  const lockName = selectedLockfile(manager.name);
  report('Package manager', Boolean(lockName), `${manager.name}${manager.version ? `@${manager.version}` : ''}`);
  if (!lockName) {
    process.exitCode = 1;
  } else if (!exists(lockName)) {
    report('Selected lockfile', false, `${lockName} is missing; generate it with the selected package manager`);
    process.exitCode = 1;
  } else if (manager.name === 'npm') {
    try {
      const lock = JSON.parse(fs.readFileSync(path.join(root, lockName), 'utf8'));
      const rootPackage = lock.packages?.[''] ?? {};
      const diff = compareDependencyMaps(manifest, rootPackage);
      const clean = !diff.missing.length && !diff.mismatched.length && !diff.extra.length;
      report('Manifest/lockfile parity', clean, clean ? 'all dependency sections match' : JSON.stringify(diff));
      if (!clean) process.exitCode = 1;
    } catch (error) {
      report('Selected lockfile', false, `cannot parse ${lockName}: ${error.message}`);
      process.exitCode = 1;
    }
  } else if (manager.name === 'bun') {
    try {
      const source = fs.readFileSync(path.join(root, lockName), 'utf8').replace(/,\s*([}\]])/g, '$1');
      const lock = JSON.parse(source);
      const diff = compareDependencyMaps(manifest, lock.workspaces?.[''] ?? {});
      const clean = !diff.missing.length && !diff.mismatched.length && !diff.extra.length;
      report('Manifest/lockfile parity', clean, clean ? 'all dependency sections match' : JSON.stringify(diff));
      if (!clean) process.exitCode = 1;
    } catch (error) {
      report('Selected lockfile', false, `cannot parse ${lockName}: ${error.message}`);
      process.exitCode = 1;
    }
  } else {
    report('Lockfile parity', false, `automatic parity check is not implemented for ${manager.name}`);
    process.exitCode = 1;
  }

  const installed = exists('node_modules');
  report('node_modules', installed, installed ? 'dependency directory exists; verify package completeness with install' : 'missing; build tools cannot run');
  if (!installed) process.exitCode = 1;

  for (const [name, executable] of Object.entries({ vite: 'node_modules/.bin/vite', tsc: 'node_modules/.bin/tsc', vitest: 'node_modules/.bin/vitest', firebase: 'node_modules/.bin/firebase' })) {
    const present = exists(executable);
    report(`${name} CLI`, present, present ? executable : `${executable} not found`);
    if (!present) process.exitCode = 1;
  }

  // The minimum comes from package.json `engines.node` so it cannot drift from the manifest.
  // `npm start` runs server.ts directly, which needs Node's default TypeScript type stripping (22.18.0+).
  const minimumNode = parseMinimumVersion(manifest.engines?.node);
  const nodeSupported = minimumNode ? versionAtLeast(process.versions.node, minimumNode) : false;
  report('Node.js', nodeSupported, `${process.versions.node} (required ${manifest.engines?.node ?? 'engines.node is not declared'})`);
  if (!nodeSupported) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
