# Data Details First Enhancement Implementation Plan

> Execute sequentially using the existing workspace and authorized deployment target.

**Goal:** Add automatic refresh, exception filters, and device overview to existing device and parameter-group detail cards.

**Architecture:** Extend the read-only detail loader with per-value timestamps and device summaries. Keep freshness separate from alarm status. Use a completion-based timer in the dialog to avoid overlapping requests, preserve search/scroll during refresh, ignore stale responses, and stop network polling when paused, hidden or unmounted; keep a local freshness clock while visible. Reuse existing APIs, dictionaries and CSS.

**Tech Stack:** React 18, Ant Design Modal, existing POST read APIs, Jest, local SVG/CSS.

## Verified backend contract

- `dcim-device.DeviceStatus`: schema comment specifies `0=offline`, `1=online`. Other values are unknown.
- `GetDevCommandListKey` exposes `LastValueSaveTime`, `LastCommandTime`, `update_time`. Only `LastValueSaveTime` is a data timestamp; command/config modification times must not imply new data.
- Legacy `DeviceLastDataArr` packets may have no timestamp. Unmatched parameters retain unknown timestamp.

## Tasks

- [x] Add failing data tests for packet timestamp preservation, timestamp parsing, unknown/future dates, stale/alarm filtering, offline state and alarm counts.
- [x] Extend `dataDetails.js` with timestamp utilities, independent freshness filtering and source-aware overview summaries without changing saved event configurations.
- [x] Add failing UI tests for 5/10/30-second refresh, pause/resume, no overlapping requests, timer cleanup, hidden tabs, search preservation, failure and stale-response handling.
- [x] Extend `DataDetailsDialog.js` and `DataDetails.css`: overview, device alarm badges, search/status filters, configurable freshness threshold, alarm-first toggle, interval and pause controls, successful refresh time, collection time column. Device overview is scoped to device mode; parameter mode retains filters/refresh.
- [x] Add Chinese and English dictionary entries. Default polling is 10 seconds; default stale threshold is 5 minutes, adjustable to 1/5/10/30 minutes. Unknown timestamps never count as stale.
- [x] Run focused and affected regression tests, source-language/whitespace checks and `/VIBuilder` production build. Verify fixture UI including scrolling and automatic refresh.
- [x] Back up and deploy to `192.168.0.22:/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/`, preserving existing pages/images/runtime settings; verify file hashes and HTTP responses. Capture a screenshot and report results.

## Verification

- Full regression: 72 suites / 312 tests passed before the summary-count optimization.
- Final affected tests: 3 suites / 30 tests passed, including completion-based 30-second polling and slow-response preservation.
- Source-language and whitespace checks passed. Production build completed; the two existing no-control-regex warnings remain unchanged.
- Browser fixture verified device overview, alarm badges, alarm-first order, all exception filters, adjustable threshold, parameter groups, 5-second automatic refresh, pause, native wheel scrolling and preserved search/scroll. Checked desktop 1440x900 and compact 670x668 layouts.
- Clock refresh continues locally while paused so data can still become stale; it does not send requests.

## Deployment

- Target: `/dcim/admin/localhost_8086/wwwroot/public/VIBuilder`
- Backup: `/dcim/admin/localhost_8086/wwwroot/deploy-backups/VIBuilder/20261011-120213-data-details-v1`
- SHA256 verified 42 files; HTTP verified 25 entry/static assets. Existing runtime settings and images were preserved.
- Screenshots: `output/data-details-v1/device-overview.png`, `output/data-details-v1/parameter-groups.png` (fixture data).
