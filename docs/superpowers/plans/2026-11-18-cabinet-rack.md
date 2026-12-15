# Cabinet Racking Plan

Implement the next agreed slice: continuous free-U recommendations and a staged racking flow for existing pending outbound assets. Preserve previous features and dirty work; no deployment or real asset mutations in this task.

- [x] Add failing tests for strict height validation, fragmented free runs, unavailable slots and unknown capacity; implement a pure recommendation model.
- [x] Add pending outbound list and context APIs using GetAssetsPutoutListKey, PutoutWay=W, PutoutStatus=false, cabinet server/area filters and pagination. Recheck raw asset W state, no current grounding, matching pending record and fresh contiguous free positions before CreateGroundingAssetsKey. Reuse mutation/session/uncertainty guards and validate responsible department/person. Height is authoritative from the asset candidate, never a silent 1U fallback.
- [x] Add a focused dialog with candidate search/pagination, asset selection, recommended start/end U, department/person, review and explicit final submit. Integrate a toolbar action and empty-U entry; do not conflate hardware/physical moves with database racking.
- [x] Test existing and new flows, check i18n/diff, build, browser-verify synthetic racking; test stale-position failures in API regression, then produce a separately verified full replacement package and record production boundaries.

Contract: current read-only source in output/cabinet-rack-20261118/contract. CreateGroundingAssetsKey uses low-to-high ULocation..ULocation+UHigh-1 and checks all slots for blank UStatus/AssetsId; body includes AssetsId, PutoutId, CabinetId, ULocation, UHigh, EmpId and existing number/description. Asset status before racking is W. Existing backend transaction and permission semantics remain authoritative; no hardware commands or backend changes are included.

Completed with 22 suites / 166 tests, build and internationalization checks, synthetic browser flow, archive inventories and migration/rollback checks. No deployment or real asset mutations.
