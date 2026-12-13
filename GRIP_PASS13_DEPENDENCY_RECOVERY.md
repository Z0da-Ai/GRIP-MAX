# GRIP Pass 13 — Reproducible Dependency Installation

## Outcome

Selected **npm 10.9.2** as the canonical package manager and pinned the development Node.js version to **22.16.0** via `.nvmrc`. `package.json` now declares `packageManager: npm@10.9.2` and engine requirements (`node >=22.12.0`, `npm >=10.9.2`).

The build-environment doctor now follows the declared package manager and validates its expected lockfile. For npm, it checks the root dependency maps in `package-lock.json` against `package.json` instead of silently validating the legacy Bun lockfile.

## Verified in this environment

- Node.js: `v22.16.0` — supported.
- npm: `10.9.2` — matches the declared package manager.
- Source-level security/build-environment suite: **25 passed, 0 failed**.
- `npm run doctor`: correctly identifies npm metadata as valid and reports the missing npm lockfile and missing installed CLIs as blockers.
- `npm ping --fetch-timeout=10000 --fetch-retries=0`: failed with `EAI_AGAIN` resolving `registry.npmjs.org`.
- `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`: timed out because the package registry could not be reached.

## Important limitations

- `package-lock.json` was **not** generated. A hand-written or incomplete lockfile would falsely imply reproducibility, so none was fabricated.
- `node_modules` remains absent.
- Vite build, TypeScript, Vitest, Firebase CLI, and Firestore Emulator tests remain unrun because dependencies could not be downloaded.
- The legacy `bun.lock` is retained as historical input but is no longer the selected lockfile. It should be removed only after the npm lockfile is generated and validated.
- No Firebase deployment or production runtime test was performed.

## Next execution once registry access is available

```bash
nvm install
nvm use
npm install --no-audit --no-fund
npm run doctor
npm run lint
npm test
npm run test:security
npm run build
npm run test:rules
```

After the first successful npm install, commit `package-lock.json` and remove the obsolete `bun.lock` in a separate reviewed change. Keep `npm ci` for subsequent clean reproducible installs.
