# Cabinet Asset Operations Implementation Plan

**Goal:** Merge continuous multi-U occupancy into one visual asset and provide repair registration / off-rack return through existing asset workflows.

**Architecture:** Keep capacity accounting per U and asset-list deduplication unchanged. Add a pure contiguous-block model and focused operation API/form modules. Read current asset, grounding record and cabinet membership before showing or submitting an action. Reuse authenticated httpsend, existing CreateRepairPlanKey and SubmitReturnAssetKey; preserve department/person selection, repair types FR/DF and old/new return location. No new authentication, SQL or backend deployment. No live asset mutations in verification.

**Tech Stack:** Existing React/antd, local CSS and bilingual dictionaries. Execute inline in the current dirty tree; preserve other work. Do not commit or deploy unless requested for this update.

- [x] Write failing tests for multi-U blocks: contiguous asset U positions merge; different assets, empty U positions and gaps never merge; all original U labels remain visible. Implement buildCabinetUBlocks and the spanning rack grid in CabinetAssetsControl/CabinetAssets.css.
- [x] Write operation API tests for existing auth, matching cabinet/grounding IDs, non-F/repair states, lookup failures, required fields, final fresh read, duplicate submit lock, response failures and ambiguous transport outcomes. Add cabinetAssetOperations.js; extend only read-route whitelist in cabinetAssetsApi.js. Writes use a separate fixed action mapping and payload allowlists. Invalidate shared cache and notify all instances after success.
- [x] Write component tests for repair/off-rack forms and staged confirmation. Add CabinetAssetOperationDialog.js with department/person lookups, repair date/type/handler/fault description and old/new return warehouse selection. Display action summary before explicit confirmation. Disable all write triggers when data is stale, loading or invalid; preserve errors and avoid automatic retries. Integrate actions in asset table/detail and add dictionary keys.
- [x] Run targeted tests and existing cabinet/regulator/data-details regression, check:no-cjk and diff checks. Build /VIBuilder. Verify grouped U display, staged forms, synthetic successful writes and failures in the local browser; never submit operations against real server assets.
- [x] Review final diff and package this version separately with hashes, screenshots, test evidence and documented production-acceptance limits. Keep the prior deployed archive unchanged.

Contract evidence: output/cabinet-assets-20261116/operations-contract (read-only download on 2026-11-17). Original repair form uses CreateRepairPlanKey with AssetsId, FR/DF, RepairTime, RepairEmp, DeptId, EmpId, FaultDescribe; off-rack form uses SubmitReturnAssetKey with grounding id, AssetsId, type=offback, StoreLocationId and EmpId. Return closes the grounding record and releases every U belonging to the asset. Physical RFID/U-controller operations remain part of the existing asset-management workflow; this component does not issue hardware commands.

Known backend boundary: existing write routes enforce their current authentication/business checks. Frontend fresh reads are usability safeguards, not new server-side permission or transaction guarantees. Concurrent modifications after the final read and transport timeouts require verification against existing business records.

Completion: 18 suites / 147 tests passed, source/build checks passed, local synthetic browser and archive/migration/rollback checks passed. Final archives and release record are under the existing package directory. No production changes were performed for this feature revision.
