# Cabinet Assets Implementation Plan

> Execute inline in this session using the existing working tree; preserve all prior uncommitted changes. User confirmed single-cabinet binding with column used as a filter. No remote writes are included in this task.

**Goal:** Add a cabinet asset palette component, cabinet inspector binding, occupancy-colored card and read-only drill-down dialogs.

**Architecture:** Pure configuration/capacity model, a read-only authenticated API adapter, and focused editor/runtime components. Reuse httpsend, antd Modal, popup palette and CSV escaping. Cabinet IDs and credentials never enter click-event command handling. Use current configured main API only; do not forward current-session credentials to arbitrary hosts.

**Tech Stack:** Existing React 18, Konva Html, antd, JS and offline SVG. No dependencies or migrations.

## Confirmed contract and semantics

Server source was inspected read-only via SSH on 192.168.0.22. GetCabinetListKey returns data.info (ComboBox all); GetCabinetDetailKey accepts id; GetCabinetUKey accepts id and returns one record per U position including ULocation, CabinetId, AssetsId, UStatus, AssetsNumber, AssetsDescribe, BrandModel, ip, SerialNumber. GetAssetVisualizationKey accepts CabinetId and returns RatedU. GetAssetsAllDetailKey accepts id and returns an allowlisted detail object. All asset routes require the existing session token. Anonymous probes returned code 300; do not introduce authentication bypasses or embedded credentials.

Remaining U is usable unallocated U: null/empty UStatus and no AssetsId. Reserved, maintenance, disabled and rented positions count as occupied/unavailable. Total capacity comes from RatedU, never from the number of asset rows. Duplicate, missing, invalid or conflicting U positions make capacity unknown and gray; still allow inspection of returned asset records. Multi-U assets appear once, with occupied positions grouped by AssetsId. Zero capacity is unknown rather than 0% used. Threshold boundaries: <=50 green, >50..70 yellow, >70..90 orange, >90 red.

## Tasks

- [x] Model and API: create Page/cabinetAssets.js and Page/cabinetAssetsApi.js plus tests. Implement normalizeCabinetConfig, normalizeCabinetCatalog, summarizeCabinetSlots, capacityColor and loadCabinetSnapshot. Test boundaries, zero capacity, asset grouping, reserved slots, duplicate/missing U, wrong-cabinet rows, pagination shape, authenticated read-only routes and errors. Example: `expect(summarizeCabinetSlots([{ULocation:1,AssetsId:null,UStatus:null}],1,'7').free).toBe(1)`; a duplicate must produce `valid:false`.
- [x] Editor: create CabinetAssetsEditor.js and shared CSS. Load the catalogue, filter by server/area/column, choose one cabinet, retain saved selection during failures, clear binding on explicit filter change, validate ascending thresholds and hex colors. Test refresh, stale requests, focus preservation, JSON round trips and independent instances.
- [x] Runtime: create CabinetAssetsControl.js. Design mode shows a labeled example and performs no API requests. Preview polls at configured 15/30/60 seconds (default 60), pauses when hidden, deduplicates requests, clears obsolete results on binding change and marks failed refresh stale/gray. Clicking opens a centered antd modal with summary, descending U positions, searchable/sortable asset list and safe CSV export. Detail loads on demand for asset IDs already present in the current cabinet, uses an explicit field allowlist and React text escaping, and keeps the cabinet dialog open on close. Test asynchronous switch races, load failure, missing login, drill-down, search and safe CSV.
- [x] Integrate: append one BasicComponents.json entry named `__i18n__.cabinetAssets.title` with className `cabinetAssets`, default 220x132, attrs.cabinetAssets config. Add a local rack SVG and paletteIcons mapping. Integrate Html+Rect in ConElement (pointerEvents none, designMode) and PreviewElement (interactive), and add a stable-key CabinetAssetsEditor plus popup appearance in ElementAttr. Extend both dictionaries only; other source contains no CJK. Verify through actual inspector/palette integration.
- [x] Verify and deliver: run targeted new tests plus regulator/data-details regressions, check:no-cjk, git diff --check, production build with PUBLIC_URL=/VIBuilder and CI unset. Use local synthetic fixture/browser to inspect card/dialog/asset details and failure states. Capture screenshots. Package a full offline VIBuilder directory with the extra SVG using existing full-package tools; verify archive hashes, empty site-data directories and migration/rollback locally. Write release record with actual evidence and residual production acceptance boundary.

Final follow-up on 2026-11-17: verified build/source manifests remained unchanged; both final archive SHA256 values match the prior verification. Actual designer browser clicks changed the selected bound cabinet from the standard 220x132 preset to the 25-column 70x96 preset, retaining cabinet ID 7 and enabling compact/dark mode. Browser console errors: none. Evidence: output/cabinet-assets-20261116/inspector-preset-evidence.json and inspector-preset.jpg. Production remains unmodified; real session permissions and field acceptance remain pending.

## Scope and boundaries

No inventory mutations, installation/uninstallation, asset editing, device control, database writes or remote deployment. Power/load/cooling metrics, whole-column controls, capacity history and asset alarms require separate verified interfaces and are future enhancements. This release uses existing asset authorization; users without a valid asset session see a login/permission error. Build/resource verification and local fixtures do not substitute for production UI/device acceptance.

## User steering during development

Multi-widget visual consistency is required. Add fill/dark appearances, a compact layout, fixed title/value/percentage positions, equal corner radii, tabular numerals, name ellipsis with full hover title, and an occupancy meter. Retain single-cabinet binding and the original fill default. Provide standard and compact dimensions as inspector guidance.

## 25-column requirement

User requires up to 25 adjacent cabinets per row. At a 1920-wide design surface use 70x96 tiles, 4px gaps (1846px total), a two-line name/percentage header, remaining-U number and meter. Add an inspector size preset and normalize canvas transforms to actual child dimensions so fonts remain legible. Keep a full hover title and detail dialog. Limit cabinet API transports to six with an abortable 20-second timeout that begins when dequeued, and deduplicate simultaneous reads of the same cabinet/session. Verify 25 distinct cabinets and 50 tile instances locally; this is not a production load test.
