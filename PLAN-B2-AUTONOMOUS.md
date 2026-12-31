# Plan B2 — Autonomous Marshal Operation

## Objective

After an organiser creates the event, opens Marshal Access, completes the draw/group setup and permanently activates Plan B while online, the Main Control page does not need to remain open for ordinary race progression.

The Firebase Realtime Database remains the shared authority. This is **Main-page-independent operation**, not internet-independent operation.

## Race-day flow

1. Organiser completes event setup, driver/group registration, stage availability and draw locks.
2. Organiser opens Marshal Access and activates Plan B while connected.
3. Each Marshal opens the authorised event link, verifies their session and selects an available SS/driver.
4. The Marshal requests the reservation from Firebase. The backend rules/operation engine reject a duplicate or conflicting reservation.
5. The phone saves the reservation locally and shows READY FOR OFFLINE.
6. The Marshal records the full assigned run/roster. The phone can finish that already-approved assignment during a temporary internet outage.
7. When connected again, the phone synchronises results and penalties. Firebase verifies the result and closes the SS when every assigned driver is confirmed.
8. The Marshal can then select the next eligible SS. This new reservation requires Firebase connectivity; Main Control does not.
9. Group rotation uses the saved group plan and Firebase operation path. A completed group is released only after the verified results satisfy the group rules.

## What still needs internet?

| Action | Internet/Firebase needed? |
|---|---|
| Open the event and verify Marshal identity | Yes |
| Reserve a new SS | Yes |
| Request a new group draw/rotation | Yes |
| Synchronise results and penalties | Yes |
| Finish an already approved SS | No, if its complete assignment is cached locally |
| Continue the next unstarted SS after an outage | Yes, to reserve it |
| Main Control monitoring page | No, after Plan B is activated |
| Organiser recovery, device replacement and conflict review | Main must reconnect |

## Safety rules retained

- Plan A to Plan B remains a permanent one-way event transition.
- Plan B activation still requires an authorised organiser session and a clean transition.
- A phone must have a valid event, Marshal identity, session token, epoch and approved driver roster.
- One SS reservation cannot be assigned to two phones.
- An active Main timer/run marker continues to block a new conflicting reservation.
- A result is not considered official until Firebase confirms both result and penalties.
- Duplicate, stale-epoch, replaced-device and changed-roster submissions remain in conflict review.
- Never clear browser storage to fix a failed acknowledgement. Reconnect and retry the same reservation.
- Main must reconnect for device replacement, lock recovery, conflict review and Plan C authorisation.

## Backup and recovery

Each Marshal must retain the existing local phone backup/export and paper record procedure. This B2 release does not claim that the Main page's local emergency snapshot listener runs while Main is closed. Server-side autonomous event snapshots are a separate follow-up and must be deployed/tested before relying on them as a replacement for phone exports.

## Implementation notes

The shared operation engine already supports Marshal reserve, rotate and sync actions without an active Main browser session. This change makes that operating contract explicit in the Marshal UI and adds regression coverage for the trusted server engine and shared browser engine with the Main control-session record absent.

The active Main run guard is intentionally retained. If Main is closed while its own timer is still marked active, B2 does not silently ignore that run; organiser recovery is required.

## Acceptance tests

- Activate B with an organiser session, then remove/expire the Main control session.
- Marshal A reserves SS1, records two drivers, syncs both results and closes SS1.
- Marshal A reserves SS2 and continues without Main.
- Repeat against the server engine and shared browser engine.
- Confirm an active Main timer marker still blocks a new reservation.
- Run the existing reservation, group-rotation, offline-outbox, duplicate-submission, conflict and Plan C transfer suites.
- Physically test on Android and iPhone with Main closed, Firebase online, then a temporary internet outage during an already approved SS.

## Release boundary

This is a development branch. It is not live until the PR is reviewed/merged, the matching website and Marshal assets are deployed, the current Firebase rules are verified, and the device acceptance tests pass.
