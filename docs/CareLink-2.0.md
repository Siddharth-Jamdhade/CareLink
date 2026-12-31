# CareLink 2.0 · Portable records across hospitals

The current USB scanner reads a card ID and opens its locally mapped hospital link. The following design proposes a shared patient index, protected offline summaries on NTAG216 wristbands and a synchronization queue at each participating hospital.

## Finding older prescriptions at a new hospital

1. Hospital X scans the band and reads an opaque CareLink patient identifier. The clinician confirms the patient's identity, including when a local hospital number differs.
2. The hospital service checks the staff member's permissions and applicable consent for the requested patient and documents. Record each access in an audit log. A copied tag ID by itself grants no access.
3. The service looks up the patient's authorized encounters across participating hospitals by the stable CareLink ID. Keep a mapping from each hospital's local patient number to this ID. Resolve ambiguous identities manually.
4. Return a dated list with the issuing hospital, consultation ID, document type and version. Selecting a prescription makes a fresh authorized request for the original document. D1 can hold the index and R2 the source files.
5. If a file is missing, show its availability and request it from the originating hospital. A compact summary cannot reconstruct an original prescription. Offline, show only the available authenticated summary and any authorized local records, with the last sync time.

## Visit 13 with twelve occupied slots

Save the full new consultation and a pending synchronization event in a single local transaction. Give each event a unique visit ID, patient ID, originating facility, previous version and timestamp. Keep the full consultation and its linked originals in durable storage.

| State of the oldest summary | Action |
| --- | --- |
| The server confirms the complete matching version and all referenced files | Replace the oldest slot with the new summary, read it back and verify it before committing the new band version. |
| The cloud lacks a record and a complete local copy exists | Upload the record and files, then wait for a durable acknowledgement matching the patient, visit, revision and content digest. |
| Only the summary exists, a check fails or connectivity is unavailable | Preserve the oldest summary, flag the missing backup, and keep the new visit pending locally. Retry when online and update the band at the next tap. |
| Two facilities submit conflicting changes from the same version | Retain both events and refer the conflict for doctor review. Use event IDs to deduplicate retries. |

An archived first visit permits the band to display visits 2 through 13. Confirm the upload of visit 13 separately. Do not label a successful band write as cloud synchronization.

## Prototype validation

Twelve summaries are an engineering target. Measure the encoded size of the patient reference, dictionary version, protected summary, visit references, authentication data and recovery space against the 888-byte budget. Reserve space for an interrupted-write recovery strategy or reduce the number of slots. Keep old data recoverable until the replacement passes verification.

Use two configured hospital devices and fictional data. Exercise an offline thirteenth visit, failed file upload, duplicate retry, interrupted write, conflicting edits and a successful second tap. Record the verified visit count, omitted fields, retrieval time and whether each original prescription is recoverable.
