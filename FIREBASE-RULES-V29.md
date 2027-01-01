# Firebase Rules v29 and trusted Plan B2 operations

## Scope

- Keep Plan A's existing Main scoring and one-write Marshal result flow.
- Restrict Marshal result and penalty writes to the active, exact run and prevent Marshal overwrites. Validate Marshal result status, source, identity, timestamp, cutoff, DNF/DNS and optional gate-count fields.
- Keep organiser corrections available.
- Prevent a Marshal from re-enabling a disabled session or changing its token/session identity.
- Require an active reservation for Plan B stage locks; permit the unreserved lock path only when the event is in Plan A.
- Permit a Marshal to release their own lock only after the matching official result exists.
- Move the six-digit stage-reset PIN check to a trusted Cloud Function secret. No PIN hash is stored in public Rules or browser code. Incorrect attempts are rate-limited per Marshal and per event; rate-limit records are server-only.
- Preserve Plan C freeze and primary-handover guards from v28.
- Plan B2 reservation, rotation, sync and recovery actions use the authenticated `raceOperations` Cloud Function. Admin SDK operations bypass RTDB client rules only after the function validates the authenticated organiser/Marshal session and event state.

## Important compatibility note

The event node remains publicly readable in v29 for compatibility with the current public results pages and existing Plan A clients. Do not store private contact details, access tokens, passwords or payment information under `events/$eventId`. A separate public-results projection is a future migration; removing this read permission now would break existing public results consumers.\n\nAuthorised, active Marshals can read the per-SS reservation rows so their selector can distinguish occupied SS from available SS. The private `_users` and `_drivers` reservation indexes remain organiser-only. Each Marshal can only create a stage lock for the exact reservation/session/driver assigned to them; a new reservation and every result sync are handled by the trusted backend.

Legacy stage locks without a run ID can still be removed by the organiser. Marshal self-release now requires a matching saved result with a run ID. This avoids ambiguous deletion of a different run.

## Emulator tests

Run Node 22 and install:

```sh
npm install --no-save firebase@10.12.5 @firebase/rules-unit-testing firebase-tools
npx firebase emulators:exec --only database --project demo-bsara "node tests/reservation-emulator.cjs && node tests/firebase-rules-emulator.cjs"
node tests/check-rules-v29.cjs
node tests/unlock.test.cjs
node tests/operations.cjs
node tests/one-way-mode.cjs
node tests/one-way-mode-rules.cjs
```

The emulator project ID is a demo ID. Tests do not connect to the production Firebase project.

## Trusted function staging and required configuration

**Plan C compatibility boundary:** `raceOperations` is an online Firebase service for Plan A/Plan B2 only. It is not part of the Plan C laptop ZIP, is not installed on the laptop, and is not needed by Plan C local routes. The Plan C laptop continues to use its own local server, local database and local Wi-Fi Marshal workflow. Once Plan C is activated, online B2 operations are frozen and the laptop continues without internet. Do not change Plan C server routes to proxy to this function.

The browser integration remains feature-gated. Do not set `window.BSARA_OPERATIONS_READY = true` in Main and Marshal until the trusted function is deployed, its secret is configured, Rules v29 are active in a staging project, and the end-to-end acceptance tests pass. The Plan A scoring path itself remains unchanged.\n\nThe function source is assembled into an isolated deployable directory:

```sh
DEST="$(sh operations/stage.sh)"
```

Before deploying, configure the staged directory's non-secret environment file (do not commit it):

```sh
cat > "$DEST/.env.bs-ara-v28" <<'EOF'
BSARA_DATABASE_URL=https://bs-ara-v28-default-rtdb.asia-southeast1.firebasedatabase.app
BSARA_ORGANISER_UID=cs3Papt9wmcoTCD92Vggf0xcvX02
EOF
```

Set a NEW six-digit organiser unlock PIN in Secret Manager. The old browser-side hash is intentionally retired:

```sh
firebase functions:secrets:set BSARA_STAGE_UNLOCK_PIN --project bs-ara-v28
```

Then deploy the function from the staged directory:

```sh
cd "$DEST"
firebase deploy --only functions:raceOperations --project bs-ara-v28
```

The endpoint URL is `https://asia-southeast1-bs-ara-v28.cloudfunctions.net/raceOperations`.

## Rules deployment

Only after the emulator and live staging acceptance tests pass, deploy from the repository root:

```sh
firebase deploy --only database --project bs-ara-v28
```

This command is deliberately not run by this change. Review `firebase_rules_v29.json` and `firebase_rules_v29_copy_paste.txt` first.

## Required staging acceptance

1. Create a disposable event and test Plan A Main scoring, Marshal timing, DNS, DNF, penalties and organiser correction.
2. Test a Marshal cannot re-enable a disabled session, change its token/session ID, delete an active lock without a matching result, or overwrite a result.
3. Activate Plan B, close Main, and verify two Marshal devices can reserve different SS, sync results and rotate groups through the function.
4. Verify a duplicate reservation and stale run are rejected.
5. Test the new PIN endpoint with wrong PIN, correct PIN, stale lock and disabled Marshal session.
6. Activate Plan C freeze/primary and verify every online write, mode change and unlock is rejected.
7. Test Plan C takeover and recovery using the existing Plan C acceptance procedure.
8. Confirm public results still render.

## Release boundary

This is a prepared release candidate. Do not deploy to the production Firebase project until GitHub Actions emulator tests and the above live staging acceptance pass. No production data or live Rules were changed.
