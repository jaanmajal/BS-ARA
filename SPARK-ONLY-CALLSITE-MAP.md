# Plan B2 Spark-only client call-site map

Source reviewed: `feature/plan-b2-autonomous-marshal`, `mobile/race-operations.js`, `marshal.html`, `mobile/marshal-reservations.js`, `operations/engine.cjs`, `operations/unlock.cjs`, and `firebase_rules_v29.json`.

This is a source inventory, not a statement that the Spark rewrite is implemented.

## Client-to-operation call sites

The following line numbers refer to the reviewed `mobile/race-operations.js` source snapshot. Re-check them if that file changes.

| Operation | Client line | Current backend/data effect |
|---|---:|---|
| status | 118, 205, 222 | Fetch mode, reservation, lock and review state |
| reserve | 130 | Claims a new SS reservation for the current Marshal session |
| sync | 140 | Sends locally stored result and penalties for validation/official persistence |
| rotate | 161 | Changes group rotation and creates next SS visit |
| releaseMarshal | 198 | Requests the original phone to confirm release while idle; separate direct RTDB handshake |
| recoverLock | 235 | Main retires stale session and removes exact stale stage lock |
| finish | 248 | Main confirms receipts/results and closes reservation |
| replace | 259 | Main revokes old device and assigns remaining roster to replacement device |
| resolve | 268, 272 | Main archives/reviews conflict |
| import | 285 | Main imports official result rows |
| manual | 315 | Main submits manual result |
| mode | 346, 351 | Main changes A to B one-way after readiness checks |

The separate `unlockStage` operation is called by `marshal.html` around line 1692 in the reviewed source and is handled by the trusted unlock function. Keep the current password and production verifier unchanged.

## Existing direct RTDB paths outside the operation endpoint

- Marshal release handshake: `marshalSessions/$eventId/$uid/releaseRequest`.
- Stage lock and Marshal active lock: `stageLocks/$eventId/$SS` and `marshalSessions/$eventId/$uid/activeLock`.
- Official results and penalties: `events/$eventId/results/$driverId/$stage` and `events/$eventId/penalties/$driverId/$stage`.
- Group rotation: `events/$eventId/groupRotationV28`.
- Offline Marshal result/replay state: local device storage, then submitted by `sync`.

## Spark-only implementation rule

Do not replace the endpoint call with a sequence of unrelated `set()` or `update()` calls. Each action must have a defined atomic boundary, authorization rule, replay strategy and Plan C freeze check. If rules cannot enforce a required invariant, keep that operation unavailable in Spark mode rather than silently weakening security.

## Next design decision

Before writing client code, decide how official results remain at the existing public path while a Spark client transaction atomically commits the result, reservation receipt, group completion and stage release. A separate canonical state node plus a later mirror is not sufficient for official results unless readers and recovery are explicitly redesigned to handle the intermediate state safely.
