# Plan B Starlink — Firebase Rules v30 candidate

Status: **candidate only; not published or deployed**.

## Production baseline

The production Firebase project has the user's confirmed publication of Rules v29. The repository's normal `firebase.json` therefore remains pointed at `firebase_rules_v29.json`. The original v29 files are restored unchanged from the published baseline.

## Candidate v30 changes

Rules v30 is based on v29 and changes only the Plan B-compatible online workflow:

- Allows the organiser to switch a valid Group Rotation event to Plan B.
- Allows an enabled Marshal to submit a narrowly scoped rotation request for its own active session and current race-reset epoch.
- Keeps the organiser as the only writer of the authoritative `groupRotationV28` plan and official driver order.
- Binds Plan B stage-lock, result and penalty writes to the active Marshal run ID and session.
- Preserves Plan A scoring and Plan C freeze, primary-handover, stage-unlock and R5 protections.
- Does not use manual Main-to-Marshal reservations for normal Plan B operation.
- Does not add Cloud Functions, Cloud Run, Secret Manager or any paid service.

## Validation

CI runs the published v29 baseline emulator suite and v30 candidate emulator suite independently, then runs Plan A/Plan C regressions and the Plan B Starlink browser integration: request → Main approval → official order → first driver → next driver → offline queue → reconnect sync.

The emulator-only config `firebase.plan-b2-v30.json` points to v30. It is never used for production deployment.

## Deployment boundary

Do not publish v30 or merge this candidate until the PR has passed all checks and the user explicitly approves. After approval, publish the v30 copy-paste Rules in Firebase Console, verify the published rules, and only then update `firebase.json` to v30 in a separately reviewed release step.
