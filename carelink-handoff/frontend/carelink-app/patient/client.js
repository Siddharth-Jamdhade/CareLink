// Only the patient session endpoints. No local patient database or demo credentials.
const actions = new Set(['me','login','logout','acknowledge','password']);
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
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || 'Unable to load your hospital record.');
      error.status = response.status;
      throw error;
    }
    if (['me','login','acknowledge'].includes(action) && !result?.patient?.id) throw Error('Invalid patient response');
    return result;
  } catch (e) {
    if (e.status) throw e;
    throw Error('Could not reach your hospital. Check your connection and try again.');
  } finally { clearTimeout(timer); }
}
