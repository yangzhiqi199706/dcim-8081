# Cabinet Batch Generation Implementation Plan

> Execute inline, preserve all dirty work and earlier archives. No deployment, page save or real asset mutation.

**Goal:** Add preview-then-confirm generation of independent cabinet widgets, up to 25 per row and 100 per operation.

**Architecture:** A pure layout/generation module builds clean widgets from the shipped cabinet template, copying only normalized display settings and popup color from the selected source. A modal loads the existing cabinet catalogue, requires server/area scope, filters column/name and excludes already bound cabinets. The active DesignerApp callback rechecks the selected source, duplicate bindings and current canvas bounds, synchronizes Konva geometry, appends once and records one undo snapshot. ElementAttr forwards the entry through CabinetAssetsEditor; the legacy Home has no batch entry.

**Tech Stack:** Existing React/antd, bilingual dictionaries, local CSS, Jest and Playwright CLI; no new dependencies or endpoints.

- [x] Write failing cabinetBatch.test.js tests for natural ordering, 25-column fit at 1920px, 26th item wrapping, scope/ID/count/bounds rejection, duplicate skips, independent IDs/config objects, clean ungrouped shapes and unchanged original source.
- [x] Implement cabinetBatch.js with `planCabinetBatch(catalog, ids, options, context)` and `createCabinetBatch(source, catalog, ids, options, context, createId)`. Validate positive integers, max 25 columns/100 selected, same server/area and exact current catalogue membership. Return a layout error before any canvas edit.
- [x] Write failing modal/editor interaction tests for required scope, filtered select-all, existing bindings disabled, invalid geometry, preview without creation, back/cancel and single explicit creation. Implement CabinetBatchDialog.js and bilingual text/CSS. Keep selection local; no page or API writes.
- [x] Integrate active DesignerApp/ElementAttr/CabinetAssetsEditor. Recheck single selection and simulation state; sync live geometry, build against current images/size, append once, push one history snapshot and select the new widgets. Verify actual designer generation, one-step undo and preview serialization/reload in a local fixture. The active designer has no redo; server-side page-save/reload is outside this phase and is not claimed.
- [x] Run cabinet regressions plus relevant designer/undo/persistence checks, no-CJK/diff/build. Capture browser evidence for 25-column layout and failure states. Generate source/build manifests, a new independent full package and archive/data-preservation/rollback verification, and write release notes with actual limitations.

Default dense layout uses 70x96, horizontal gap 4 and vertical gap 12; start X=32 and Y below the source widget when space allows, otherwise a validation message asks for another location. Existing widgets are retained; the preview shows exact dimensions/coordinates before confirmation. A generated control remains single-cabinet bound and independently editable. Catalogue changes after loading are handled by existing runtime binding/error behavior; this is a canvas convenience feature, not inventory provisioning.

Completion: 32 suites/199 tests, source checks/build, local browser generation/undo/preview reload, archive and migration/rollback checks passed. Server save/reload, narrow-screen visual and production acceptance remain outside verified scope. No deployment or real asset writes. Evidence: output/cabinet-batch-20261118/.
