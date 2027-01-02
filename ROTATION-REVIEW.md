# BS-ARA review candidate for #38–41

Base 2461cef43d1252b416f71f019485fb162232e342 on main. Hold production deployment.

## Changes

* #40 replaces two Plan A rotation-wide transactions with separate atomic, scoped writes for completing a saved visit and claiming a destination. A failed claim leaves the completed group free to choose again. The draw, order, owner, receipt and group status commit together. A new audit ID binds each permitted field. The organiser remains the only writer at the event and rotation roots. No new service, PIN or Main connection is required. Plan B keeps its existing request path.
* The server checks each previous result through contiguous check entries linked to the previous official order. New orders use reverse positions and the organiser's member count, or the previous order length for existing races. Driver IDs must use the official map format. Existing malformed or incomplete races, including missing prior orders without a trusted count, can fail closed. No backfill runs. The phone still computes fairness and performance order. Rules check roster and uniqueness, not randomness or performance ranking.
* #39 requires active online Main for rotation or draft removal. The event transaction checks history and preserves other records. Cutoff validation checks external locks and reservations at commit. Removing an SS after it was opened is blocked even after cancellation.
* #38 reuses the merged Add SS handler. #41 styles only Home SCHEDULE. Marshal shell changes to v23.6.

## Reproduction

Use Java 21, Node 24, Python Playwright with Chromium and the Firebase RTDB emulator 4.11.2. Set NODE_PATH to the node_modules directory containing firebase and @firebase/rules-unit-testing. Set CHROME to the browser executable. Run from the repository root. Use disposable localhost emulators only and unset proxy variables for loopback.

1. Run node tests/stage-removal.cjs and node operations/plan-a-rules.cjs. Confirm git diff is empty after regeneration. The canonical and copy/paste Rules should be byte-identical.
2. With a fresh emulator on 127.0.0.1 port 9000 run node tests/rotation-v30.cjs. This covers invalid and concurrent writes against the actual candidate JSON.
3. Start a fresh empty emulator on 127.0.0.1 port 9902 for each invocation below. The fixture uses simulated authenticated users and synthetic race data. It loads the candidate Rules without widening them. Browser tests seed completed results, not timed runs.

```sh
MAIN=1 python tests/rotation-v30.py
python tests/rotation-v30.py
CONTEST=1 python tests/rotation-v30.py
PLANB=1 python tests/rotation-v30.py
```

## Integrated verification on 2 January 2027

All 33 Node test scripts passed. Exclude fixture generators and the browser bridge from the count. Run each with Node from the repository root using a disposable RTDB emulator on port 9000. For scoring-parity.cjs use node --expose-internals tests/scoring-parity.cjs followed by the extracted System/Web directory from the Plan C 4.8.11 R3.1 Full Laptop archive.

The nine former failures were resolved in the test suite. No application code or Rules changed after 9f72c73.

| Test | Verification |
| --- | --- |
| check-rules-v29.cjs | Checks the archived v29 rules and current v30 deployment target. |
| check-rules-v30.cjs | Checks organiser-only proof reads and exact result and penalty subtrees from #38. |
| firebase-rules-emulator.cjs | Rejects the obsolete direct switch, performs a paused switch, checks session-bound reset, scoring, one-way mode and Plan C protections. |
| one-way-mode-rules.cjs | Checks the current pause UI script and v23.6 service worker. |
| plan-b2-shared-flow.cjs | Checks the v30 scoring guard baseline, Main approval and current Marshal shell. |
| manual-release.cjs and penalty-consistency.cjs | Production Spark must reject legacy reservations. The separate legacy server runs the historical reservation assertions. These are distinct workflows. |
| session-marker.cjs | Starts with active Group Rotation, then exercises stale pointers and concurrent locks. |
| scoring-parity.cjs | 264 stage comparisons, rankings and report output passed across seven formats. Only an explicitly empty Plan C catch-up table is omitted from the report comparison. |

The laptop and web rotation helpers are different. The laptop supports ten balanced groups versus nine in the web helper, and the web helper counts separate Marshal first-start records. The scoring test compares score and rank outputs, without certifying identical group limits or fairness handling across versions. No Plan C code changed.

## Browser tests

With fresh empty emulators on port 9000 for each run, use PLAN_A=1 python tests/plan-b-starlink-browser.py for Plan A and python tests/plan-b-starlink-browser.py for Plan B. Supply BSARA_EMULATOR_PIN for the emulator-only takeover dialog. Use test credentials only.

* Plan A passed four timed START, STOP, confirm and save cycles with Main disconnected. Two drivers completed SS1 and SS2. One penalty, four unique run IDs, both first starts, official order and two completed visits were verified.
* Plan B passed the Pause Event, permanent switch, new Marshal token and Resume Event sequence. The event snapshot was preserved. Main accepted a request. The replacement Marshal took over via the existing PIN dialog without changing the order or prior result. Offline saving, reconnection, sync, group release, SS2 approval and a separate legacy nine-driver resume passed. The replacement test needs a normal group with type GROUP and the production membership map.
* The four focused browser scenarios on port 9902 passed against this same runtime. They cover concurrent draws, refresh, Main approval, Add and Remove SS, lock and permission rejection, and scheduling at 390 and 1300 pixel widths.

## Published Rules compatibility

The supplied console text shows the pre-repair PIN-only paths for normal assignments. It has no ordinary Plan A completion or draw permission. The repository version from #38 reproduced the denial on a valid update without modifying the event. The candidate allowed concurrent different destinations and accepted one claimant for a shared destination. Invalid session, epoch, group, orders, partial writes, occupied and closed stages, locks, pause and Plan C cases were rejected.

The actual emulator inputs were the repository baseline and candidate. The text in chat was reviewed for structure. No authenticated live export or live write test was performed. The read-only comparison below checks a raw console export before and after release. Any other version causes a failure. No production event write is needed.

```sh
git show 2461cef43d1252b416f71f019485fb162232e342:firebase_rules_v30.json > /tmp/bsara-base.json
node operations/compare-rotation-rules.cjs published.json /tmp/bsara-base.json
```

All 20 top-level Rules sections remain. Six existing expressions were extended and eight paths were added, confined to groupRotationV28 and cutoff checks. The candidate JSON and copy/paste version are identical. The SHA-256 digest of the candidate file is 958a523fadac308b9aa2ec09853555ef7d5f34d881281c61fd6a3ae15947e0da.

## Deployment after approval only

1. Compare the live Rules from the Firebase console against the base and review any drift. Save the live Rules and current Pages commit for rollback. Do not restore or import any event data.
2. Publish the exact candidate Rules and pages to an isolated staging project using staging-specific configuration and identities. Repeat the browser checks and live SDK tests there. Verify the Marshal cache update on two devices and finish all outstanding runs before switching versions.
3. After release approval and outside active racing, confirm the target project in firebase-config.js. From the approved checkout run `firebase deploy --only database --project bs-ara-v28`. Verify the published Rules in the console. Merge the reviewed commit into the Pages source only after the Rules are confirmed.
4. Verify Pages serves the approved index.html, marshal.html and marshal-sw.js. Confirm v23.6 after the normal safe update. Check live connectivity read-only. Keep destructive and race tests isolated.
5. If verification fails, stop rollout. Revert the Pages change and restore the saved Rules after checking compatibility. Preserve race data and phone queues.
