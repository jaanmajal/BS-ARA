# BS-ARA Spark-only Plan B2 architecture

## Release constraint

The production Firebase project `bs-ara-v28` must remain on Firebase Spark. No Cloud Functions, Cloud Run, Secret Manager, paid Firebase extensions, or other paid server-side services may be required by the application.

This branch is isolated from `main`. Do not merge or deploy it until the Spark implementation and automated checks are complete.

## Compatibility boundaries

- Preserve Plan A's current scoring and result workflow.
- Preserve Plan A -> Plan B as a permanent, one-way event transition.
- Preserve Plan C's freeze/primary handover guards and local laptop server. Plan C must not call a cloud function or depend on Firebase during local Wi-Fi operation.
- Do not modify existing event records, registrations, results, penalties, draw locks, or historical records during migration.
- Keep the current production website, database rules and Firebase configuration unchanged until release.
- Keep the Plan B2 browser integration feature-gated until the matching Spark rules and client implementation are ready.

## Spark-only architecture constraints

Firebase Realtime Database client transactions and Security Rules are the only permitted shared-state coordination and authorization mechanisms for Plan B2.

A client-side transaction is not a trusted server. Never add a new organiser secret, reusable PIN, service-account credential, Admin SDK credential, or privileged signing key to browser code or public database data. **Password/PIN decision: retain the existing stage-unlock password value and current production UI/flow unchanged for now. The current main-branch implementation uses a public client-side SHA-256 hash and short-lived Firebase proof; this is legacy behaviour, not private server-side verification, because the hash is publicly visible. Do not rotate, reset, replace, or silently change the password. Do not describe the current check as a secure secret verifier. A stronger Spark-only design is deferred.**

Realtime Database Security Rules cannot run arbitrary application code and do not provide an Admin SDK. The design must therefore express every permission and invariant in rules and must not assume that a client can securely perform privileged organiser actions.

Avoid a multi-path workflow that can leave official results, reservation ownership, group rotation and audit records inconsistent after partial failure. Prefer a single canonical transaction boundary for each state transition. If an invariant cannot be enforced atomically with the available RTDB rules/transaction model, document the limitation and do not claim the operation is safe.

## Required design before implementation

1. Inventory every action currently sent to `raceOperations`: status, mode, reserve, rotate, sync, import, manual, finish, replace, recoverLock, releaseMarshal, resolve and unlockStage.
2. For each action, specify its canonical transaction path, authenticated actor, allowed state transition, data validation, replay/idempotency behaviour, and Plan C freeze check.
3. Map all existing readers/writers of `events/$eventId/results`, `penalties`, `groupRotationV28`, `stageLocks`, `marshalSessions`, `marshalAccessControl`, `raceModes` and `marshalStageReservations`.
4. Preserve Plan A writes exactly; do not add broad Marshal write access at `events/$eventId` or another ancestor that would silently widen Plan A permissions.
5. Ensure Plan B results are authoritative and visible to existing public result pages without an unsafe, non-atomic mirror.
6. Ensure Plan C freeze/primary checks block every online Plan B2 write path.
7. Preserve the existing stage-unlock password value and current production UI/flow unchanged for now. Main currently uses the legacy public-hash + short-lived Firebase proof flow. Defer password/recovery redesign. Before a future Spark-only migration, document how verification and rate limiting can be improved without exposing a new secret or weakening exact-lock checks. Do not silently substitute a different password.
8. Add emulator tests for allowed and denied transitions, simultaneous reservation contention, duplicate/replayed submissions, disconnect/retry, stale session, disabled Marshal, one-way mode switch, result integrity and Plan C freeze.
9. Keep a rollback path that does not restore stale event data over newer official results.

## Production gate

Do not deploy any new rules or client assets to production until:

- the action inventory is complete;
- the rules and client agree on the same data model;
- all automated emulator tests pass;
- Plan A and Plan C regression suites pass;
- the migration requires no destructive changes to existing event data;
- the Spark-only limitation of every recovery/security feature is documented.

## Important limitation

A Spark-only design can support authenticated client access and rules-enforced database writes, but it cannot reproduce arbitrary trusted server-side validation or Admin SDK atomic transactions. Any feature that depends on those privileges must be redesigned with an explicitly accepted security boundary or remain unavailable. Never weaken the rules merely to make a button work.
