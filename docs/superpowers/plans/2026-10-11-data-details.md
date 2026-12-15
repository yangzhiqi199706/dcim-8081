# Data Details Implementation Plan

**Goal:** Add a saved button click event that opens a centered, searchable data table for multiple devices or named parameter groups.

**Architecture:** Keep the existing `clickEvnt` array and add `{ dataDetails: { mode, devices, groups } }`. Extract configuration UI, read-only data loading/normalization, and runtime modal into dedicated files. Reuse `httpsend.getDataFrom`, existing protocol decoding, Ant Design, and local CSS. No new dependencies or deployment is required for this request.

**Tech Stack:** React 18, Ant Design 5, existing POST APIs, Jest through react-scripts 2.

## Tasks

- [x] Write failing tests for all command packets, zero/false values, unit and enum decoding, missing data, source isolation, search and validation.
- [x] Implement `wwwroot/src/Page/dataDetails.js`: configuration normalization, catalog options, runtime rows, parallel read-only API requests and partial failure reporting.
- [x] Write failing UI tests for device tab switching, search, refresh, closing, and ignoring stale responses.
- [x] Implement `DataDetailsEditor.js`, `DataDetailsDialog.js`, and `DataDetails.css`. Editor supports multi-device selection and adding, renaming, removing groups with multi-parameter selection. Modal uses a body portal, bounded height and native overflow scrolling.
- [x] Integrate the event type, saved configuration and validation into `ElementAttr.js`; integrate runtime dispatch into `PreviewElement.js` before device-command handling. Add all text to the Chinese and English dictionaries.
- [x] Run focused and regression Jest tests, `npm run check:no-cjk`, `git diff --check`, and a production build. Inspect an actual browser with controlled API fixtures for both modes, modal geometry, scrolling and saving/reopening.
- [x] Review changes for regressions, races, safe rendering, and existing event compatibility. Report implementation and verification without claiming remote deployment.

## Verification cases

Device mode must show every available data key from all command packets, distinguish repeated names by command type, display missing devices without inventing normal status, and preserve configured tab order. Parameter mode must preserve group membership, device/custom parameter identity and source host across JSON serialization. Search must be case-insensitive and match partial metric/device names. Switching tabs or closing during a request must prevent its result from replacing the active view. Failed refresh must display a failure state; failed alarm lookup must show unknown status.

## Results

- Full regression: 71 suites and 300 tests passed. Focused data-details verification: 22 tests passed after the final row-label adjustment.
- Production compilation, source-language check and whitespace check passed. Existing control-character regex and legacy toolchain warnings remain.
- Local browser fixtures verified centered modal, 85 scrollable device rows, zero values, alarm status, device/group tabs, fuzzy search, parameter selection, and saving/reopening group configuration.
- Replaced MUI icon barrel imports with equivalent direct imports in six existing components to avoid loading thousands of unused icon modules during cold tests/builds.
- No remote deployment, production API writes or Git commit performed.
