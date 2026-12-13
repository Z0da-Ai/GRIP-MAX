import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (relative) => readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const firebaseJson = JSON.parse(read('firebase.json'));
const appletConfig = JSON.parse(read('firebase-applet-config.json'));
const emulatorTest = read('tests/firestoreRules.emulator.test.mjs');

test('firebase.json points the Firestore rules deploy at the named database the app uses', () => {
  const entries = Array.isArray(firebaseJson.firestore) ? firebaseJson.firestore : [firebaseJson.firestore];
  assert.equal(entries.length, 1, 'exactly one Firestore database entry is expected');
  const [entry] = entries;
  assert.ok(entry && typeof entry === 'object', 'the firestore entry must be a map');
  assert.equal(entry.rules, 'firestore.rules');
  assert.ok(existsSync(new URL('../firestore.rules', import.meta.url)));
  // A deploy without a database key targets (default) and would overwrite another app's rules.
  assert.notEqual(entry.database, undefined, 'the firestore entry must declare "database"');
  assert.notEqual(entry.database, '(default)', 'a deploy must not overwrite the (default) database');
  assert.equal(entry.database, appletConfig.firestoreDatabaseId, 'firebase.json "database" must equal the client firestoreDatabaseId');
});

test('the emulator test installs the same firestore.rules file explicitly for its project', () => {
  assert.match(emulatorTest, /readFile\(new URL\('\.\.\/firestore\.rules', import\.meta\.url\), 'utf8'\)/);
  assert.match(emulatorTest, /initializeTestEnvironment\(\{\s*projectId: PROJECT_ID,\s*firestore: \{ rules:/);
});

test('emulators:exec CLI project id equals the test project id and is a demo- project', () => {
  const cli = /--project\s+(\S+)/.exec(pkg.scripts['test:rules'] ?? '');
  const testId = /const PROJECT_ID = '([^']+)'/.exec(emulatorTest);
  assert.ok(cli, 'test:rules must pass --project');
  assert.ok(testId, 'emulator test must declare PROJECT_ID');
  assert.equal(cli[1], testId[1]);
  assert.match(cli[1], /^demo-[a-z0-9-]+$/);
});

test('test:rules runs only the emulator suite and only the firestore emulator', () => {
  assert.match(pkg.scripts['test:rules'], /--only firestore\b/);
  assert.match(pkg.scripts['test:rules'], /tests\/firestoreRules\.emulator\.test\.mjs/);
});
