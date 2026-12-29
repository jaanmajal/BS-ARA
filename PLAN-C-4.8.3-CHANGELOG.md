# BS-ARA Plan C Hybrid Beta 4.8.3

Build date: 29 December 2026
Baseline: organiser-supplied Plan C 4.7.4 Full Laptop backup
Release scope: laptop-native event payment configuration and Free-entry phone exemption

## Event creation and payment settings
- Laptop-created events require the organiser to choose Solo/Team format, full entry fee and allowed payment method.
- Allowed methods: Cash, QR, Both (Cash + QR), or Free.
- Free is valid only with RM0.00. Paid methods require a positive fee.
- Settings are saved in both registrationInfo47 and legacy registrationInfo for compatibility.
- Laptop-owned event settings can be edited in Event Setup before official draw confirmation.
- Payment settings lock after official draw confirmation or Start Race.
- Main-imported events continue to inherit payment settings from Main Registration Centre. Plan C cannot override them locally.

## Participant registration
- Laptop-created events can register local participants without first importing an online registration package, once valid event settings exist.
- Free registration hides and does not require a phone/WhatsApp number.
- Free entries record RM0 received and create no payment transaction.
- Paid entries continue to require a valid phone/WhatsApp number and the exact configured full fee.
- Cash requires confirmation that the full amount was physically received.
- QR remains pending until the organiser independently verifies the full incoming bank payment. No manual bank-reference entry is required.
- Full Cash and verified QR walk-ins are reported as PAID; pending QR remains pending.

## Registration after Start Race
- New local participants may be added after Start Race only through the existing late-entry flow.
- The organiser must select Catch-up or Exhibition.
- The selected group must have a valid late-entry route; active/finished group restrictions remain enforced.
- Free late entries do not require a phone number, but do not bypass Catch-up/Exhibition eligibility or group restrictions.
- Editing existing participant details remains locked after official draw / Start Race unless the audited reopening process is used.

## Preservation and deployment
- Original station.sqlite is byte-identical to the organiser-supplied 4.7.4 backup.
- No database schema migration is required for 4.8.3.
- No Main website, Firebase Rules, Firebase data or Apps Script deployment is included in this laptop package.
- This is a complete laptop package, not an overlay patch.
