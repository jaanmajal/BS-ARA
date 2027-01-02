# Plan B — Starlink Smart Sync using the Plan A race workflow

## Purpose

Plan B is a connectivity profile, not a separate race-management engine. It uses the existing Plan A Group Rotation, stage selection, driver-order generation, timer, scoring, and result model. The difference is the network path: Main Control is online through Starlink; Marshal phones connect through Main Wi-Fi or their own 4G/5G connection.

## Safe mode switch

Enable Plan B while Group Rotation is active and before any SS is assigned. If a group already owns an SS, finish or reset that assignment before switching; this avoids carrying a Plan A assignment into a session-bound Plan B request.

## Normal online flow

1. Marshal selects a READY group and an OPEN/AVAILABLE SS.
2. The Marshal phone submits a one-use request under `rotationRequests/{eventId}/{groupId}`. The request is bound to the anonymous Marshal UID, current Marshal session ID, and race reset epoch.
3. Main Control must own the active organiser session and be connected to Firebase. It verifies Marshal access, session/epoch, group visit index, SS availability, and live stage locks.
4. Main calls the existing `BS28` draw/rotation helpers (`nextStartingOrder` and `reserveForRequest`) and commits the official Group Rotation state in a Firebase transaction.
5. Main marks the request accepted. The Marshal phone changes SS only after it sees both the accepted request and the saved official order. START remains a separate manual action.

## Result synchronisation

- If connectivity drops during an active run, the Marshal can stop and save that result to the existing local outbox.
- Marshal v23.2 can time the remaining drivers on the same verified SS offline. While online, load the official assignment, driver order, session, results and lock status. Keep the page open on that phone. Do not transfer or reset the stage while it has unsynced runs.
- Press SAVE RESULT for each driver. OFFLINE · READY allows the next driver in this assignment. An outstanding lock is allowed offline only when it matches a previously saved pending run on this device.
- When Wi-Fi or mobile data returns, keep Marshal open. Sync starts automatically when timing and result review are idle. The phone reuses an exact matching lock or requests a lock for each queued run, verifies the score and penalties and releases its own lock. A reset, handover, different official score or conflicting lock can require review. Export the phone backup before recovery. Confirm zero pending and zero conflicts before moving to another SS.
- The existing Plan A local result queue is retained. Pending penalties/results are replayed and verified automatically on reconnection.
- Main only completes/releases a group stage after the official results are present in Firebase and the stage lock/recovery checks pass.
- A Marshal cannot select a new SS while disconnected because the next assignment must be checked against the shared event state.

## Resume an assigned stage on Plan B

Use this when an SS already belongs to a group and a new phone needs to continue the same order. Keep Main and the replacement phone online. Update both apps before attempting a handover. The Marshal header should show v23.2 or later.

1. Confirm the outgoing phone has stopped timing and synced its results. Preserve any pending results before changing phones. Leave the SS assigned.
2. Open the event link on the replacement phone, save the Marshal name and select the assigned SS in Timer. The original authorised session can resume without another approval.
3. If the phone needs approval, press **Request SS1 handover** (or the corresponding SS number). Read the six-character code to Main. Requests expire after five minutes.
4. On Main, open **Race → Marshals → Review Plan B handovers**. Verify the event, group, stage, Marshal name and code. Approve only the matching request. A fresh request is required if the order or owner changes.
5. Check the next unsaved driver on the replacement phone and press **START** when ready. Approval does not start the clock.

Main preserves the original draw, first starter, group visit and results. Any active run, unresolved recovery ticket for that stage or conflicting sync status blocks approval. If connection drops during approval, reconnect and verify the phone. If it still needs approval, send a fresh request and review it again. Do not reset the race or clear phone storage.

## Plan C fallback

If internet connectivity is unavailable for the whole operation, stop using Plan B and follow the existing Plan C local-router workflow and controlled Main/R5 handover. Plan C freeze and primary-control guards are preserved.

## Security and deployment

- Plan B result and penalty writes use the same active-session and stage-lock authorization as Plan A; no separate per-SS reservation is required.
- Before a Plan B stage lock is created, Firebase Rules require the accepted request to match the Marshal UID/session, race epoch, group visit, SS owner, and Main-saved driver allowlist.
- Marshal SS requests are narrow, session-bound writes. Only Main Control writes the official Group Rotation plan.
- Plan C freeze/primary guards, stage-unlock proof, and Plan A result/penalty rules remain unchanged.
- This handover uses the deployed Firebase Realtime Database Rules v30. Only Main can issue an accepted rotation request and its matching receipt. A phone can request approval through its own session without gaining START permission.
- Firebase Spark only. No Cloud Functions, Cloud Run, Secret Manager, or paid backend is introduced.
- No production event records are migrated or reset by this change.

## Operational requirement

Main Control must remain online through Starlink for new Plan B SS requests and automatic group completion. Marshal phones may use Main Wi-Fi or 4G/5G. If Main loses internet, new SS requests wait; if all internet is unavailable, use Plan C.
