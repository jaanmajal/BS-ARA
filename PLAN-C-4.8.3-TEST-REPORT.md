# BS-ARA Plan C Hybrid Beta 4.8.3 — Test Report

Build date: 29 December 2026
Source baseline: organiser-supplied Plan C 4.7.4 Full Laptop backup

## Automated regression tests
- Python: 41/41 passed.
- JavaScript regression: 3/3 passed, including Event Day Centre post-Start-Race form availability, Catch-up/Exhibition options, paid phone requirement and Free phone exemption.
- All top-level JavaScript files passed node --check.
- All top-level Python files passed python -m py_compile.

Coverage includes:
- Existing Event Day Centre, payment, check-in, reconciliation and participant tests.
- Existing group draw, PREPARATION and Start Race lifecycle tests.
- Laptop-native payment settings: Cash, QR, Both and Free.
- Free requires RM0.00; paid methods require a positive fee.
- Main-imported payment settings cannot be overridden locally.
- Payment settings lock after official draw.
- Free participant creation and editing without phone number.
- Paid participant creation still requires a valid phone number.
- Free late entry after Start Race without phone, while retaining Catch-up/Exhibition and active-group restrictions.
- Full Cash and verified QR walk-ins return PAID; pending QR remains pending.

## Local server acceptance smoke
- Local server returned HTTP 200.
- Created a disposable laptop-native Free event.
- Registered a Free participant without phone; amount received was RM0.00 and no payment due was created.
- Updated laptop-owned event settings to RM25.50 / Both through Event Setup API.
- Paid registration without a phone number was rejected.
- Full Cash registration with a valid phone and full cash confirmation was accepted and returned PAID; cash collected was RM25.50.

## Database preservation
- SQLite integrity_check: ok.
- station.sqlite SHA-256: dd71f7fd65f0614bca1b3b70b771cfb50c5b93de4c643a22a0528e8d163f0215
- This matches the station.sqlite bytes in both the organiser-supplied 4.7.4 ZIP and the 4.8.2 package.
- No schema migration required.
- ZIP integrity: OK; 91 entries.

## Not yet physically accepted
- Organiser Windows laptop, Android, iPhone, TV, printer, venue router, mobile 4G relay and complete Plan A/B/C field rehearsal.
- Live Firebase Rules and Apps Script deployment were not changed or tested by this package build.
