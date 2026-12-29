# BS-ARA 4.8.5 • Manual online sync before Start Race

Use a separate staging environment and a new test event. This build includes the pre-race sync and the 4.8.4 emergency transfer. The two operations use the same laptop pairing. Each event needs its own organiser approval.

## Set up once

1. Keep the working laptop and production services unchanged. Use a private copy of the website, a test Firebase project and a test Apps Script project with its own restricted Drive folder and test accounts. The source bundle retains the existing site defaults. Set the staging values in `firebase-config.js` and `v30/config.js` before serving the website.
2. Update the private test script with the matching 4.8.5 `Code.gs` and use its deployed web app URL ending in `/exec`. The test endpoint must accept signed requests from the laptop without a Google browser login. Configure the test registration properties, including `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_DATABASE_URL` without a trailing slash, `ORGANISER_UID`, `ADMIN_KEY` and `FOLDER_ID`. The organiser and accountant must use separate identities. Keep all private values out of website files.
3. Verify the test project has the matching 4.8.4 freeze and primary-lock rules, including the test organiser UID. The script needs access to the database and installed rules. This release makes no rule changes. The 4.8.4 staging guide covers the existing emergency configuration. Keep any additional venue permissions under review.
4. Extract the private 4.8.5 laptop package in a separate folder. If this test laptop was paired in 4.8.4, copy its existing `PLAN-C-PAIRING.key` privately into that folder. Leave the matching script property `PLAN_C_PAIRING_484` unchanged. If pairing for the first time, run `PAIR-LAPTOP.cmd` once and put the file's 64 hex characters in that private script property. Use one key for both workflows in this environment. Never paste the key into the website, a connection field, a QR code or chat.
5. Run `START.cmd`. The private package includes a saved station. Verify its identity and back up the test copy before using **Switch Event**. Resume the existing station if it already holds the event you want. Use one active copy per event.

## Rehearse with an Online or Hybrid event

1. In Main, publish the test registration desk. Approve an entry and finish its roster sync. Keep Main idle, connected and before its group draw. The laptop can perform its own draw later.
2. In **Registration Centre → Plan C · Online sync**, choose **Enable laptop sync** and **Copy connection**. This connection is the script address and event ID. The organiser can disable access while Main still has control.
3. On the laptop start screen or under **Registration sync**, paste the connection and press **Sync from Main Online**. Review the event ID, fee, entries, payment statuses and pending count. **Cancel** leaves the roster unchanged. Choose **Open in preparation** for a new station or **Apply registration update** for an existing station.
4. Add a second approved participant in Main. Sync again using the saved connection. Confirm the new participant appears once and that a further sync reports no changes. Check phone edits, attendance and local payments. If the laptop has saved its official draw, choose a group for each new entry. Existing drivers retain their order. Review any missing entries manually.
5. For a handover, settle pending applications and reservations, stop edits and check the latest preview. In Main select **Close registration & release to Plan C** only when ready. This permanently locks online registration and race control for this test event. Keep internet access for the final fetch.
6. On the same laptop press **Sync from Main Online** again. Review and choose **Final Sync & Take Control**. Verify the counts and the locked sync status. Save the official draw if needed and use **Start Race** separately. The laptop can now operate offline. Check the first stage and next driver after a restart.

## Boundaries and recovery

- Each ordinary click reads approved registrations and applicable Hybrid roster entries. Pending records contribute a count only. A preview never starts the race. There is no background roster push or automatic write back to Main.
- Apply checks Main again and requires the same preview and local state. SQLite is backed up under `Backups/Before` before each applied update. A stale preview, conflicting number, fee, payment or revision needs review. Main setup changes after opening a station need separate review. Sync does not replace locally configured scoring rules.
- If a fetch fails, refresh the station and check its status before retrying. Verify internet, clock, event, deployment, organiser access and pairing. Use **Show laptop connection** to retrieve the address again before release. The existing registration JSON export/import remains available as a fallback.
- If Main has confirmed release but the reply was interrupted, retry the same laptop sync. If no lock was confirmed, recheck Main before retrying release. Keep the original station and key. Never clear a primary marker to resume online scoring.
- For a race already running in Plan B use the existing **READY / COMMITTED** recovery procedure in the 4.8.4 guide. Use a different test event for that drill. A pre-race registration update carries no live times, penalties from runs or Marshal queues.

## Verification scope

Local tests cover the actual sync and merge code, the Main and laptop browser controls, final lock recovery, offline restart and the separate emergency transfer. Authentication, Drive storage and the web app transport were simulated. Verify the deployed staging script, sign-in, Windows laptop and venue network before any event use.
