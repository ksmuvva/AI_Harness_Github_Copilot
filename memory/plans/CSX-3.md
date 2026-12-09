---
story: CSX-3
story-hash: 98ca710df761afdcb6b499396b008c919ebe7d7be379fcbed5b640bf740e93e7
---

## Plan
| AC | Integration test | Unit tests | Files |
|----|------------------|------------|-------|
| AC1 | web/tests/register-asset.spec.ts: CSX-3/AC1 posts an asset and shows success after 201 | none: request/response wiring only | web/package.json, web/package-lock.json, web/index.html, web/vite.config.ts, web/playwright.config.ts, web/tsconfig.json, web/src/main.tsx, web/src/App.tsx, web/src/api.ts, web/tests/register-asset.spec.ts |
| AC2 | web/tests/register-asset.spec.ts: CSX-3/AC2 shows a linked name error and sends no request | none: story owner accepts Playwright-only coverage for client-side validation | web/src/App.tsx, web/tests/register-asset.spec.ts |
| AC3 | web/tests/register-asset.spec.ts: CSX-3/AC3 shows the duplicate-tag error after 409 | none: story owner accepts Playwright-only coverage for 409 handling | web/src/App.tsx, web/src/api.ts, web/tests/register-asset.spec.ts |
| AC4 | web/tests/register-asset.spec.ts: CSX-3/AC4 has no axe violations initially or after the name error | none: accessibility verification only | web/tests/register-asset.spec.ts |

## Planned changes
- web/package.json
- web/package-lock.json
- web/index.html
- web/vite.config.ts
- web/playwright.config.ts
- web/tsconfig.json
- web/src/main.tsx
- web/src/App.tsx
- web/src/api.ts
- web/tests/register-asset.spec.ts

## Sources
- knowledge/user-stories/CSX-3.md
- knowledge/user-stories/CSX-2.md
- knowledge/data-model/data-model.md
- knowledge/design/web.md
- knowledge/ui-ux/README.md
- knowledge/ui-ux/screens/register-asset.md
- knowledge/context/README.md
- knowledge/stack.md

## Questions
- (none)
