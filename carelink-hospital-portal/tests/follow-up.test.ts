import assert from 'node:assert/strict';
import test from 'node:test';
import {attendanceNote, latestFollowUpAssignee, validFollowUp} from '../app/follow-up';
import {patientView} from '../app/patient-model';

const now = new Date('2026-11-28T20:00:00Z');
const appointment = (date: string) => ({id: date, date: '2026-11-11', text: 'Consultation', type: 'Clinician entered', structured_form: {next_appointment: date}});

test('NFC selects the latest appointment within seven hospital calendar days', () => {
  assert.equal(attendanceNote([appointment('2026-11-21'), appointment('2026-11-30')], now), null);
  assert.equal(attendanceNote([appointment('2026-11-22')], now)?.structured_form.matched_appointment, '2026-11-22');
  const notes = [appointment('2026-11-28'), appointment('2026-11-29')];
  const event = attendanceNote(notes, now)!;
  assert.equal(event.structured_form.matched_appointment, '2026-11-29');
  assert.equal(event.structured_form.attended_at, now.toISOString());
  assert.equal(attendanceNote([...notes, event], now), null);
  const view = patientView({id:'fictional', notes:[...notes, event], documents:[]}, now);
  assert.deepEqual(view.appointments.map(item=>[item.date,item.attended]), [['2026-11-28',false],['2026-11-29',true]]);
});

test('an actionable follow-up requires a named roster member and survives later unrelated notes', () => {
  assert.equal(validFollowUp(true, 'Unassigned', 'Dr. Test'), false);
  assert.equal(validFollowUp(true, 'Dr. Test', 'Dr. Test'), true);
  assert.equal(latestFollowUpAssignee([{structured_form:{assigned_to:'Nurse Priya'}}, {type:'auto_attendance'}]), 'Nurse Priya');
});
