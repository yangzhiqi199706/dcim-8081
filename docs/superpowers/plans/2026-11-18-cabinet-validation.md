# Cabinet Preflight Checks

Execute inline and retain all previous changes/packages. Extend the existing manual preflight without changing save, publish or asset workflows. All cabinet findings are warnings because intentional duplicate views and unbound templates remain supported.

- [x] Add failing integration tests through validatePageElements for unbound/invalid cabinet IDs, all duplicate members and original indices, explicit invalid display settings, compatible absent defaults and non-cabinet isolation. Check no input mutation.
- [x] Implement focused cabinetValidation.js and integrate its findings into pageValidation.js; add bilingual labels and a modal localization/location regression. Do not query a server or claim catalogue availability.
- [x] Run cabinet and preflight regressions, no-CJK/diff/build checks; verify manual preflight and locating in a local browser fixture. Generate source/build manifests and an independent full replacement with archive/data-preservation/rollback checks and release notes. No deployment or real asset writes.

Completed: tests, source/build checks, local browser preflight/location, archives and migration/rollback verified. No deployment; no real catalogue/permissions or server save acceptance.
