# Cabinet Asset Move Plan

Implement same-cabinet repositioning and cross-cabinet moves inside the same server/area using the existing transactional ChangeAssetsLocationKey route. Do not use ChangeGroundingAssetsKey, which does not synchronize U occupancy. Preserve owner and size; reject repairs, ambiguous/non-contiguous source positions, foreign areas and occupied destinations. Overlapping positions of the same installed asset may be reused for an in-cabinet shift. Recheck source/target and grounding ID before an explicit confirmation; refresh both cabinets after the attempted mutation. Existing server authorization and concurrency semantics remain authoritative. No backend changes, deployment or real asset writes.

- [x] Write failing tests for recommendation overlap, no-op exclusion, exact source/target scope, conflicts and final fresh reads. Implement focused API/model module.
- [x] Add tested dialog for destination filtering, U span selection, review and explicit submit; integrate in asset table/detail and bilingual dictionary.
- [x] Run focused and existing regressions, source checks, dependency audit and production build. Browser tooling is unavailable in this turn; document this acceptance gap instead of asserting browser verification.
- [x] Produce independently verified full replacement, source/build hashes, archive/migration/rollback checks and release notes; retain previous archives.
