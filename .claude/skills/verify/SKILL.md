---
name: verify
description: Verify a change to Poison Atlas with its full check, then in a browser for UI changes. Use before committing a code or data change, and when asked to verify a change to this project.
---

# Verify a change

Verified means `npm run check` passes with no warnings and, for anything visible, the
site was looked at in a browser. Needs Node 24 or later; run `npm ci` first.

## Commands

`npm run check` runs these in order and stops at the first failure (CI runs the same):

1. `npm run validate`: species YAML matches the schema, region codes exist, and every
   listed place has a source.
2. `npm run lint:check`: ESLint, zero warnings (`npm run lint` rewrites files).
3. `npm run typecheck`: `vue-tsc`.
4. `npm test`: unit tests, including text contrast of at least 4.5:1 for the color
   tokens in both themes (`scripts/contrast.test.ts`). It fails if a component colors text with a token it does not list.
5. `npm run build`: the production build, including data validation and the service worker.

`npm run check` does not check formatting. Run `npx prettier --check` on the files you
changed only; generated files under `public/` are not Prettier-formatted.

## UI changes

- `npm run dev` serves http://localhost:5173 (if taken, Vite picks the next port and
  prints it). Stop it when done.
- Keyboard only: Tab from the top. Every control (map zoom, theme, search, filters, list
  entries) must be reachable and operable, with focus always visible.
- Light and dark: the button by the title cycles System, Light, and Dark. Look at both.
  The contrast test reads color tokens, not the rendered page, so check by eye any text
  on the map, on photos, or with a new opacity or background.
- Check a narrow, phone-sized window as well as a wide one.

## Data changes

Species data follows the sourcing rules in CLAUDE.md: validation checks that sources are
present, not that they are right. Open and read each new source yourself.

Also read new copy against the safety rules in CLAUDE.md (no preparation, dosage, or
first-aid text). No test catches that.

## What this cannot check

Safari and real phones, offline and install behavior on a deployed origin, and the
Cloudflare deployment. The owner looks at the live branch preview before merging.

## Report

List what ran and passed, what failed with its output, and what was not run and why.
