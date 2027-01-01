# Plan B Starlink — Plan A workflow, Spark-only transport

> Supersedes the earlier limited manual-assignment Plan B2 scope. Plan B must use the same race workflow and Group Rotation rules as Plan A. The difference is connectivity and result synchronisation only.

## Intended operating model

- Main Control remains connected to Firebase through Starlink.
- Marshal phones connect through the Main Wi-Fi when in range or their own 4G connection when available.
- If a Marshal temporarily loses internet after claiming a stage online, the existing timer continues locally and its result is stored in the durable phone outbox.
- When connectivity returns, the Marshal app automatically replays the saved result and penalties to Firebase, verifies the official records, and releases the original run lock.
- If all devices lose internet, stop starting new online stages and use Plan C with the local Wi-Fi router and the existing controlled R5/Main handover.

## Same race workflow as Plan A

1. Marshal selects a group and an OPEN/AVAILABLE SS in the existing Group Rotation selector.
2. The Marshal submits a narrowly scoped `rotationRequests/{eventId}/{groupId}` request. This is not a manual Main assignment.
3. The online Main coordinator validates the Marshal session, event epoch, group visit, stage availability, locks and pending requests.
4. Main uses the shared `BS28.nextStartingOrder` and `BS28.reserveForRequest` logic to reserve the SS and save the official driver order in `events/{eventId}/groupRotationV28`.
5. Marshal receives the official assignment and starts each driver using the existing Plan A stage-lock flow.
6. After every result is saved and verified and no active stage lock or recovery ticket remains, Main advances the group to `CHOOSING`. The Marshal can select the next available SS.

## Not part of the normal Plan B workflow

- No separate `marshalStageReservations` row is required for a normal Plan B Group Rotation visit.
- No Main operator manually assigns every SS to a Marshal.
- No second draw algorithm, second group state, or second driver roster is introduced.
- The legacy Spark reservation/replacement engine remains isolated and must not be enabled as the ordinary Plan B path.
- Plan B does not permit a phone to claim a new stage while fully disconnected. An already-locked run may finish locally; use Plan C if all internet connectivity is unavailable.

## Safety and compatibility

- Firebase Spark only. No Cloud Functions, Cloud Run, Secret Manager, or paid backend.
- Plan A's existing Group Rotation, starting-order, scoring, result, penalty and stage-lock logic remains the race authority.
- Plan C freeze, primary marker, R5 ownership and recovery guards remain unchanged.
- Offline replay uses the original run ID, session, event reset epoch and durable outbox. Penalties are written before the final result; retries are idempotent and mismatches require review.
- Published Firebase Rules v29 remain unchanged and are not sufficient for this Plan A-compatible Plan B workflow. Candidate Rules v30 make narrowly scoped changes to (1) bind rotation requests to the Marshal session and event epoch, (2) allow Plan B to use the normal unreserved Plan A stage-lock path, (3) allow run-bound result and penalty writes without manual reservation records, and (4) permit Group Rotation when the event is in Plan B. The app's `firebase.json` remains pointed at v29 until the owner publishes the exact tested `firebase_rules_v30_copy_paste.txt`.
- The Marshal service-worker cache is versioned to v23.1 so devices discard stale cached copies of the previous manual-assignment screen and fetch the current workflow.
- No production Rules, event records, or Firebase configuration are changed by this draft. Publish candidate v30 only after all CI and emulator checks pass.

## Phase 1 verification

The browser integration test `tests/plan-b-starlink-browser.py` exercises the intended sequence on a disposable Realtime Database emulator:

- Main activates Plan B.
- Marshal selects SS1 and Main publishes the official driver order.
- One result is saved online; another is queued while the Marshal is offline.
- Reconnection automatically synchronises the queued result.
- Main verifies completion and releases SS1.
- Marshal selects SS2 and receives its next official order.
- No `marshalStageReservations` records are created.

This test is required in the Plan B CI workflow before the phase is considered complete.
