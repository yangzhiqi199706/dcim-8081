# Cabinet Space Planning Implementation Plan

> Execute inline in this session; preserve the existing working tree and previous releases. No remote deployment or real asset writes.

**Goal:** Find continuous free U ranges by requested height and locate assets/ranges in the existing cabinet diagram.

**Architecture:** Reuse recommendCabinetPositions and the authoritative cabinet snapshot. A focused CabinetSpacePlanner owns the height and selected candidate; CabinetAssetsControl owns snapshot-scoped highlight and scroll refs. Opening the existing racking dialog passes only preferredStart: inventory selection, real asset height, final rechecks and confirmation remain unchanged. No new requests, persisted configuration or dependencies.

**Tech Stack:** Existing React, antd, local CSS, bilingual dictionaries and Jest/jsdom.

- [x] Add CabinetSpacePlanner.test.js before implementation. Check 2U candidates exclude reserved positions, decimals/zero/out-of-range input is rejected, overlapping starts are labeled as alternatives, selection highlights without writes, and loading/stale refresh clears the choice. Run with `node node_modules/react-scripts/bin/react-scripts.js test --watch=false --runInBand --runTestsByPath src/Page/CabinetSpacePlanner.test.js` and record expected missing-feature failure.
- [x] Implement CabinetSpacePlanner.js with height input, available-start count, bounded scrollable candidate list, explicit locate and existing-rack entry. Use `recommendCabinetPositions(summary, height)`; accept only positive integer input up to summary.total. Add bilingual text and scoped responsive styles. Run the focused test to green.
- [x] Add parent integration tests before editing CabinetAssetsControl.js. Verify a multi-U asset locator highlights all occupied U and scrolls without opening details; range selection highlights exactly the requested free U; refresh/loading/invalid layout removes highlight; racking opens only after explicit click. Add snapshot-scoped state and refs without changing the 25-column tile or mutation logic. Run the focused integration suite to green.
- [x] Run cabinet and existing relevant regressions, check:no-cjk, diff check and production build. Attempt local browser validation via available Playwright CLI; record actual availability and never substitute jsdom for browser acceptance. Record source/build hashes and produce a new independent full offline package, archive/data-preservation/rollback checks and release notes. Retain all earlier packages; do not deploy.

Acceptance boundaries: recommendations are alternatives, not reservations or a count of simultaneously installable assets. No planning cache across loading, invalid/failed snapshots or cabinet changes. Permission and occupancy remain enforced by the existing racking flow/backend. Browser and real-site acceptance must be reported separately.

Completion: 26 suites/178 tests, source checks, build and local browser cases passed. Archives, data migration and rollback verified. No deployment or real asset writes. Evidence: output/cabinet-space-20261118/.
