# Historical pilot notes

See [operations](../operations/README.md) for the new per-event mode and recovery candidate. The pilot and release procedure below are historical.

# Marshal offline checkpoint · 27 Dec 2026

The phone pilot is scoped to PLANB-TEST. Keep the live rules and site paired. This branch contains a candidate, not evidence of publication. Plan C remains separate. Ordinary events keep their current rotation flow.

## Reproduce locally

Use a fresh, disposable Realtime Database emulator with no real events. The test uses localhost, synthetic identities, the demo-bsara namespace and loads a generated test policy. It clears its own test registry. Do not publish the fixture. Use a fresh emulator for each run.

- Node 24, firebase 11.10.0, @firebase/rules-unit-testing 4.0.1 in an isolated test environment. Set NODE_PATH to that environment's node_modules.
- Start the official Firebase Realtime Database emulator v4.11.2 on 127.0.0.1 port 9902 with Java 21.
- Run node tests/reservation-emulator.cjs from the repository root. Expected permission_denied messages come from negative assertions. All five PASS lines and exit code zero are required.
- Run node tests/marshal-replay.cjs and CHROME=/path/to/chromium python tests/phone-session.py with Playwright installed. The browser test uses a synthetic in-page session.

- With a new empty emulator for each invocation, run CHROME=/path/to/chromium python tests/rotation-browser.py then repeat with ONLINE_ONLY=1 and then ONLINE_ONLY=1 CONTEST=1 CHROME=/path/to/chromium python tests/rotation-browser.py. Use the same NODE_PATH and disable proxies for localhost. The script installs the test rules and seeds demo-bsara. Never point it at a shared database.

## Main and Marshal rotation integration

The test loads Main and two separate Marshal Chromium contexts, using real page handlers, IndexedDB and Firebase Database SDK connections to the emulator. It injects synthetic login, session, event listeners only in memory. Service workers and external assets are blocked. Disconnections use the SDK goOffline and goOnline methods. Controls are triggered via DOM clicks. This does not exercise physical taps, real authentication or router loss.

Two groups start with manual orders. In the online trial Main disconnects before START. The phones wait for confirmation of each previous driver, swap SS1 and SS2 through Firebase directly, then check the official order. The test reconnects Main to verify the draw and disconnects it for the second round. The contest variant selects SS3 on both phones. One can claim it. The other waits for release of its previous stage and selects an alternative. Main stays offline during that choice.

In the reserved trial one phone disconnects during timing and the other before START. Both continue to the next driver without synchronisation. After automatic retry Main reviews first starters and releases each reserved SS separately. Main disconnects for the draw, then returns to approve the next reservations. Phones reconnect during the next driver. Both full runs compare eight unique local results with official records and check penalties, visits, first starts and locks.

Only reserved visits need organiser release. The pilot limits new permissions to one event and retains direct authorised online draws. The emulator fixture approximates the existing project policy using synthetic identities. It is not a production rules file.

## Evidence

The emulator accepted the combined rules fixture. Two clients racing for one SS or one shared driver produced a single successful reservation. The event transaction keeps the SS, driver and user indexes together. Tests rejected wrong marshal, stage, run, session, non-roster driver, stale event, cross-user summary, unauthorised release and direct marshal change to group history.

A reserved timing and its penalties were committed in one update. The test deliberately dropped the acknowledgement, disconnected the SDK and reconnected. Two retries found one official result, with one write and the same run ID. It retained conflicting timing or penalties for review. Empty SDK transaction caches previously prevented clearing the old run. The regression test checks both run locks disappear, the SS stays reserved, the following DNS is accepted, and only Main releases the visit. Main requires zero pending/conflicts and matching verified result and penalty data. An unreserved Plan A lock was also accepted.

The phone submitted an immutable first-starter record to an isolated inbox. Main checked it against the group, stage, order, membership and result. Approval twice counted the driver once. A different first starter required review.

Chromium simulation covered manual order, three local finish/DNF/DNS saves, wrong driver, wrong stage, repeated driver, changed draw, and a 360 px status panel. Separate smoke checks rendered Main and Marshal with external resources blocked. A persistent browser profile recovered three IndexedDB records after browser restart. Previous Plan C Beta 2.1 tests covered local station restart, three runs and ten matching fixed-stamp PDFs.

## Remaining gates

Validate the deployed project's rules structure against the fixture in isolation. Exercise real sign-in, revocation, catch-up, movement during retries, repeated visits, race reset during an in-flight update, concurrent admin changes, and recovery from a lost phone. Admin release checks results and locks before a separate registry transaction. Do not assume those reads are atomic with the release. The emulator model trusts the organiser and has not been approved for production. Test actual Android/iPhone reboot, PWA installation, real network transitions, full Plan A regression, and rollback with archived pending records. Preserve original browser storage and export conflicts before switching builds. No deployment or merge without approval.
