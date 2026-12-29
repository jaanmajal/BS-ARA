# BS-ARA Plan C 4.8 — Consolidated Development Specification

Status: development branch only; no production deployment authorised.

## Release principles
- Build from the organiser-supplied complete 4.7.4 Full Laptop backup; retain the exact original station.sqlite and carry forward tested 4.8.x releases.
- Keep Plan A, Plan B, emergency Plan B -> C takeover, existing scoring, race results, penalties, Marshal backups and TV routes compatible.
- Never overwrite or recreate an existing station.sqlite. Use additive, tested migrations and verified backups.
- Keep laptop local operations available without internet.
- Keep Main website/Apps Script/Firebase changes separate from the laptop package.
- Deliver one complete laptop ZIP and one separate Main deployment package after regression tests.

## Confirmed user decisions

### Group draw and rotation
1. Do not initialize Group Rotation during Create Event or initial pre-race import.
2. Group draw is prepared immediately before competition.
3. Organiser selects group count and selects a leader for each group in a draft.
4. Leader selections remain editable until official draw confirmation.
5. After leader selection, organiser chooses either balanced random distribution of remaining drivers or manual assignment of all remaining drivers.
6. Show every group and every driver together on one overview on both laptop and TV.
7. Official draw becomes final when organiser confirms and saves the reviewed draft.
8. Initialize Group Rotation immediately after the official draw is saved, in PREPARATION/SETUP state. All SS remain closed; no Marshal rotation or race operation is enabled yet.
9. Start Race is a separate action that activates the rotation engine.
10. Changes after official draw but before race require an audited, confirmed amendment; never silently reshuffle.
11. Attendance is not a prerequisite for group draw, Start Race, scoring or DNS. Check-in controls Lucky Draw eligibility only.

### Registration and participants
- One authoritative participant record and one participant-management entry point.
- Consolidate the existing Drivers add/edit/phone-save flow and Event Day Centre walk-in creation flow.
- Event Day Centre remains the operational dashboard; its Register Participant action must open the same participant form, not a second independent workflow.
- Save name, race number, phone, team member names, group and registration metadata together.
- Preserve local Main overrides and avoid duplicate participants on retry.
- Phone numbers remain organiser-only and must never appear on TV, public results or Marshal screens.

### Payment
- Full payment only; no partial payments or outstanding partial balances.
- Cash is paid only when the full configured entry fee is physically received.
- QR is paid only after the organiser/accountant views the uploaded receipt, independently checks the full incoming bank transaction, and confirms payment.
- No manual bank-reference entry is required; the system records the confirming user's identity, timestamp and full amount.
- A receipt screenshot alone is not proof that the bank transfer was received.
- Free entries are permitted only when explicitly configured for the event, with zero fee and zero amount received.
- Payment amount must equal the configured full event fee; reject zero, partial or excess amounts for paid entries.
- Retain payment transaction history, audit actor and timestamp; prevent duplicate confirmations. A bank reference is optional metadata, not a required user input.
- Cancel must work regardless of invalid form values; Save retains validation.

### Main registration synchronisation
- Export/import registration ID, revision, race number, name, phone, team members, configured fee, allowed methods, payment status, full amount, receipt/verification metadata and available payment history.
- Preview before import; resolve conflicts; repeat sync without duplicate records.
- Preserve local payment records and newer local overrides.
- Final handover closes Main registration and makes the laptop the event-day authority.
- Legacy race backup import must be clearly labelled as legacy and must not imply that missing payment/phone metadata was imported.

### Check-in and TV
- One TV QR is the target for both venue Wi-Fi and mobile 4G.
- Local Wi-Fi check-in must continue without internet.
- Mobile 4G requires a secure relay and event-router/local DNS capability; router model and DNS features are still to be confirmed before final deployment.
- Race number only, followed by registered-name confirmation.
- Attendance does not block draw, race start, scoring or DNS.
- Check-in eligibility is required for Lucky Draw.
- Keep local attendance authoritative; reconcile cloud submissions safely.
- TV includes full group overview, optional group reveal, check-in, driver list, starting order, leaderboard, Lucky Draw and podium, with BS-ARA branding and no private data.

## Source audit findings from 4.7.5

1. The Create Event wizard performs a group draw and applyDraw44() saves it; prepareC() also creates balanced groups during initial import. This conflicts with the agreed deferred group draw.
2. The Drivers & walk-ins form has a separate Save entry and Save phone number action. driverSave43() does not include phone; contactSave43() is a separate API call.
3. Event Day Centre has a second independent Register walk-in form.
4. eventDayPanel47() defaults missing/zero registration fee to Free. The walk-in amount is editable. add_walkin() accepts a positive amount for a Free entry when configured fee is zero because the equality check is conditional on a nonzero fee.
5. Main export has basic phone/method/paid/amount fields, but not a complete financial transaction history or full receipt/verification metadata.
6. server.py maps all unexpected exceptions to the generic message Invalid data or disk error, with no local traceback log. The exact cause of the user's live error cannot be confirmed without the actual station database or a server-side diagnostic log.
7. refreshEventDay47() replaces the summary element with the error text when /day-summary fails. It does not preserve a clear roster fallback.
8. eventday47.init() creates tables but only has explicit additive migration handling for checkin47.token_value and Lucky Draw winner metadata. A schema/version audit and migrations are required for every 4.7 table.
9. Existing tests pass (17/17) but do not cover the above defects, legacy SQLite migration, idempotent walk-in retry, missing payment configuration, Main payment history export, or the complete group lifecycle.

## Required test gates
- Legacy and current station.sqlite migration; PRAGMA integrity_check; verified pre-migration backup and rollback.
- All participant create/edit/withdraw/restore paths, phone and team-member persistence.
- Full-payment Cash, QR receipt review and confirmation, Free configuration, invalid amounts and duplicate submissions.
- Main registration import, repeated sync, conflict handling, local override preservation, final handover and reconciliation.
- Group draw lifecycle: event creation without draw, leader draft, random/manual assignment, complete laptop/TV overview, official save initializes disabled PREPARATION rotation, Start Race activates rotation.
- Check-in local Wi-Fi, 4G relay staging, duplicates, teams, offline fallback and Lucky Draw eligibility.
- Plan A, Plan B, emergency takeover, Marshal backup, scoring, manual input, reports and TV regression.
- Windows laptop and real Android/iPhone testing.

## Deployment boundaries
- Development branch: feature/plan-c-48-consolidated.
- No merge, Firebase Rules publication, Apps Script deployment or production laptop replacement until staging tests and explicit user approval.
- The actual router model is needed to finalize universal single-QR split-DNS configuration.
- The live station.sqlite is not included in the source ZIP. Inspect its schema/integrity on a copy only; never replace the user's original database.


## 4.8.3 — Laptop-native registration and payment settings
- Create Event on this Laptop must capture registration format (Solo or Team), full entry fee and allowed payment method (Cash, QR, Both, Free).
- Free is valid only with RM0.00. Paid methods require a positive full entry fee.
- Store settings in registrationInfo47 and legacy registrationInfo fields for compatibility.
- Laptop-owned Event Setup can edit fee/method before official draw confirmation. Lock these settings after official draw or Start Race.
- Main-imported events retain Main Registration Centre as the fee/method authority. Plan C must not override Main settings locally.
- New participants can be registered locally for laptop-created events without requiring an online import, subject to the existing draw/race safety rules.
- Free registrations hide and do not require phone/WhatsApp; record zero received and create no payment transaction.
- Paid registrations still require a valid phone/WhatsApp and exact full fee. Cash must be confirmed physically received; QR remains pending until independent bank verification.
- Free late entries after Start Race remain subject to the existing Catch-up/Exhibition routing and active-group restrictions.
- Return PAID immediately for full Cash and verified QR walk-ins; pending QR remains pending.

### 4.8.3 verification
- 40/40 Python regression tests passed.
- 2/2 JavaScript regression tests passed.
- All top-level JavaScript syntax checks and Python compilation passed.
- Disposable local server smoke test passed: Free no-phone registration, local payment-settings update, paid no-phone rejection, and full Cash registration returning PAID.
- Original station.sqlite is byte-identical to the 4.8.2 package and organiser 4.7.4 baseline; no schema migration required.
- No production Main, Firebase Rules or Apps Script deployment performed.
