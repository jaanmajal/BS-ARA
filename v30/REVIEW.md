# BS-ARA Registration

The separate accountant page is registration.html. Use a separate browser profile or device for the organiser. Never share an unlocked Main session. The accountant page signs in with the prefilled Firebase email and keeps its ID token in memory for up to 55 minutes. It never loads Main, the key vault, or the database SDK.

## Activate the existing deployment

1. Compare the private BS-ARA Registration V30 editor source and Version 9 with v30/Code.gs before merging. Preserve private changes, ADMIN_KEY, FOLDER_ID, mail settings, event properties and Drive files.
2. Verify the deployed Firebase rules in bs-ara-v28. Keep full writes and control sessions restricted to the actual organiser UID. Keep marshal operations limited to the existing paired anonymous sessions or organiser. Verify that the accountant UID cannot write event data or access private controls. Public event data remains public. Do not upload the placeholder rules template or give the accountant database privileges.
3. In the same Apps Script project, set ACCOUNTANT_UID to the verified Firebase UID of bsreg@gmail.com. In Main → Registration centre → Accountant access, choose Allow access or Close access for the selected event. Copy link produces an event-specific login URL without changing permissions. New events start closed. Closing access blocks new requests and the online portal rechecks access every minute and on return. Existing downloads cannot be revoked. The switch manages ACCOUNTANT_EVENTS under the script lock.
4. Save the merged code. Authorise the new external request scope as the owner by running the existing checkReviewEmail function in the editor. If scopes are explicit include https://www.googleapis.com/auth/script.external_request alongside existing scopes. Confirm the Firebase Web API key allows Identity Toolkit calls from Apps Script. Keep existing API restrictions in place.
5. Under Deploy → Manage deployments edit the current Web App, select New version and deploy. Keep its execution identity, audience and /exec URL. Verify public registration, rules editing and a test registration before sharing the link.

## Review

Check the payment against the bank record before approving a QR entry. Cash stays due until recorded after roster sync. Rejection releases the place. An approval locks the entry against resubmission and places it in Main → Registration centre → Refresh → Sync to roster. The organiser assigns any required late-entry group there. The entrant gets a confirmed number only after Main finishes the existing transaction. If interrupted, refresh and retry roster sync for the same entry. Never manually duplicate a queued driver.

Run node v30/review.test.cjs from the repository root. The tests use simulated services. For rollback, disable accountant events, finish queued entries through Main and select the previous version on the same deployment.

## Event PDF

In Main → Registration centre, use Event PDF on Publish event or Edit settings. Choose one PDF up to 2 MB and confirm publication. Replacing or removing it changes the public link for that event only. The link always retrieves the current document. Public viewers can save copies. Previous uploads remain private in the event folder. Do not attach a receipt or personal records.

The backend must be updated before enabling the new form. Only the organiser can set the PDF. The public view returns a filename and size, then loads the PDF on demand. Payment receipts use separate authenticated requests.

## Accountant dashboard

Tap QR received, Cash collected, Cash due or Total received to see the matching records. Status tabs replace the active payment filter. Search narrows the list, while the money cards and Copy summary always cover the whole event at the last successful refresh. The summary excludes drivers’ names, phone numbers and receipts. Refresh after changes made in Main.

Totals use one full event fee per confirmed, chargeable registration, including a team as one entry. Received includes paid QR and collected cash. A submitted receipt alone contributes nothing. Accountant-verified QR awaiting roster sync appears separately until Main confirms the entry. Cash due counts confirmed, unpaid cash entries only. There is no bank feed or partial payment reconciliation. If a write succeeds but the list cannot reload, the portal clears the stale view. Refresh before repeating any action.

Run node v30/accounting.test.cjs for dashboard and payment tests with simulated data.
