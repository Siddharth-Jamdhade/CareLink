# CareLink hospital portal

Hospital portal and linked private patient app, with cloud-backed registration, records and visit history.

React + TypeScript, Tailwind CSS, Lucide, Vinext, Cloudflare D1 (patient data and salted PBKDF2 password hashes), R2 (original documents). Cloud API operations require authenticated hospital sign-in; hosting audience controls are preserved. A wristband URL routes to one patient; it does not grant public access. Grant hospital staff access through the hosting access controls before they can open it.

Registration persists profiles in D1. Original PDF/image uploads persist in R2. Consultation notes, manual records, contacts, per-field review statuses and correction history persist with each patient. Ayushi is explicitly fictional demo data; edits to the demonstration are session-only. Real patient records are cloud-backed.

## Messaging

Configure runtime secrets through Sites settings, never in source:

- TWILIO_ACCOUNT_SID
- TWILIO_AUTH_TOKEN
- TWILIO_FROM (SMS-capable sender, or `whatsapp:+...`)
- TWILIO_CHANNEL (`sms` by default, or `whatsapp`)

Twilio WhatsApp recipients must meet your account's opt-in/template or sandbox conditions. An API-accepted message is displayed as pending delivery, never as delivered. This portal does not implement delivery webhooks. When messaging is not configured, credentials are shown once for secure handover. Hospital-issued usernames and passwords work in the linked patient app at /mobile. The Android 1.2.6 test APK bundles the patient screens and uses the same patient API.

## NFC

Open patient > Wristband link > copy the URL > use an NFC writer to encode an HTTPS NDEF URL. Tapping with a compatible phone opens that patient's record after hospital authentication. The portal supports pasted profile URLs/IDs; browser NFC and camera scanning are not implemented.

## Integrations and limitations

Uploaded PDFs and images are sent server-side to Gemini using GEMINI_API_KEY and GEMINI_MODEL. Structured output is validated and saved as unreviewed source-linked fields. Cards populate from those fields, and distinct documented visits appear as numbered encounters. An optional GEMINI_FALLBACK_MODEL is used for transient provider failures. Extraction never overwrites clinician-entered registration details; missing summary fields can display source-backed values, with the separate extracted profile panel identifying provenance. Existing originals can be extracted using the records screen. Source quotes, page numbers, immutable original values and correction histories are preserved. Visit metadata remains transcribed, not verified clinical fact. Demo source documents demonstrate field review, corrections and audit history. DigiLocker, identity verification and scheme eligibility checks are not connected. Educational clinical resources are placeholders pending approved content. No diagnoses, clinical risk scores or treatment recommendations are generated.

## Development

`npm run dev`, `npm run db:generate`, `npm run build`. Apply generated migrations locally before testing records; hosted publication applies them to D1. Server requires authenticated workspace identity; use `/signin-with-chatgpt?return_to=/` locally.

## Validation

`node --experimental-strip-types --test tests/record-model.test.mjs` checks source-date grouping, explicit visit links, missing dates, partial review and corrected card values. Live extraction passed with two fictional documents using gemini-3.5-flash-lite: automatic section/category assignment, dated visits, persistence, correction audit/original preservation, stale-write rejection and signed-out access were verified. Other models returned overload errors; transient failures preserve the original and show an explicit retry option. No real patient data is included in source or tests.

## Portal removal and NFC cloud retention

Patients, source records, visits and consultation notes can be removed from the hospital portal after confirmation. This is visibility removal, never permanent cloud deletion. Hidden items can be restored from Hidden data / Cloud archive. Shared-source visits preserve the other encounters. NFC links use `?patient=<id>&view=cloud` to retrieve the complete retained cloud record, including hidden history and patients, as a read-only view. Legacy direct patient URLs without a view flag also use the retained cloud view. Internal directory navigation uses `view=portal`. Authenticated original-file links remain readable while hidden. Hospital sign-in remains required. Source files and photographs are retained in cloud storage; no hard-delete or purge action is offered.

## RAG-assisted entry

Open a registered hospital patient and choose Prepare entry. The RAG assistant retrieves the top three Gemini-embedded KB sources from the hosted D1 vector index. The companion Python/FastAPI implementation uses persistent ChromaDB. Doctor approval is restricted to CARELINK_DOCTOR_EMAILS on Sites, and existing clinician roles / patient assignments in FastAPI. Patient facts are not fabricated from normal-case templates. Feedback stores only de-identified field structures, not patient observations. Voice capture is implemented but disabled until SARVAM_API_KEY is configured. See the workspace RAG_IMPLEMENTATION.md for commands, endpoint contracts and validation.


## Linked patient mobile app (November 2026)

Open `/mobile` on the same deployed origin. Patients use the existing username and password issued at registration; no account migration or second signup is needed. Patient sessions are separate from hospital ChatGPT sign-in. The Android 1.2.6 test build uses the configured hospital origin and an encrypted saved login. See the [Android guide](../MOBILE_PATIENT_LINK.md).

`/api/patient/login`, `/me`, `/file`, `/logout`, and `/password` operate only on the session-linked patient. There is no patient directory or selectable patient ID in this API. Files are checked against that patient's retained document list and R2 prefix. Sessions use a random 256-bit token in a Secure, HttpOnly, SameSite=Strict host cookie, with only its SHA-256 hash stored in D1. Sessions expire after eight hours; logout revokes them and password change revokes every session. Passwords use the same PBKDF2 format as existing registration. Login limits apply per account and Cloudflare client IP. Mutation requests require the exact origin and a patient client header. No patient records or passwords are stored in localStorage.

Hospital API access now checks `CARELINK_STAFF_EMAILS` plus `CARELINK_DOCTOR_EMAILS`, comma-separated email allowlists, using the platform-authenticated identity. The existing doctor email remains authorised. Patient credentials never grant hospital or RAG access; being signed into ChatGPT alone is insufficient.

The patient dashboard shows EDD, gestational stage, progress, private profile, recorded appointments, linked visit history, original documents, laboratory and ultrasound details, supplements, immunisation, care/diet plans and care contacts. Staff can use **Start consultation** to record patient-facing care instructions, a diet plan and next appointment (date, time, clinic). These are displayed as recorded; the app does not book appointments or generate treatment. RAG-confirmed notes and extracted next-appointment fields are included with review labels.

Dating uses the hospital-recorded ISO EDD, or an explicitly labelled estimate from GA at registration plus elapsed calendar days in Asia/Kolkata. Without valid dating, the current stage is unknown. The reused Three.js model covers 12–40 weeks, labelled as an educational illustration rather than an actual scan. Users can explore a different week with a clear preview label. General meal ideas link to NHS pregnancy nutrition guidance; individual prescriptions or condition-specific diets are never invented. Missing information is shown as not recorded.

Portal-hidden patients/history remain readable through their authenticated patient account, matching the retained-cloud/NFC policy. Refresh, visibility changes and a one-minute poll load current cloud information.

Checks: `npx tsc --noEmit`; `node --import tsx --test tests/patient.test.ts tests/deletion.test.ts tests/rag-policy.test.ts tests/record-model.test.mjs`. A local integration test with two fictional accounts also verified login, cross-account profile/file isolation, hospital/RAG denial, CSRF rejection, cloud-history retention, logout and password revocation. Browser QA covered login/reload, appointments, plans, profile, history, 3D rendering and 390px responsive layout.


## Single-visit uploads and extracted-visit RAG

Selecting multiple files in one upload now creates one visit by default. A shared batch/visit ID binds every original before extraction begins and remains stable through extraction and retries. The Visit grouping selector can instead attach all selected pages to an existing visit. Each original is still stored separately. Original dated encounters remain in sourceVisits and field sourceVisit metadata; conflicting source dates are disclosed rather than silently choosing a visit date. Legacy records are not automatically regrouped.

After the full batch is extracted, the portal automatically compares the combined source-linked visit facts and documented symptoms with the RAG index. It shows an extracted summary, the top three references, retrieval similarity and reference fields to review inside Patient journey. It never infers additional patient symptoms or diagnoses. Low similarity means no close match in this KB, not proof that information is medically novel.

Every extracted-visit result starts Unverified. A matching, unflagged result can be explicitly source-verified by authorised staff. New, unmatched, flagged or already-escalated information requires an allowlisted doctor. Uploaded-visit cases use the existing doctor queue. A doctor can correct structured values and the summary, verify and publish, or keep the information unverified. Reference matches never grant automatic verification. These uploaded summary decisions do not copy patient facts into the shared knowledge index.

Comparisons are cached by a fingerprint of the exact source set. Corrections, additions and changed extraction invalidate earlier verification; stale results cannot be submitted or approved until recomparison. New comparisons supersede obsolete pending drafts without deleting their history. Cloud/NFC read-only views can read retained comparison snapshots, while write operations require active portal records.

New endpoints (hospital-authenticated): POST /api/rag/visit-analyze, /visit-result, /visit-escalate and POST /api/doctor/visit-verify. Existing manual RAG entry and doctor-review endpoints remain supported. No database migration is required; cases use the existing rag_cases table.

Validation adds seven upload/grouping policy tests. The local integration exercised three real Gemini-extracted fictional images as one visit, combined retrieval/generation, duplicate-comparison caching, doctor queueing, both verification decisions, source-change invalidation and anonymous access rejection. Browser QA exercised multi-file selection and automatic extraction/comparison, plus the uploaded-visit doctor review screen.


## Record intake and verified dashboard publication

The patient-summary Original records action is now a highlighted Add records box. Its intake offers Add images from gallery (multiple images/PDFs) and Take a photo (environment-camera picker, repeatable captures). Selected originals are one visit by default, with optional linkage to an existing visit. Device/browser support governs camera availability; no automatic camera permission is requested.

A full-width History & visits panel sits immediately below From uploaded records. Visit 1, Visit 2 and other compact tabs open their respective summaries, with the latest visit selected by default. The source-linked extraction table follows the requested two-column layout: provider/date, hospital/document type, documented diagnosis/symptoms, medicines/GA, next appointment/tests, prior history and unclear extraction notes. All selected pages remain available as originals.

The ANC documentation checker links to published NHM/MoHFW references: early registration and first ANC, blood group/Rh, haemoglobin, urine investigations, GDM screening window, and additional ANC package records. Tests that are only requested do not count as completed results. It distinguishes missing documentation, uploaded/unverified results and reviewed records. Conflicting source gestational weeks are disclosed. This is a documentation aid for selected ANC records, not a complete clinical protocol, government-database integration, proof of missed care or a patient-risk score. Reference links and timing qualifications are displayed in the UI.

At the end of the extraction review are Verified / Send to Doctor. Information retrieved from RAG identifies related reference material, with the patient's values still attributed to their originals. Staff verification requires an explicit source-confirmation checkbox and a server-validated matching, nonflagged draft. New/unmatched/flagged/pending cases cannot bypass doctor review. Doctor verification includes editable values/units for every extracted field, not just free-text summary corrections.

Approved fields receive server-owned publication metadata and source-review audit entries. Patient and case changes commit in one conditional D1 batch. Only published values populate new-record dashboard cards, including laboratory, ultrasound, supplements, coverage and masked ABHA/identity fields; original registration values are preserved. DigiLocker and government identity verification remain disconnected. Generic record saves cannot forge publication or change original file keys, and changing an approved value/attribution or withdrawing its source review retracts publication. Source fingerprints track material fields and review status, so stale cases need comparison again. Doctor corrections retain original extraction values and regenerate the displayed structured summary from corrected facts.

Validation: 39 unit/regression checks; TypeScript; real-provider local integration for staff publication, retraction, mandatory doctor review and structured doctor correction; browser gallery upload of two pages into one new visit, older visit navigation, matching verification and updated laboratory cards. Camera capture configuration was checked; physical camera capture was not tested. All local tests used fictional data.

Unmatched or flagged upload comparisons enter the doctor queue automatically. Identity/administrative-only uploads have no clinical embedding query: they are routed directly for doctor source verification, and can populate the masked identity/ABHA card only after approval. This does not verify government identity or connect DigiLocker.

## Public source checkout

For deployment from your own Site, copy `.openai/hosting.example.json` to `.openai/hosting.json` and set the correct Site project ID locally. Keep the configuration and runtime secrets outside Git. The desktop release links to the GitHub-hosted test APK. See [reviewed RAG templates](../RAG_IMPLEMENTATION.md) for the doctor review process.
