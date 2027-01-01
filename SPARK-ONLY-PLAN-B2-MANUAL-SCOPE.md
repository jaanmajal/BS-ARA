> **Superseded for the current Plan B design:** Plan B now uses the shared Plan A Group Rotation workflow with Starlink Smart Sync. The per-SS manual reservation workflow described below is retained only as historical implementation notes and is not the target runtime. See [PLAN-B-STARLINK-SHARED-PLAN-A.md](PLAN-B-STARLINK-SHARED-PLAN-A.md).

# Plan B2 — Spark manual-assignment release scope

Status: implementation candidate in draft PR #33. Not deployed.

## Release objective

Provide a useful Plan B2 workflow on Firebase Spark without Cloud Functions, Cloud Run, Secret Manager, Admin SDK credentials, or any paid service. Keep production v28 unchanged until the complete emulator suite passes and the user explicitly approves deployment.

## Included in the first limited release

- Plan A scoring, data paths, and existing user experience remain unchanged.
- One-way Main-controlled Plan A → Plan B transition, with preflight checks.
- Plan B is available only for events using a locked manual SS draw. Events with `groupRotationV28.enabled === true` must remain on Plan A in this first release; Main must reject the transition rather than strand an event without supported rotation.
- Main Control manually assigns one SS and its eligible driver roster to one enabled Marshal session.
- Main cannot assign to a Marshal session that still has an active/stale stage lock; stale-lock recovery remains unavailable in this limited release.
- Reservations are written only by the organiser at `marshalStageReservations/$eventId`, using the existing whole-registry RTDB transaction and the `_users` / `_drivers` collision indexes.
- A reservation is allowed only for a locked manual draw; while that reservation exists, Rules prevent Main from unlocking that SS draw. The draw can be unlocked after the reservation is released.
- The assigned Marshal can read only their assigned SS reservation, cache it on the phone, record locally while offline, and submit results when reconnected.
- Marshal result and penalty writes use the existing narrowly-scoped Realtime Database Rules paths. The result remains one-time and bound to the exact event, driver, stage, active run, Marshal session, reservation, cutoff and Plan C guard.
- The phone replays penalties first and the official result last using separate child-path writes. Retries are idempotent; if the result write fails, the queue remains pending and Main cannot release the reservation until both records are verified.
- Main verifies the official result/penalty records and absence of an active stage lock, then manually releases the reservation. Main chooses and assigns the next SS.
- RTDB Rules enforce actor/session ownership, run binding, cutoff/status fields and one-time writes, but cannot execute the full scoring engine or independently validate every penalty rule. Main must review recorded times and penalty counts before release.
- Existing six-digit stage-unlock UI, password value and legacy Firebase proof flow remain unchanged in this release. The current client-side hash is public in the existing app/rules and must not be represented as strong secret verification; a stronger design is a separate future project.
- The legacy stage-unlock modal is not a complete B2 reservation/session recovery tool. Do not rely on it to clear a stuck B2 assignment; stale-lock and session recovery remain deferred.
- Plan C freeze/primary handover and local laptop workflow remain unchanged.

## Deferred / unavailable in the first limited release

- Autonomous Marshal reservation.
- Automatic group rotation, group stage progression, and first-starter reconciliation.
- Marshal-to-Marshal replacement.
- Automatic emergency/stale-lock recovery.
- Cloud Functions, Secret Manager, and other paid server-side services.
- Any operation whose invariant cannot be enforced by the existing per-path RTDB Rules and a single RTDB transaction.

## Hard safety rules

1. Do not edit or deploy production Firebase data or Rules during development.
2. Do not widen an ancestor `.write` permission on `events/$eventId`, the database root, or another shared parent.
3. Do not let a Marshal write reservation records, group rotation plans, Main Control state, or another Marshal's session.
4. Do not overwrite an existing official result or penalty. Conflicts stay queued for Main review.
5. Every reservation must be exclusive by SS, Marshal UID/session, and driver roster.
6. Every stage lock and result write must match the exact active Marshal session and reservation.
7. Plan C freeze/primary guards must reject every online write path.
8. Keep Plan A and Plan C files and workflows unchanged.
9. Keep the current stage-unlock password flow unchanged; restore its existing v28 Rules proof path in the candidate Rules instead of disabling it. Do not change the password or claim the legacy public-hash design is secure.
10. No release until automated Firebase Emulator tests cover reservation collisions, wrong Marshal/session, wrong driver, duplicate result, offline retry/idempotency, manual release, one-way mode, existing unlock proof, Plan A regression, and Plan C freeze.

## Acceptance workflow

1. Main switches an eligible event to Plan B.
2. Main assigns one locked manual-draw SS roster to an enabled Marshal.
3. Marshal refreshes and confirms the assigned reservation online, then can time locally/offline.
4. Marshal reconnects; the immutable local outbox is replayed to the official result/penalty paths without overwriting an existing result.
5. Main checks all official rows and confirms the SS is no longer locked.
6. Main manually releases the reservation and assigns the next SS.
7. If any record differs or a run cannot be verified, retain the phone backup and stop progression for Main review.

This scope deliberately trades automation for a smaller, auditable Spark-only trust boundary.

## Known separate Plan A finding (not changed here)

The emulator regression run exposed a pre-existing mismatch in the Plan A offline first-start approval path: the current v28 Rules validate `groupRotationV28/groups/$groupId/firstStartByStage/$stage` as an audit object with fields such as `source`, `runId` and `authUid`, while `BS28.recordFirstStart` stores the approved driver ID as a string. The Main approval transaction is therefore denied by the current Rules in the emulator. This is outside the limited Plan B2 scope; no Plan A Rules or workflow were changed. It should be handled as a separate, explicitly reviewed Plan A fix.
