# GRIP Pass 15 — Review Response

Still **not verified end to end**: `npm ci`, TypeScript, Vitest, the Firestore Emulator suite and the Vite build have not been run (no registry access here). Executed in this environment: `npm run test:security` -> **32 passed, 0 failed** (Node 22.23.5), and YAML parsing of all four workflow/action files.

## 1. Reproducibility

| Finding | Response |
|---|---|
| `.nvmrc` was `22` | Now exact `22.23.5`. This is the version the executed tests ran on. `setup-node` resolves it through `node-version-file`, so it cannot drift from the file. |
| npm not pinned in CI | New `setup-toolchain` composite action reads `packageManager` (`npm@10.9.2`) through the existing `selectedPackageManager()` helper, installs that npm if the runner's differs (Node 22.23.5 bundles 10.9.9, which I confirmed locally), then **fails the job** unless `node --version` equals `v$(.nvmrc)` and `npm --version` equals the declared version. Every CI job and the lockfile helper use it, so the lockfile and `npm ci` use the same npm. |
| Engine requirement consistency | `package.json` `engines.node` (`>=22.18.0`) is now the single source: the doctor script parses it instead of hard-coding a threshold. New tests assert `.nvmrc` is exact and satisfies `engines.node`, `packageManager` is an exact `npm@x.y.z`, and no workflow hard-codes `node-version:` or an npm version. |

Mutation check: restoring `.nvmrc` to `22` makes the new test fail.

Not verified: that `npm install --global npm@10.9.2` and `setup-node` with `22.23.5` succeed on a hosted runner. The first CI run will show it.

## 2. TypeScript 7 / `@typescript-eslint/rule-tester`

**No dependency change made.** Evidence available offline (bun.lock package metadata):

- `@firebase/eslint-plugin-security-rules@0.0.2` -> `@typescript-eslint/rule-tester@^8.57.2` (resolved 8.74.0).
- `rule-tester@8.74.0`, `parser`, `utils`, `typescript-estree`: peer `typescript >=4.8.4 <6.1.0`.
- `typescript-estree@8.74.0` also lists an optional peer `@typescript/native` for TypeScript `>=7.1.0`.
- Root declares `typescript@^7.0.2` (resolved 7.0.2): outside both ranges. The mismatch is real in the declared metadata.

What the metadata does **not** show: whether npm raises ERESOLVE or nests a compatible TypeScript under the dependent, and whether any released `@typescript-eslint` version supports TS 7.0. My earlier "likely ERESOLVE" was stronger than the evidence, and the main report is corrected. With neither installation output nor newer package metadata, an override or version change would be a guess, and `legacy-peer-deps` is excluded.

Added instead: the lockfile workflow now runs `npm ls --all --package-lock-only` and posts the `invalid`/`missing` edges to the run summary and the `npm-ls.log` artifact. Also noted: nothing in the app imports these packages and no npm script runs eslint. Decision rule is in the main report, section 3.

## 3. Firestore Emulator

How the pieces fit (from `tests/firestoreRules.emulator.test.mjs`, `firebase.json`, `firestore.rules`; the emulator itself was not run):

- `firebase.json` points the emulator at `firestore.rules`.
- The test additionally reads that same file and passes it to `initializeTestEnvironment`, which installs the rules for the test's project id. The suite therefore does not depend on which project id the CLI used for the startup rules.
- The suite discriminates: allow-tests (Owner reads a profile) fail under deny-all rules and deny-tests (forged owner, `/apiUsage`) fail under open rules, so a silent wrong-rules load would fail it.

Mismatch found: the CLI used no project (my earlier `--project demo-grip-rules`) while the test used `grip-rules-emulator`. This worked in principle but was two ids for one run. Corrected:

- The test `PROJECT_ID` is now `demo-grip-rules`, equal to the CLI `--project`, and uses the `demo-` prefix so the emulator can never be mistaken for a real project.
- The test fails fast if `FIRESTORE_EMULATOR_HOST` is unset (not started through `emulators:exec`) or if `GCLOUD_PROJECT` is set to a different id.
- New `tests/emulatorConfig.test.mjs` (runs in `test:security`, executed here) checks: `firebase.json` rules path exists and is `firestore.rules`; the test installs that same file; CLI id equals test id and starts with `demo-`; `test:rules` runs only the emulator suite. Mutation-checked with a mismatched id and a non-demo id; both fail.

Not verified: that `emulators:exec` exports `GCLOUD_PROJECT`/`FIRESTORE_EMULATOR_HOST` as I expect (the guards are written to pass if `GCLOUD_PROJECT` is absent), that the Java/emulator download works, and that the rules compile. A real run is required.

**Separate finding, not changed:** the app uses the named database `ai-studio-grip-...`, but `firebase.json` has no `database` mapping, so `firebase deploy --only firestore:rules` would target `(default)`. The rules are database-agnostic (`$(database)`), so the emulator tests are unaffected. Changing `firebase.json` to the per-database form also changes emulator behaviour and deployment, so it needs a deliberate decision, not a CI-prep edit.

## Files changed in this revision

`.nvmrc`, `package.json`, `scripts/check-build-environment.mjs`, `tests/buildEnvironment.test.mjs`, `tests/emulatorConfig.test.mjs` (new), `tests/firestoreRules.emulator.test.mjs`, `.github/actions/setup-toolchain/action.yml` (new), `.github/actions/setup-deps/action.yml`, `.github/workflows/generate-lockfile.yml`, and the two reports. No application source, UI, Firestore rules, authentication, or quota code was touched.
