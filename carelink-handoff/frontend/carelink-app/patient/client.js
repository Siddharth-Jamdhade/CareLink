// Only the patient session endpoints. No local patient database or demo credentials.
const actions = new Set(['me','login','logout','acknowledge','password']);

const list = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];

// Some earlier patient projections omit empty collections and store attendance in visit notes.
function patientRecord(patient) {
  const visits = list(patient.visits).map(visit => ({
    ...visit, fields: list(visit.fields), notes: list(visit.notes), documents: list(visit.documents)
  }));
  const notes = [...list(patient.notes), ...visits.flatMap(visit => visit.notes)];
  const attended = new Set();
  for (const note of notes) {
    const form = note.structured_form;
    if (form?.attended === true) {
      const date = form.matched_appointment || form.next_appointment;
      if (date) attended.add(date);
    }
  }
  const appointments = list(patient.appointments).map(appointment => ({
    ...appointment,
    attended: appointment.attended === true || attended.has(appointment.date)
  }));
  const dating = patient.dating || {};
  return {
    ...patient, visits, appointments,
    dating: {
      ...dating,
      edd: dating.edd || patient.edd || null,
      weeks: dating.weeks ?? null,
      days: dating.days ?? null,
      progress: dating.progress ?? null,
      daysToDue: dating.daysToDue ?? null
    },
    documents: list(patient.documents), plans: list(patient.plans),
    laboratory: list(patient.laboratory), ultrasound: list(patient.ultrasound),
    supplements: list(patient.supplements), immunisation: list(patient.immunisation)
  };
}

export async function request(action, body) {
  if (!actions.has(action)) throw Error('Unknown patient action');
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 20000);
  try {
    const response = await fetch('/api/patient/'+action, {
      method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      redirect: 'error', signal: controller.signal,
      headers: body ? {'Content-Type':'application/json','X-CareLink-Client':'patient'} : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(result?.error || 'Unable to load your hospital record.');
      error.status = response.status;
      throw error;
    }
    if (!result) throw Error('Invalid response');
    if (['me','login','acknowledge'].includes(action)) {
      if (!result.patient?.id) throw Error('Invalid patient response');
      result.patient = patientRecord(result.patient);
    }
    return result;
  } catch (e) {
    if (e.status) throw e;
    throw Error('Could not reach your hospital. Check your connection and try again.');
  } finally { clearTimeout(timer); }
}
