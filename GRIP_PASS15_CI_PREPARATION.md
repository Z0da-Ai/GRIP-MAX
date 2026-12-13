# GRIP Pass 15 — CI Preparation and Dependency Audit

**Status: prepared, NOT verified.** The authoring environment had no route to the npm registry (DNS returns no address for `registry.npmjs.org`). No `package-lock.json` exists, and `npm ci`, TypeScript, Vitest, the Firestore Emulator suite and the production build have **not been run**. Nothing below claims otherwise.

## 1. What was actually executed (authoring environment: Node 22.23.5, npm 10.9.9)

| Check | Result |
|---|---|
| `npm run test:security` before changes | 25 passed, 0 failed |
| `npm run test:security` after review fixes | 32 passed, 0 failed (25 original + 7 added; the added tests were mutation-checked: each fails when the config it guards is broken) |
| `npm run doctor` | Package manager PASS, Node PASS; lockfile, `node_modules`, vite/tsc/vitest/firebase CLIs BLOCKED (not installed) |
| Registry reachability (`getent hosts`, `npm view vite`) | Failed: no DNS address / network error |
| YAML syntax of the 2 workflows and 2 composite actions | Parsed OK (PyYAML). `actionlint` was not available, so workflow semantics are **not** lint-verified |
| bun.lock vs package.json comparison, peer-range check over 179 peer edges in bun.lock | Executed (offline, using npm's bundled `semver`); findings in section 3 |
| `node --no-experimental-strip-types t.ts` | Fails with `ERR_UNKNOWN_FILE_EXTENSION` (demonstrates the `npm start` issue below) |

## 2. Changes implemented (all unverified until CI runs)

| File | Change | Reason |
|---|---|---|
| `vitest.config.ts` (new) | `include: ['src/**/*.test.ts']`, `environment: 'node'` | Vitest's default glob would also collect the five `tests/*.test.mjs` files. Those use `node:test`, and `firestoreRules.emulator.test.mjs` needs the emulator, so `npm test` would fail. The two real Vitest files are `src/services/__tests__/*.test.ts` and use `vi.stubGlobal`, so a node environment fits. |
| `package.json` `esbuild` | `^0.25.0` -> `^0.28.0` | `vite@8.4.1` declares optional peer `esbuild ^0.27.0 \|\| ^0.28.0`. A root `esbuild@^0.25` is a present-but-invalid peer, which npm reports as ERESOLVE. `esbuild@0.28.2` is already resolved in bun.lock via `tsx`. esbuild is not imported anywhere in the repo. |
| `package.json` `engines.node`, `.nvmrc`, doctor | `>=22.12.0` -> `>=22.18.0`; `.nvmrc` `22.16.0` -> exact `22.23.5`; doctor now reads the minimum from `engines.node` (no second copy) | `npm start` runs `node server.ts`, which needs Node's default type stripping (22.18+). Demonstrated failure on earlier Node 22 without it. |
| `package.json` `test:rules`, `tests/firestoreRules.emulator.test.mjs` | `--project demo-grip-rules`; test `PROJECT_ID` changed to the same `demo-grip-rules`; fail-fast guards added | One project id end to end. See the review-response report. |
| `tests/emulatorConfig.test.mjs` (new, in `test:security`) | Static checks of the emulator configuration | Keeps the CLI id, test id and rules path from drifting. |
| `.github/actions/setup-toolchain/action.yml` (new) | Node from `.nvmrc`, npm pinned to `packageManager`, both verified | Exact toolchain in every job and in the lockfile helper. |
| `tsconfig.json` `types` | added `"node"` | `types` is an explicit list, so `process` and `node:*` typings in `server.ts` / `vite.config.ts` only worked via a transitive reference from `vite`. `@types/node` is already a devDependency. |
| `.github/workflows/ci.yml` (new) | 4 parallel jobs plus a gate | See section 4. |
| `.github/actions/setup-deps/action.yml` (new) | Lockfile guard, pinned toolchain, `npm ci --no-audit --no-fund` | Shared by every job. Fails with a clear message if the lockfile is missing. |
| `.github/workflows/generate-lockfile.yml` (new) | Manual workflow: pinned toolchain, real `npm install --package-lock-only`, `npm ls` peer diagnostics, uploads lockfile and logs | GitHub runners can reach the registry. Nothing is committed automatically. |

Not changed on purpose: Firestore rules, authentication, quotas, Owner logic, tests, UI, `bun.lock`, `.env.example`.

## 3. Findings that need real npm to resolve

1. **TypeScript 7 vs `@typescript-eslint/*` (metadata-confirmed mismatch, install outcome unknown).** `@firebase/eslint-plugin-security-rules@0.0.2` depends on `@typescript-eslint/rule-tester@^8.57.2`, which bun.lock resolved to 8.74.0. That package declares peer `typescript >=4.8.4 <6.1.0`, and its sibling `typescript-estree@8.74.0` only adds an optional `@typescript/native` peer for TypeScript `>=7.1.0`. TypeScript `7.0.2` is in neither range. Whether npm errors or nests a compatible copy under the plugin is **not knowable offline**, and no change is justified without install output, because no released version with TS 7.0 support is visible in the available metadata. Nothing in the app imports these packages; `eslint.config.mjs` is not run by any npm script. Decision rule once the lockfile workflow has run: if it succeeds, review the `npm ls` invalid-edge summary and accept or document it; if it fails with ERESOLVE, choose from a newer compatible release, a justified scoped `overrides`, or removing the unused plugin. Do **not** use `legacy-peer-deps`.
2. **Unverified peer: `@firebase/rules-unit-testing@^5.0.0` with `firebase@^13.4.0`.** Neither package is in bun.lock (nor are `firebase-admin` or `firebase-tools`), so there is no resolved evidence. Check `npm view @firebase/rules-unit-testing peerDependencies` before relying on it. The emulator test imports `firebase/firestore` directly, so a single compatible `firebase` copy matters.
3. **bun.lock is stale:** missing `firebase-admin`, `firebase-tools`, `@firebase/rules-unit-testing`; has extras `ws`, `@types/ws`. Remove it in the same reviewed change that adds `package-lock.json`.
4. **Version existence is unverified for the packages absent from bun.lock:** `firebase-admin@^13`, `firebase-tools@^14`, `@firebase/rules-unit-testing@^5`. The packages in bun.lock did resolve at some point (vite 8.4.1, TypeScript 7.0.2, vitest 5.1.2, firebase 13.4.0, ...), but that is not proof they satisfy npm's stricter resolution.

## 4. CI design

Triggers: push to `main`, pull requests, manual. Permissions: `contents: read`. Concurrency cancels superseded runs. Runner pinned to `ubuntu-24.04`.

| Job | Steps (in order) |
|---|---|
| `typecheck` | `npm ci` -> `npm run doctor` -> `npm run lint` (`tsc --noEmit`) |
| `unit` | `npm ci` -> `npm test` (Vitest) -> `npm run test:security` |
| `firestore-rules` | `npm ci` -> Java 21 (Temurin) -> cache `~/.cache/firebase/emulators` -> `npm run test:rules` |
| `build` | `npm ci` -> `npm run build` -> upload `dist` |
| `ci-gate` | Fails unless all four jobs succeeded. Use it as the single required status check. |

Jobs are separate so one failure does not hide the others, and each step is named for the command it runs.

Action pins: `actions/checkout@v4`, `setup-node@v4`, `setup-java@v4`, `cache@v4`, `upload-artifact@v4` are **major-version tags, not commit SHAs**. SHAs could not be looked up offline and were not invented. Pin them to SHAs once online (Dependabot or `pinact`).

## 5. Exact sequence to finish Pass 15

On GitHub: run **Actions -> Generate package-lock.json**, download the `package-lock` artifact, then:

```bash
git switch -c pass15/ci-and-lockfile
git apply pass15.patch            # or copy the files from the updated archive
cp <downloaded>/package-lock.json .
git rm bun.lock
npm ci --no-audit --no-fund
npm run doctor && npm run lint && npm test && npm run test:security && npm run build && npm run test:rules
git add -A && git commit -m "Pass 15: npm lockfile and GitHub Actions CI"
```

If the lockfile workflow fails, its `npm-install.log` artifact names the conflicting packages (see section 3). Resolve them, then rerun. Treat any TypeScript, Vitest, rules or build failures as the real Pass 15 findings and fix them with evidence.

## 6. Other risks noted, not changed

- **Committed identifiers:** `.env.example` and `tests/firestoreRules.emulator.test.mjs` contain the real Owner UID, `.env.example` the Owner email, and `firebase-applet-config.json` a Firebase web `apiKey`. A web `apiKey` is a public identifier by design (restrict it in Google Cloud), and none of these are credentials, but the email is personal data. Replace with placeholders before making the repository public. Left alone because it affects Owner-binding configuration.
- `npm start` does not set `NODE_ENV=production`, so unless the host sets it the server loads the Vite dev middleware. Confirm the deployment environment.
- `server.ts` uses `GEMINI_MODEL = 'gemini-4-hydrogen'`. I could not verify that this model id exists; confirm with a live call.
- No staging check of the Admin SDK's Application Default Credentials, Owner bootstrap, or quota concurrency has been done.
- No Git branch or Pull Request was created: no repository access in this session.
