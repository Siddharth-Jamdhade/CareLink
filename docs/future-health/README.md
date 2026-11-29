# CareLink at the Future Health Digital Innovation Challenge

**Track:** Population Health · Closing the Screening-to-Care Loop

CareLink links paper antenatal-care (ANC) records to follow-up. Staff photograph an ANC card, review the extracted fields, and use a ₹50 passive NFC wristband to bring up the linked record at a return visit. The patient app shows the recorded care plan, pregnancy progress, and upcoming visits. Staff can use the wristband workflow with patients who do not have a smartphone.

## Start here

- [Watch the challenge demo](https://drive.google.com/file/d/1Asm9NFfQTjnQf7w_SfjCVBVm0M9cfJU2/view?usp=drive_link)
- [Download the public submission deck](./CareLink-Future-Health-Submission.pptx)
- [Open the hospital portal](https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site/)
- [Open the patient app](https://carelink-hospital-portal-sj.jamdhadesiddharth69.chatgpt.site/mobile)

The video and deck are the first stops for judging. The portal and app require authorized accounts.

## The workflow

| Step | What happens |
| --- | --- |
| Capture | Staff photograph a paper ANC card. The extraction workflow produces structured fields for review. |
| Check | Retrieval-augmented generation (RAG) finds the closest applicable form template. Staff check for mismatches, missing protocol items, and abnormal values. |
| Save or escalate | Nurses can save matching entries after review. Flagged entries go to a doctor queue. A doctor verifies the entry, adds remarks, and approves it before it is saved. |
| Improve the form | Doctor-approved feedback can refine reusable form structure. The shared feedback index excludes patient observations and identifying information. |
| Follow up | The proposed pilot tracks notification, acknowledgement, confirmatory testing, referral acceptance, attendance, treatment initiation, and documented closure. A named owner and due time make open cases visible. |

## What the team tested

- **Four real-patient app tests.** The team reports that a doctor checked the AI-extracted information and found **95–98% correct** across these tests. This is a small prototype result.
- **Over 20 synthetic ANC documents.** The team used synthetic documents to exercise the extraction and template checks.
- **87% less data-entry time** and **under three seconds for NFC record loading** in internal prototype tests. The deck lists these separately from proposed pilot targets.

## Proposed pilot

Start at one primary health centre (PHC) in Nagpur. Test staff-led communication and patient acknowledgement, validate NFC attendance, and track referral completion, time to notification, and reasons for delay. The six-month target is five PHCs and 400 mothers in one district. Clinical escalation and documented closure remain under authorized staff control.

## Code

- [Companion implementation](../../carelink-handoff) contains the React frontend and FastAPI backend, including the ChromaDB workflow.
- [Project README](../../README.md) explains the repository structure and implementation.
