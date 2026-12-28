# BS-ARA Registration

The separate accountant page is registration.html. Use a separate browser profile or device for the organiser. Never share an unlocked Main session. The accountant page signs in with the prefilled Firebase email and keeps its ID token in memory for up to 55 minutes. It never loads Main, the key vault, or the database SDK.

## Activate the existing deployment

1. Compare the private BS-ARA Registration V30 editor source and Version 9 with v30/Code.gs before merging. Preserve private changes, ADMIN_KEY, FOLDER_ID, mail settings, event properties and Drive files.
2. Verify the deployed Firebase rules in bs-ara-v28. Keep full writes and control sessions restricted to the actual organiser UID. Keep marshal operations limited to the existing paired anonymous sessions or organiser. Verify that the accountant UID cannot write event data or access private controls. Public event data remains public. Do not upload the placeholder rules template or give the accountant database privileges.
3. In the same Apps Script project, set ACCOUNTANT_UID to the verified Firebase UID of bsreg@gmail.com. In Main → Registration centre → Accountant access, choose Allow access or Close access for the selected event. Copy link produces an event-specific login URL without changing permissions. New events start closed. Closing access blocks new requests and the online portal rechecks access every minute and on return. Existing downloads cannot be revoked. The switch manages ACCOUNTANT_EVENTS under the script lock.
4. Save the merged code. Authorise the new external request scope as the owner by running the existing checkReviewEmail function in the editor. If scopes are explicit include https://www.googleapis.com/auth/script.external_request alongside existing scopes. Confirm the Firebase Web API key allows Identity Toolkit calls from Apps Script. Keep existing API restrictions in place.
5. Under Deploy → Manage deployments edit the current Web App, select New version and deploy. Keep its execution identity, audience and /exec URL. Verify public registration, rules editing and a test registration before sharing the link.

## Review

Check the payment against the bank record before approving a QR entry. Cash stays due until recorded after roster sync. Rejection releases the place. For open, unlocked online and hybrid rosters the server records approval, inserts online-R… with the next numeric race number and confirms the registration. Refresh and use Retry sync for interrupted confirmations. A locked draw or active race requires the existing organiser late-entry procedure. The accountant cannot change groups. Cash collection is separate.

The existing Web App must execute as its owner. Preserve the existing manifest and scopes. Include drive, script.external_request, script.send_mail, userinfo.email and firebase.database under https://www.googleapis.com/auth/. Authorise checkRosterConnection in the editor and check the owner's Firebase project access before updating the same deployment. Do not add database permissions to the accountant. Keep a media-aware version when rolling back. New uploads and edits move inline banner and QR data to separate restricted files, as does the first successful review. Older scripts cannot resolve those references.

Run node v30/review.test.cjs from the repository root. The tests use simulated services. For rollback, disable accountant events, finish queued entries through Main and retain the media reader on the same deployment.

## Event PDF

In Main → Registration centre, use Event PDF on Publish event or Edit settings. Choose one PDF up to 2 MB and confirm publication. Replacing or removing it changes the public link for that event only. The link always retrieves the current document. Public viewers can save copies. Previous uploads remain private in the event folder. Do not attach a receipt or personal records.

The backend must be updated before enabling the new form. Only the organiser can set the PDF. The public view returns a filename and size, then loads the PDF on demand. Payment receipts use separate authenticated requests.

## Accountant dashboard

Tap QR received, Cash collected, Cash due or Total received to see the matching records. Status tabs replace the active payment filter. Search narrows the list, while the money cards and Copy summary always cover the whole event at the last successful refresh. The summary excludes drivers’ names, phone numbers and receipts. Refresh after changes made in Main.

Totals use one full event fee per confirmed, chargeable registration, including a team as one entry. Received includes paid QR and collected cash. A submitted receipt alone contributes nothing. Accountant-verified QR awaiting roster sync appears separately until Main confirms the entry. Cash due counts confirmed, unpaid cash entries only. There is no bank feed or partial payment reconciliation. If a write succeeds but the list cannot reload, the portal clears the stale view. Refresh before repeating any action.

Run node v30/accounting.test.cjs for dashboard and payment tests with simulated data.

## Review alerts

Set ORGANISER_ALERT_EMAIL privately in Script Properties. The accountant login is never a mail recipient. Install one time-driven trigger for registrationNotifications every minute. NOTIFY_EVENTS is a comma-separated list of additional event IDs for the organiser summary. Events with portal access enabled are included automatically. The first run at or after 21:00 Malaysia time sends the current event totals once for that date. The queue combines unresolved submissions in a single message per event, retries mail errors and allows 90 seconds for an approval to sync before reporting it. No receipts, contact details or entry tokens are mailed. The portal uses its existing visibility and access checks for updates. Sound is opt-in per session.

Run node v30/alerts.test.cjs for offline queue and summary checks.
