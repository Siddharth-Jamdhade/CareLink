const DAY = 86_400_000;

export function followUpStaff(name: string) {
  const staff = ['Nurse Priya', 'Nurse Rekha', 'ANM Sunita'];
  if (name) staff.push('Dr. ' + name.replace(/^Dr\.?\s+/i, ''));
  return staff;
}

export function validFollowUp(actionable: boolean, assignee: string, name: string) {
  return (!actionable && assignee === 'Unassigned') || followUpStaff(name).includes(assignee);
}

export function latestFollowUpAssignee(notes: any[]) {
  return notes.findLast(note => note.structured_form?.assigned_to)?.structured_form.assigned_to;
}

export function attendanceNote(notes: any[], now = new Date()) {
  const date = now.toLocaleDateString('en-CA', {timeZone: 'Asia/Kolkata'});
  const cutoff = new Date(Date.parse(date) - 7 * DAY).toISOString().slice(0, 10);
  const match = notes.filter(note => {
    const appointment = note.structured_form?.next_appointment;
    return typeof appointment === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(appointment)
      && appointment >= cutoff && appointment <= date
      && new Date(appointment).toISOString().slice(0, 10) === appointment;
  }).sort((a, b) => b.structured_form.next_appointment.localeCompare(a.structured_form.next_appointment))[0];
  if (!match) return null;

  const scheduled = match.structured_form.next_appointment;
  if (notes.some(note => note.structured_form?.attended === true && (
    note.structured_form.next_appointment === scheduled || note.structured_form.matched_appointment === scheduled
  ))) return null;

  return {
    id: crypto.randomUUID(), date, visitId: match.visitId || null,
    text: 'Appointment attended — patient identified via NFC wristband scan.',
    author: 'System (NFC auto-attendance)', type: 'auto_attendance',
    structured_form: {attendance_method: 'nfc_scan', matched_appointment: scheduled, attended: true, attended_at: now.toISOString()},
  };
}
