# App Privacy answers (App Store Connect, App Privacy)

Apple asks what data the app "collects": data sent off the phone and kept by you or a partner
for longer than it takes to answer the request. Pantry Prep keeps the store on the phone, so the
answers are short. Re-check these if the photo scan changes how photos are sent or kept.

## Do you or your third-party partners collect data from this app?

**Yes**, for one data type:

| Data type | Collected? | Linked to the user? | Used for tracking? | Purposes |
| --- | --- | --- | --- | --- |
| Photos or Videos | Yes, only when the person uses photo scanning | No | No | App Functionality |

Why: photos taken for a scan are sent to Anthropic (Claude) to read the food in them. Anthropic may
keep API inputs for a limited time for safety checks, which counts as collection under Apple's
definition even though Pantry Prep keeps nothing.

Everything else is **not collected**:

- Store contents, household size, best-before dates, kit checklist: stay on the phone.
- Allergies and diet (health data): stay on the phone.
- Barcode numbers: sent to Open Food Facts to look up a product. A product barcode is not data
  about the person, and nothing identifying is sent with it. Not declared.
- Reminders: scheduled on the phone, no server.
- No analytics, crash reporting, adverts, accounts, contact details or location. The only identifier is the scan device id (below).

## Tracking

**No.** The app does not track people across other companies' apps or websites, and contains no
advertising or analytics SDKs. It never shows the App Tracking Transparency prompt.

## Privacy manifest

`ios/App/App/PrivacyInfo.xcprivacy` matches these answers (Photos or Videos, App Functionality,
not linked, no tracking) and declares the UserDefaults and file timestamp API reasons the
Capacitor plugins use.

## Scan limits (since the scanner moved to the Cloudflare worker)

The worker counts photos against a random device id and the IP address, and deletes the counts at
the next midnight UTC. Cloudflare request logs (with IP) last a few days. Apple counts data kept
beyond the request as "collected", so the cautious answer is to also declare:

| Data type | Collected? | Linked to the user? | Used for tracking? | Purposes |
| --- | --- | --- | --- | --- |
| Device ID | Yes, only when the person uses photo scanning | No | No | App Functionality |

Feedback opens the person's own email app or GitHub, outside the app, so it is not declared.

## Before submitting

- The privacy notice (`src/legal.ts`, also built as `privacy.html`) now has an iPhone section and
  describes the scanner, its limits and logs. Re-check it against these answers if anything changes.
- Privacy Policy URL: https://eddie23c.github.io/Pantry-Prep/privacy.html
- Fill in `COMPANY` in `src/legal.ts` once the company is registered.
