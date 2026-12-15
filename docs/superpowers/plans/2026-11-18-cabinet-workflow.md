# Cabinet Workflow Implementation Plan

**Goal:** Complete cabinet asset status filters, server operation history and repair finish/return stages.

**Architecture:** Retain the existing U summary and mutation guards. Load pending repair metadata only for cabinet assets in maintenance while the dialog is open; maintain installed/reserved states from the authoritative U grid. Show unknown on failed/ambiguous metadata. Add paginated asset change/repair history for a selected current-cabinet asset. Finish FR repairs through FinishRepairPlanKey; finish DF to returning, then confirm return through ReturnFacilityRepairKey. Always re-read membership, current raw asset, grounding and repair record before each mutation. Existing backend permissions and state transitions remain authoritative. No backend changes or production writes.

**Tech Stack:** Existing React/antd, httpsend, local CSS, bilingual dictionaries and existing tests. Execute inline and preserve all dirty work. New package is independent of previously delivered/deployed archives.

- [x] Add failing model/API tests for status resolution and filters, per-asset pagination, exact asset IDs, ambiguous pending records, auth/load failures, finish/return sequencing, fresh-state changes and required finish fields.
- [x] Implement cabinetAssetWorkflow.js; extend only the read-route whitelist and reuse shared mutation locking/uncertainty guards in cabinetAssetOperations.js. Use fixed write route and payload mappings.
- [x] Add failing UI tests and implement CabinetAssetWorkflowDialog.js for change/repair record tabs with pagination, errors/retry, finish form and explicit confirmation. Keep finish/return separate and disallow stale/incompatible records.
- [x] Add cabinet asset status column/filter, abnormal-only filter, state labels on U blocks, filtered CSV status, history/workflow actions in table and asset detail. Load maintenance metadata within the cabinet popup only and discard results for obsolete snapshots.
- [x] Run targeted plus existing regressions, check:no-cjk, diff check, dependency audit, production build. Verify synthetic FR finish, DF finish/return, history pagination, filter and failure cases in browser; do not mutate live assets.
- [x] Package a full offline VIBuilder replacement with verified build/source inventories, archive hashes, migration/rollback exercise, screenshots and release boundary.

Contract evidence: output/cabinet-workflow-20261118/contract, freshly downloaded read-only from 0.22. GetAssetChangeInfoKey exact-filters AssetsId and returns data.info/page. GetRepairPlanKey exact-filters AssetsId/PendingOnly and returns data.info/page. GetRepairPlanDetailKey accepts id. FinishRepairPlanKey accepts RepairId, RepairStatus=true, FinishDate, Result. ReturnFacilityRepairKey accepts RepairId. For grounding DF, backend service validates original snapshot and U membership transactionally; FR uses the existing legacy finish handler. Client checks do not replace server authorization or fix legacy transaction semantics.

Completion: 20 suites / 160 tests; check:no-cjk, diff check and production build passed. Synthetic browser verified status filtering, history pagination, distinct FR finish and DF finish/return transitions, plus rejected mutations. Final archives passed per-file and migration/rollback checks. No production writes or deployment performed.
