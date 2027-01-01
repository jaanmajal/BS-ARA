# Spark-only Plan B2: operation inventory and feasibility review

Status: design review only. No production files, Firebase configuration, rules, or event data are changed by this document.

## 1. Existing trusted operations inventory

The current Cloud Function implementation is in `operations/engine.cjs`; its HTTP/auth wrapper is `operations/index.cjs`. The current operation set is:

| Action | Current behaviour | Spark-only assessment |
|---|---|---|
| `status` | Reads mode, locks, reservations, sessions, review queue | Direct authenticated reads are possible, but rules must scope each path and avoid leaking other Marshals' private session data. |
| `mode` | Main changes event from A to B, one-way, after checking active timers, locks, reservations and pending sync/recovery | Possible only if the transition can be made atomic at one rules-protected canonical path and all conflicting writers check that path. Existing multi-path checks are not an atomic guarantee. |
| `reserve` | Marshal claims an SS visit and its driver roster | Possible using a single RTDB transaction at a canonical per-event reservation/coordination node, if every competing reservation and related action checks the same node. Must prove collision/roster constraints in rules. |
| `rotate` | Group requests next SS, updates group-rotation plan and creates a visit | High risk: it currently mutates group plan and reservation together. A client multi-path update cannot rely on sibling proposed values in rules as if they were a trusted server transaction. Needs one canonical state document or a redesigned staged state machine with explicit pending/commit states. |
| `finish` | Main confirms all results and releases an SS reservation | Possible only if result receipts, roster, reservation and lock state are checked atomically or via a canonical state node. Do not release on a client-only check. |
| `replace` | Main transfers remaining reserved drivers to another Marshal | Requires atomic old-session retirement + new reservation ownership. Must not allow a client to self-assign another Marshal's identity. |
| `sync` | Marshal submits a locally stored result and penalties; engine validates and writes official results | Highest risk. Validation currently runs in trusted server code and writes both result and reservation receipt / rotation progress. RTDB Rules can validate fields and compare existing state, but cannot run the scoring engine or safely reproduce arbitrary business logic. Any unsupported validation must remain blocked or be accepted as a weaker, explicitly documented trust model. |
| `import` | Main submits/imports official result rows | Organiser-authenticated writes may be possible, but preserving all existing validation and atomic rotation/receipt updates needs a canonical write model. |
| `manual` | Main records manual result rows | Same as import; do not widen broad event write permissions. |
| `resolve` | Main resolves a sync conflict and archives the review | Possible only if the queue transition and official result decision share one enforceable transaction boundary. |
| `recoverLock` | Main retires stale Marshal session and removes its active stage lock | Could be Main-authenticated and rules-authorised, but the current operation mutates multiple paths. Must be redesigned as idempotent state transition with exact run/session matching. |
| `unlockStage` | Current trusted function verifies the existing secret PIN, rate-limits failures, compares exact lock snapshot, releases lock and clears matching pointer | **Keep the existing password value and current production unlock UI/flow unchanged for now.** Source inspection of `main` shows the current implementation is browser-side SHA-256 comparison against a hash embedded in `marshal.html`, followed by a short-lived proof in `stageResetAuthorizations`; the existing v28 Rules compare that proof to the same hash and the exact run lock. This is not private server-side verification: the hash is public and can be copied, so it must not be described as a strong secret verifier. Do not rotate or change the password at this stage. A stronger Spark-only verifier/rate limiter is unresolved; keep the current behaviour isolated and do not weaken its exact-lock/run checks. |
| `releaseMarshal` (separate UI handshake) | Main writes a nonce-bound `marshalSessions/$eventId/$uid/releaseRequest`; the original phone confirms only when idle, and Main waits for its response | This is a direct client-to-RTDB workflow, not a `raceOperations` action. It must be inventoried and tested separately. Preserve nonce, exact reservation/run identity, phone-idle confirmation, Plan C freeze, and session ownership. Do not mistake it for the trusted stale-lock recovery operation. |

## 2. Current data paths and coupling

The trusted engine reads/writes these paths under one Admin SDK root transaction:

- `events/$eventId`: cutoffs, gate totals, driver roster, draw locks, groupRotationV28, official results, penalties, raceResetId, Plan C freeze and primary takeover.
- `controlSessions/$eventId`: active Main session and runActive.
- `marshalSessions/$eventId/$uid`: enabled state, session identity, activeLock, Marshal display name.
- `marshalAccessControl/$eventId`: enabled flag and event token.
- `raceModes/$eventId`: Plan A/Plan B one-way mode and version.
- `marshalStageReservations/$eventId`: SS visit reservations, driver roster, receipts, user/driver indexes.
- `stageLocks/$eventId/$SS`: current live run owner, driver and run ID.
- `raceOperations/$eventId`: review queue, retired sessions, operation log and history.
- `marshalSyncStatus/$eventId` and `marshalRecoveryInbox/$eventId`: pending/conflicting sync state.

The current server transaction can atomically read and mutate these paths. The client UI also has separate direct Firebase workflows, including the Marshal release handshake at `marshalSessions/$eventId/$uid/releaseRequest` and the normal stage-lock/result writes. These are separate trust paths and must be mapped alongside the function actions. A Spark client cannot simply replace the server with a root transaction: current Security Rules do not grant arbitrary root reads/writes, and broadening those rules would expose or weaken unrelated Plan A/Plan C paths.

## 3. Critical security and consistency constraints

1. **No privileged client secret.** The existing stage-unlock password must not be embedded in HTML/JS, local storage, an RTDB node, a rules expression, or a client-computable hash.
2. **No broad ancestor write grant.** Do not add `.write` at `events/$eventId`, the database root, or another ancestor to make Plan B operations work. Such grants can override narrower child restrictions.
3. **One-way mode.** Once B is committed, no client may change the event back to A. Every scoring/reservation writer must reject a mismatched mode/version.
4. **Plan C freeze.** Every online write path must reject when `planCFreeze484` exists or `planCPrimary47/active` is true. Local Plan C laptop operation remains independent.
5. **Reservation exclusivity.** A driver, SS and Marshal session cannot be simultaneously reserved by competing devices. Every claimant must contend on the same canonical transaction key.
6. **Result integrity.** A result must bind to event, SS, driver, visit/reservation, Marshal session and run ID. Retries must be idempotent. Existing official results must never be overwritten by a late or duplicate Marshal submission.
7. **Rotation fairness.** First-start history, group currentStage, stageOwners, completedStages, visitIndex and reservation ownership must not diverge after a disconnect or partial write.
8. **Session revocation.** A disabled/retired Marshal must not re-enable themselves, rotate their token, or write using a stale session.
9. **Recovery is not a delete button.** Release must compare the exact lock owner/session/run snapshot and preserve any saved official result.
10. **Public results projection.** Existing public pages read `events/$eventId`. Keep that compatibility and do not put private phone, email, credentials or secret material under public event records.

## 4. Proposed Spark-only data model (design proposal; not deployed)

Do not directly reuse the current multi-path Admin SDK transaction as a series of uncoordinated client writes.

A safer candidate is one canonical per-event coordination node, for example:

`planB2State/$eventId`

It would contain only the minimum public/operational state needed for reservations, rotation, receipts, conflict markers and versioning. Each client transaction would target this node, with rules enforcing actor/session, one-way mode, version, allowed transition, roster/SS eligibility and Plan C guards.

However, Realtime Database Security Rules cannot execute the existing scoring library or trusted server code, and a transaction at a new node cannot atomically commit a separate official result under `events/$eventId/results`. Therefore this model is **not yet sufficient** for authoritative result sync. Do not implement it until a safe canonical result layout is designed that existing results pages can read without a non-atomic mirror or broad write grant.

A single large per-event state node also increases contention and read exposure. Any proposed layout must be reviewed for size, contention, privacy and rule expressiveness before implementation.

## 5. Password decision

The user explicitly requires the existing stage-unlock password to remain unchanged for now.

- Do not rotate or replace the password.
- Do not change the existing production verification path.
- Do not introduce a new browser-side password verifier. The current production browser-side hash comparison is legacy behaviour and must remain unchanged for now.
- Do not store the password or a reusable verifier in public RTDB.
- Do not claim Spark-only password verification/rate limiting has been achieved.
- Keep unlockStage unavailable in the new Spark-only path until a secure design is proven. Existing production behaviour remains unchanged.

## 6. Recommended implementation sequence

1. Keep `main`, current Firebase Spark project, published Rules and live data unchanged.
2. Complete the action-to-data-path and UI call-site map.
3. Design a canonical state model that allows reservation and rotation invariants to be enforced by RTDB Rules.
4. Design official result persistence compatible with existing public results pages and Plan A/Plan C.
5. Prototype only in emulator/branch code; no test events or writes in the live Firebase project.
6. Add emulator tests for concurrent reservations, duplicate submissions, stale/disabled sessions, A->B one-way mode, Plan C freeze, offline retry and result overwrite denial.
7. Keep password unlock on its existing production path; do not ship a weaker substitute.
8. Only after all constraints are met, prepare a separate review PR. Production deployment requires explicit user approval.

## 8. Concrete findings from the current v29 Rules file

The current v29 rules were inspected directly; these are important constraints for the free-plan redesign:

- `marshalStageReservations/$eventId` has a parent `.write` grant only for the organiser. The `$stage` child has a `.read` rule and `.validate` rule, but no Marshal `.write` grant. Validation alone does not grant permission. Therefore a Marshal client cannot create/update the reservation through direct RTDB writes under these rules; the current trusted function is the write path.
- `stageLocks/$eventId/$stage` has a constrained anonymous-Marshal write path, but creating a new lock is conditional on an existing matching reservation. This is deliberate: it prevents bypassing the reservation system. It also means simply turning on the direct stage-lock code will still fail without a working reservation write path.
- `rotationRequests/$eventId/$groupId` permits an authenticated Marshal to create a pending request. This is only a request queue; the rules do not execute the group rotation or reserve the destination SS. Without Main or a trusted backend processing it, it does not complete autonomous group rotation.
- `events/$eventId/results/$driverId/$stage` has a direct Marshal write path tied to the active lock and session, with basic result/cutoff/status validation. This can be a candidate for direct result persistence, but the current trusted engine additionally records reservation receipts, conflict state, first-start history and group completion. Those related state transitions must not be silently dropped.
- `events/$eventId/penalties/$driverId/$stage` is similarly restricted to new writes by the active Marshal path and does not provide the complete trusted-engine validation of all event penalty-rule semantics.
- `events/$eventId/groupRotationV28` is organiser-write-only apart from a narrow first-start audit leaf. Thus the existing autonomous group rotation algorithm cannot directly update the full group plan under these rules.
- `raceModes/$eventId` is organiser-write-only and enforces one-way A-to-B mode. This can remain a separate Main action, but all subsequent client write rules must check the resulting mode.
- `marshalSessions/$eventId/$uid` prevents a Marshal from turning a disabled session back on or changing its session/token identity. Keep this protection.
- `stageResetAuthorizations` is currently write-denied in v29. The old PIN hash/reset path is not a Spark-compatible substitute for the trusted unlock function. Keep the existing production password verification path unchanged and do not enable this reset path in the Spark branch.

### Consequence

The current v29 rules are not a ready-made Spark-only Plan B2 implementation. In particular, Marshal reservation writes and group-plan rotation are deliberately routed through trusted server logic. A correct Spark-only implementation needs explicit, narrowly-scoped rules and a redesigned state machine; removing the function URL from the client or granting broader writes will not make the workflow work safely.

## 9. Current conclusion

A Spark-only Plan B2 may be feasible for some operations, but the current Cloud Function is doing trusted validation and a cross-path Admin SDK transaction. A direct browser-to-RTDB rewrite is not a drop-in replacement. The largest unresolved issue is safely committing authoritative results and rotation receipts while preserving the existing `events/$eventId/results` contract. This must be solved before enabling autonomous Plan B2. No production deployment is authorised by this design document.
