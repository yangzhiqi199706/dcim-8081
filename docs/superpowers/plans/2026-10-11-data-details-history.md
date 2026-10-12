# Data Details History Implementation Plan

> Execute tasks sequentially in the current authorized workspace; preserve existing changes.

**Goal:** Open historical trends from device and parameter-group detail rows, switch preset/custom ranges, zoom the curve and inspect actual numeric sample statistics.

**Architecture:** Add explicit source/device/command/parameter identity to loaded rows. A dedicated history loader validates ranges and pages the existing APIs, filters records by full identity and time, preserves missing samples as gaps, and rejects nonnumeric values. A nested modal owns history requests and ECharts lifecycle independently of realtime polling. Ignore obsolete responses and stop paging when the modal closes. Use local ECharts only.

**Tech Stack:** React 18, existing Ant Design modals, bundled ECharts 5, httpsend, dictionaries and Jest.

## Verified contracts

- `GetHistoryAlarmsKey`: POST `DevID`, `startDateTime`, `endDateTime`, `pageNo`, `pageSize`; response `data.info` and `data.page` (`p_n`, `total`, `p`). Rows expose `DevID`, `CommType`, `Data`, `create_time`. Command selection must also be checked client-side.
- `GetParamDayListKey`: paginated `ParamId`, `Day`, `Result`. Current server ignores `ParamIds` and date filters; filter again client-side and show the daily-aggregation label. Avoid unbounded ComboBox=all calls.
- No new backend endpoint, dependencies or saved event schema changes.

## Tasks

- [x] Write and run failing tests for source/command-aware row identity, numeric/unit parsing, ranges, device/custom history, sorted timestamps, duplicates, missing values, pagination, limits, failures and cancellation.
- [x] Implement `dataDetailsHistory.js` and extend loaded rows with history identity. Query at most 10 pages / 10,000 raw records; show a limitation notice rather than imply complete results. Validate custom ranges at most 31 days and prevent future queries.
- [x] Add failing UI tests for row actions, presets, custom validation, failure/retry, obsolete responses and chart disposal.
- [x] Implement `DataDetailsHistoryDialog.js` and local chart component. Default 24h; presets 1h/24h/7d; custom start/end. Add min/max/mean/latest and sample count, ECharts slider/inside zoom and an accessible sample table toggle. Keep tooltips rendered as text to avoid HTML injection. Use separate modal depth and preserve the parent query/scroll state.
- [x] Add Chinese/English dictionaries and responsive styles. Non-numeric records are omitted with an explicit notice; missing numeric readings remain gaps.
- [x] Run focused/full regression tests, no-CJK/whitespace checks, production build and browser checks for device and daily custom trends, range selection, errors and responsive layout.
- [x] Back up and publish to `192.168.0.22:/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/`. Verify hashes and HTTP assets, preserve runtime/images/pages, capture test screenshots and report.

## Review and verification

- Full regression: 74 suites / 328 tests passed. Final affected tests after the date-input fix: 5 suites / 45 tests passed.
- Production build completed; only the two pre-existing no-control-regex warnings remain. Source-language and whitespace checks passed.
- Date inputs require `onInput` as well as `onChange` to synchronize native date editing consistently. Reproduced in browser and covered by a failing/passing regression.
- Review: source/command identity is carried explicitly; obsolete range responses are ignored; pagination stops on cancellation and has hard limits; rich-text tooltips avoid HTML injection; chart instances/observers/listeners are disposed on close. No new dependency or saved-event schema change.
- Browser checks: numeric history/gaps, curve slider zoom, preset ranges, custom invalid/valid queries, failed request and retry, 100-row sample pagination, daily custom history, Escape close retaining parent search.

- Responsive browser QA passed at 1440x900, 670x668 and 520x740. Numeric gaps and range controls remained usable.

## Deployment

- Target: `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder`
- Backup: `/dcim/admin/localhost_8086/wwwroot/deploy-backups/VIBuilder/20261011-122324-data-details-history`
- Verified SHA256 for 42 files and HTTP content for 25 entry/static files. Existing runtime settings, images and pages were preserved.
- Screenshot: `output/data-details-history/device-trend.png` (fixture data). Browser error log was empty; temporary browser and fixture server were closed.
