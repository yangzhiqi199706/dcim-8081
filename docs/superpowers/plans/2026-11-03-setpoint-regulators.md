# Temperature and Humidity Regulators Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Existing user workspace is the named target; preserve all previous alarm-status edits and do not commit or deploy.

**Goal:** Add temperature and humidity regulator basic components using the agreed controller design, configurable tiers and independently bound commands.

**Architecture:** A shared normalized configuration/model and editor drive two palette entries. A shared runtime component loads current-device data with existing `loadDetailRows`, uses existing bcrypt credential helpers, shows a card-centered confirmation, submits one configured command through `httpsend`, and waits for actual readback before updating displayed values. The runtime owns polling; existing generic PreviewDeal and source grouping do not need a new binding type.

**Tech Stack:** React 18, Konva Html bridge, existing antd Select, local CSS/SVG, existing API and i18n dictionaries. No new dependencies or CDN.

## Task 1: Configuration and editor

Files: create `wwwroot/src/Page/setpointRegulator.js`, `setpointRegulator.test.js`, `SetpointRegulatorEditor.js`, `SetpointRegulatorEditor.test.js`, `SetpointRegulatorEditor.css`.

- [x] RED: tests for default temperature 16..28, humidity 40..80 by 5, all commands empty; numeric/zero/decimal tiers; sorting and duplicates; adjacent configured tiers; independent command identity; normalize roundtrip and saved labels; input validation; editor add/delete and at-least-one tier.
- [x] GREEN: export `createRegulatorConfig(kind)`, `normalizeRegulatorConfig(value, kind)`, `regulatorNumber(value)`, `getRegulatorTarget(config,current,direction)` with the configuration contract below.
- [x] Build controlled editor with source host, device select, value/state bindings, state enum on/off text, show/hide state, add/delete numeric tier, tier-command mapping from selected device CommandData, confirmation checkbox, password settings via existing prepareCommandPassword helper.
- [x] Verify tests before handoff; no i18n edits in worker-owned files. Missing metadata must retain saved bindings and show retry, never silently rebind or send.

Contract:

```js
const config = {
  kind: 'temperature', title: '', sourceHost: '', deviceId: '', deviceName: '',
  valueBinding: null, stateBinding: null, showState: true, onValue: '1', offValue: '0',
  tiers: [{ value: 16, command: '', label: '' }], confirm: true, password: null
};
// bindings: {name,cmdtype}; command strings are preserved verbatim.
// Editor props: {value,kind,onChange}; normalized onChange receives full config.
// Model kind argument is authoritative; humidity tiers must be within 0..100.
// getRegulatorTarget returns a tier object or null and never skips an unbound adjacent tier.
```

## Task 2: Runtime and device interaction

Files: create `regulatorApi.js`, `regulatorApi.test.js`, `RegulatorControl.js`, `regulatorRuntime.test.js`, `RegulatorControl.css`.

- [x] RED: tests for missing/offline/stale readings, exactly one command, failed response, no duplicate submission, cancellation/signature changes, card-centered confirmation, state hidden without layout gap, password verification, and actual readback updates.
- [x] GREEN: runtime accepts `{config,kind,width,height,designMode,useSlaveId}`. Design mode uses clearly static sample display and has pointer events disabled by ConElement.
- [x] API reads selected-device parameter rows through existing loadDetailRows; use exact name/command identities and selected source host. Missing/invalid/older-than-60-second setpoint or offline/unknown device disables writes. Poll after completion every 5 seconds; suspend writes on failed refresh. No automatic resend/retry on unknown command outcome.
- [x] Submit `CreateDeviceCommandSendKey` with `{DevID,Command,RecvData:'',SendState:'0'}` to selected host. If slave routing is enabled, resolve selected device metadata and its ServerCode using existing GetServerListKey contract; send to slave first and record parent only after success. Check each API response code; do not claim physical execution from queue acceptance.
- [x] Capture configuration signature and request target; clear pending on config/source change. Recheck valid binding/current reading before sending and use a synchronous busy lock. Submitted state waits for fresh readback; retain displayed actual value until it arrives.
- [x] Reuse bcrypt verification/preparation; never display or log credentials or raw backend records. Confirmation is an absolute overlay within the regulator card, not the viewport. Restore keyboard focus and support Escape/cancel.

## Task 3: Designer integration and resources

Files: modify `Data/BasicComponents.json`, `ConElement.js`, `PreviewElement.js`, `ElementAttr.js`, palette icon resolution, `i18n/dictionaries/zh-CN.js`, `en-US.js`; create local regulator SVG icons.

- [x] Add two independently named palette entries with first child `className:'setpointRegulator'`, `attrs.kind`, width 300, height 430, and `attrs.regulator` configuration at module level.
- [x] Use Html in preview and a pointer-events-none Html in design with matching Konva Rect bounds; keep normal drag/select/resize flow.
- [x] Inject editor for this child type ahead of generic module attributes, preserving existing data-details/alarm modules and previous fixes.
- [x] Register distinct semantic offline icons and all English/Chinese labels via i18n; default show no actual bound device/command.

## Task 4: Verification and delivery

- [x] Spec review followed by independent code-quality review; resolve important findings and reverify.
- [x] Run new tests and relevant existing alarm/data-text, preview, palette and inspector tests; separately identify the six pre-existing failures in the untracked data-text fallback suite.
- [x] Run `npm run check:no-cjk`, `git diff --check`, and `NODE_OPTIONS=--openssl-legacy-provider PUBLIC_URL=/VIBuilder npm run build`.
- [x] Use a local fixture/browser to verify both palette names, editor persistence, per-tier commands, independent instances, hidden state and centered modal. Fixtures must not send production commands.
- [x] Produce source modification record, verification evidence and hashed incremental bundle. Do not deploy; real device/production acceptance remains unverified.

## Completion evidence

14 focused suites / 127 tests passed. Build exit 0 with three pre-existing lint warnings. Spec and quality reviews passed after enum/raw-value, invalid-password and expired-routing guards were corrected. Final production build was tested with localhost fake devices only: one temperature and one humidity queue submission, then observed readback. No production deployment or real-device acceptance. Delivery and hashes: `output/regulators-20261103/`. Windows model and runtime filenames deliberately differ beyond capitalization.
