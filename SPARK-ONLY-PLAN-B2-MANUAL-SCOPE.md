# Plan B — Plan A-compatible Starlink workflow

Status: development candidate on `feature/plan-b2-plan-a-workflow`. Not deployed.

## Operating model

Plan A and Plan B use the same race workflow. The only difference is connectivity.

- **Plan A:** normal online operation.
- **Plan B:** Main Control uses Starlink. Marshal phones connect through the Main Wi-Fi when in range or through mobile data (4G) when available. If a phone temporarily loses internet, its active run and result are retained locally and synchronised when connectivity returns.
- **Plan C:** when the event has no usable internet, use the existing offline Wi-Fi router and laptop handover workflow.

Plan B is not a second race engine and does not require Main to assign each SS manually.

## Same race workflow in Plan A and Plan B

- Existing manual SS draws and locked driver orders remain supported.
- Group Rotation remains enabled.
- A Marshal selects the next available SS for a ready group.
- The Marshal submits a scoped request to `rotationRequests/$eventId/$groupId`.
- Main Control validates the request, reserves the SS in the authoritative Group Rotation plan, and generates/publishes the official driver order.
- Main Control automatically advances a group after all official results are confirmed and the stage lock is clear.
- The normal timer, penalties, DNF/DNS, scoring, and result display are unchanged.

Main Control is the only actor that changes the authoritative `groupRotationV28` plan. Marshal phones submit requests only; they cannot write group rotation, Main Control state, or another Marshal's session.

## Intermittent connectivity and result recovery

- A new SS selection and new stage lock require a verified Firebase connection.
- An already-started run can finish locally if the phone loses internet.
- Results and penalties are retained in the existing IndexedDB outbox.
- On reconnection, the phone replays penalties first and the official result last, bound to the exact event, driver, stage, run ID and Marshal session.
- Retries must be idempotent. Existing official results are never overwritten; mismatches remain queued for Main review.
- Main Control's Starlink connection processes pending Group Rotation requests and confirmed stage completions automatically.
- If all devices lose internet, stop Plan B and use the existing Plan C offline-router handover. Do not create new disconnected SS assignments in Plan B.

## Firebase Spark-only constraints

- No Cloud Functions, Cloud Run, Secret Manager, Admin SDK credentials, or paid services.
- Use the existing Realtime Database paths and client SDK.
- Use the existing scoped `rotationRequests` path for Marshal SS choices; Main Control writes the official Group Rotation plan.
- Plan B result, penalty and stage-lock writes use the same session-bound authorization path as Plan A.
- Keep the one-way Plan A → Plan B event switch and its preflight checks.
- Keep Plan C freeze and primary-handover guards on every online write path.
- Do not widen database-root or shared ancestor write permissions.
- Keep `marshalStageReservations` rules available for legacy data, but do not use Main-to-Marshal manual reservations in the new Plan B workflow.

## Compatibility and safety

- Do not change Plan A's scoring, draw generation, timer, or result format.
- Do not change Plan C's offline laptop workflow, freeze, handover, or R5 protections.
- Do not allow a Marshal to write the authoritative Group Rotation plan.
- Validate every rotation request against the current Marshal session, race-reset epoch, group visit index, open SS state and live stage locks.
- A pending request must not be duplicated or silently replaced.
- A stale session, changed event, active lock, closed SS or Plan C freeze must reject the request.
- If a legacy manual reservation exists, do not automatically advance that SS until it has been reviewed and safely released.

## Required tests before release

1. Plan A regression: manual draw, Group Rotation, automatic driver order, timers, penalties and results.
2. Plan B mode switch: Group Rotation events and manual-draw events can both switch to B after safe preflight.
3. Marshal request: a valid request is accepted only for the current session and race epoch.
4. Main coordinator: accepted request generates one official order and reserves one available SS.
5. Collision: two Marshals cannot reserve the same SS or group visit.
6. Progression: the next SS becomes selectable after all official results are confirmed and the stage lock is released.
7. Offline result: a running Marshal can save locally and sync automatically after Wi-Fi/4G returns.
8. Retry: penalties-first/result-final replay is idempotent and never overwrites an existing result.
9. Security: unassigned/disabled Marshal, stale session, stale epoch, wrong driver, duplicate result and closed SS are rejected.
10. Plan C regression: freeze, primary handover, offline router, laptop scoring and R5 protections remain unchanged.
11. Spark-only: no paid server service or Cloud Function is introduced.

## Deployment boundary

This branch is development only. Do not publish the app or Firebase Rules until the complete emulator/browser test suite passes and the user explicitly approves production deployment.
