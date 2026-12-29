# BS-ARA V30 registration beta

This is a test build based on jaanmajal/BS-ARA, V29.4 index.html Git blob 66adf95fc9746aa3390b8bc65a6c78a256f59307. No live database or deployment has been changed. Use a separate branch and a disposable test event first. This ZIP is an overlay. Keep all other repository files including logo.png, results pages, Firebase config and existing JS modules.

## Install in staging

1. Back up your current repository and export race data. Verify the original index.html matches the blob above with git hash-object index.html. If it differs, merge the changes instead of overwriting newer code. Copy index.html, register.html and v30 into the repository root on the staging branch. Serve over HTTPS. The demo HTML is separate and should stay out of production.
2. Create an empty restricted folder in your personal Google Drive. Use a dedicated folder with no other viewers or editors. Copy its folder ID. The script creates a folder for each event, a private.json file with registration details and private pass codes, and receipt files. Do not make these folders or files public. Only the event name, venue, rules, fees, public image URLs and selected roster information should be public.
3. At https://script.google.com create a private standalone project. Paste v30/Code.gs into Code.gs. Under Project Settings add Script Properties FOLDER_ID and ADMIN_KEY. Use the folder ID and a unique randomly generated password of at least 32 characters from a password manager. Never put either value in the repository or send the key in chat. Do not reuse a Firebase or Google password.
4. Deploy as a Web app, executing as yourself and allowing Anyone including signed-out users. Review the requested Drive permissions before authorising. If anonymous access is unavailable on your account, stop here. Do not change the folder sharing permissions to compensate. Copy the deployment URL ending in /exec into v30/config.js. Only this public URL goes in that file. Redeploy a new version of the script after backend edits.
5. Sign into Main Control as the active organiser. Create a fresh Hybrid or Online test event. Open Driver or Team Registration → Registration Centre, enter the private key and select First publication. Select Free, QR only, Cash only or QR and cash. Use only public direct HTTPS image URLs for an optional banner and payment QR. Never link a private receipt. Verify the destination of the payment QR yourself. The sample banner loads if the URL is blank.
6. Use Load dashboard for subsequent visits. Under Event settings & sharing, copy the registration link or download its QR. Test in a signed-out browser on another device. Use sample data and a dummy JPG, PNG or PDF. Check the Drive folder is private. For a QR payment verify the bank transaction and receipt before approval. Approval assigns the next existing race number starting at 101. Check a team appears once in the roster with all individual names in the member lucky draw. Manual entries use the existing form. If a connection drops, refresh and retry roster sync instead of adding the same entry manually.
7. Open check-in and share the check-in link and QR through WhatsApp. A participant needs their private code or the browser where they registered. A team captain checks in the whole team. Shared links cannot prove physical presence. Collect cash separately and use Record cash received. Close check-in after the event.
8. Before opening a real event, test Drive upload, permissions, Firebase rules, roster sync, race timing, marshal screens, lucky draw, PDFs and offline recovery with no real participant information. Check available Drive space and Apps Script quotas. No guarantee of free operation or capacity is implied.

## Operational limits

- Existing events default to Manual. Online settings are published separately after event creation. Hybrid manual walk-ins and scoring settings are snapshots. Use Update event and manual roster and republish after changes. Manual actions do not reserve slots with the online server. Pause online entries and reconcile capacity before admitting walk-ins. Dashboard money totals cover online applications only.
- Complete approvals before group draw or any timed run. Avoid deleting or renumbering imported entries, changing team size, or reusing an event ID. Post-approval changes in Main Control do not flow back to existing passes. Expired holds are ignored on the next request. Review and correct applications before closing registration. Keep a separate copy of private pass codes for testing only. Anyone with a pass code can act as its holder.
- Drive holds the application record and receipts. Only approved names, numbers and team slots go to the existing race roster. Member names may appear in existing race reports and public results. Restrict access and establish a retention and deletion schedule for private files, including replaced receipts. Drive and Firebase are separate systems. Reconcile interrupted approvals before race day.
- This is a pilot for small events. A public endpoint can receive spam or exhaust quotas. File signatures, sizes, per-entry replacements and total upload counts are checked, but there is no CAPTCHA, malware scanner or independent abuse protection. Do not open untrusted attachments outside a safe preview. Add abuse controls before wide distribution. No bank auto-verification, automatic messaging, waitlist, PWA installation changes or new finance exports are included.
- Rollback by closing registration, disabling the Apps Script deployment and restoring the prior site revision. Existing roster writes will remain. Do not erase a live event to undo a code change.

## Local checks

Run node v30/test.cjs from the project root. Tests use mock storage. The standalone demo works offline with in-memory data only. Reloading clears its entries. Use sample details only. No real payment or Google access is needed.


## Plan C 4.7 primary laptop handover

The Main Control source in this branch adds repeatable registration export, a final laptop handover action, and laptop reconciliation import. Review and deploy the updated `index.html`, `v30/ui.js`, and `v30/Code.gs` to the existing Main/Apps Script deployment only after staging tests.

**Firebase rules are also updated in `firebase_rules_v28.json` and `firebase_rules_v28_copy_paste.txt`.** They add an event-specific `planCPrimary47.active` guard to event, marshal, stage-lock and recovery writes. Publish the updated rules in the correct Firebase project before using final handover. Do not replace the organiser UID placeholder; retain the actual UID from the live project. Verify Plan A and Plan B test events still write normally and the selected Plan C event becomes read-only after handover.

Final handover is only for Plan C primary operation before Main group draw or race activity. Emergency Plan B → C takeover remains a separate recovery workflow. The final handover snapshot is retained for re-export if the browser loses the first download response.

Do not deploy this branch directly to production without the staging checklist and Firebase Rules validation.

## Notification configuration (organiser + accountant)

In the private Apps Script project's **Script Properties**, configure:
- `ORGANISER_ALERT_EMAIL`: the organiser's real notification email. Do not use `bsreg@gmail.com`; that address is the accountant login only.
- `ACCOUNTANT_ALERT_EMAIL`: the accountant's real notification email. Do not use `bsreg@gmail.com`; that address is the login only.

The 9:00 PM Malaysia-time daily summary is sent to the organiser only. New-registration and roster-sync alerts are sent to the organiser and, while accountant access is enabled for that event, the accountant recipient. The accountant portal checks for new items every 60 seconds. The organiser Registration Centre checks for new items every 60 seconds while it is open; it does not interrupt an active form or overwrite the entry list.

After configuring the Script Properties, run `checkReviewEmail()` once from the Apps Script editor to verify the notification recipients and quota. Then run `installRegistrationNotificationTrigger()` once and approve the time-trigger permission. It creates one one-minute trigger for `registrationNotifications()`; the function sends the daily summary at 9:00 PM Asia/Kuching and queues event alerts without placing email or Firebase calls in the registration submission path.
