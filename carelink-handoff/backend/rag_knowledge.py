"""Shared ingestion and conservative form policy; never invent patient findings."""
import hashlib
import unicodedata
import json
import os
import re
from pathlib import Path

KB_PATH = Path(os.getenv('CARELINK_KB_PATH', Path(__file__).parent / 'data/pregnancy_knowledge_base.json'))
CLINICAL_KEYS = ('diagnosis', 'medication', 'treatment', 'management', 'dose', 'action_if', 'normal', 'advice', 'confidence', 'frequency', 'risk_category')

def field_paths(value, prefix=''):
    result = []
    if isinstance(value, dict):
        for key, item in value.items():
            path = f'{prefix}.{key}' if prefix else key
            if any(term in key.lower() for term in CLINICAL_KEYS):
                continue
            result += field_paths(item, path) if isinstance(item, dict) else [path]
    return result

def build_documents(path=KB_PATH):
    """Each template, reference, symptom map and danger-sign item is indexed separately."""
    kb = json.loads(Path(path).read_text(encoding='utf-8-sig'))
    documents = []
    for group, values in kb.items():
        if group == 'metadata':
            continue
        if isinstance(values, list):
            items = [(str(i), value) for i, value in enumerate(values)]
        elif isinstance(values, dict):
            items = list(values.items())
        else:
            continue
        for key, value in items:
            if not isinstance(value, (dict, list)):
                continue
            data = value if isinstance(value, dict) else {'items': value}
            doc_id = str(data.get('id') or f'{group}-{key}')
            title = str(data.get('title') or data.get('symptom') or data.get('condition') or data.get('full_name') or key.replace('_', ' '))
            paths = field_paths(data.get('standard_fields', data))
            # Retrieval content remains a reference. Generated form values come ONLY from nurse input.
            documents.append({'id': doc_id, 'title': title, 'content': json.dumps(data, ensure_ascii=False), 'metadata': {
                'id': doc_id, 'title': title, 'trimester': str(data.get('trimester', 'Any')),
                'flag_for_doctor': bool(data.get('flag_for_doctor', group in ('common_complications_templates', 'danger_signs_checklist'))),
                'risk_category': str(data.get('risk_category', data.get('standard_fields', {}).get('risk_category', 'Not assessed'))),
                'confidence_note': str(data.get('confidence_note', 'User-supplied draft reference; not clinically validated')),
                'source': 'knowledge_base', 'source_review_status': 'unreviewed', 'group': group,
                'field_paths': json.dumps(paths), 'source_file': Path(path).name,
            }})
    return documents

def query_text(data):
    # Names, address, patient ID and phone are deliberately excluded from embedding input.
    return json.dumps({key: data.get(key) for key in ('gestational_week', 'trimester', 'chief_complaint', 'vitals', 'symptoms')}, ensure_ascii=False)

def danger_signs(data):
    """Conservative review routing, not a diagnosis or a complete clinical triage system."""
    text = ' '.join([str(data.get('chief_complaint', '')), *data.get('symptoms', [])]).lower()
    checks = [('Vaginal bleeding', r'\b(?:heavy\s+|vaginal\s+|pv\s+)?bleeding\b'), ('Severe headache / vision changes', r'severe headache|blurred vision|visual disturbance'),
              ('Convulsions / fits', r'convulsions?|seizures?|\bfits\b'), ('Severe abdominal pain', r'severe abdominal pain'),
              ('Breathing difficulty / chest pain', r'breathless|difficulty breathing|chest pain'), ('Fluid leakage', r'leaking|gush of fluid|watery discharge'),
              ('Reduced fetal movements', r'(?:reduced|absent|no|decreased) (?:fetal |foetal |baby )?movements'), ('High fever', r'high fever|fever with chills')]
    found = []
    for name, pattern in checks:
        for match in re.finditer(pattern, text):
            before = text[max(0, match.start()-30):match.start()]
            if re.search(r'(?:no|denies|without|not having)\s+(?:\w+\s+){0,2}$', before) and name != 'Reduced fetal movements':
                continue
            found.append(name)
            break
    bp = re.fullmatch(r'\s*(\d{2,3})\s*/\s*(\d{2,3})\s*', str(data.get('vitals', {}).get('bp', '')))
    if bp and (int(bp[1]) >= 140 or int(bp[2]) >= 90):
        found.append('Recorded BP requires clinician review')
    return list(dict.fromkeys(found + data.get('danger_signs', [])))

def form_from_input(data):
    """A matching template cannot establish a patient's normal exam, diagnosis or prescriptions."""
    return {'gestational_week': data.get('gestational_week'), 'trimester': data.get('trimester'),
            'chief_complaint': data.get('chief_complaint', ''), 'vitals': data.get('vitals', {}), 'symptoms': data.get('symptoms', []),
            'observations': '', 'documented_diagnosis': '', 'documented_medications': '', 'tests_followups': '', 'next_appointment': ''}

GUIDES = {
    'fields': 'Check the fields used in the reviewed example. Leave anything undocumented blank.',
    'source': 'Check each entry against its original source and record any discrepancies.',
    'timing': 'Record when the concern began, its duration and any documented changes.',
    'units': 'Check the test name, value, unit and report date against the original report.',
    'followup': 'Check the recorded follow-up instructions and the next appointment date.',
}

def entry_key(data):
    def normal(value):
        return ' '.join(unicodedata.normalize('NFKC', str(value or '')).lower().split())
    signature = [data.get('trimester'), data.get('gestational_week'), normal(data.get('chief_complaint')),
                 sorted({normal(s) for s in data.get('symptoms', []) if normal(s)}),
                 [k for k in ('bp','pulse','weight') if normal(data.get('vitals', {}).get(k))]]
    encoded = json.dumps(signature, ensure_ascii=False, separators=(',', ':')).encode()
    return 'verified-v2-entry-' + hashlib.sha256(encoded).hexdigest()

def feedback_document(case_id, verified_form, source=None, guide='fields'):
    # Only allow known field names. No form values, case IDs or arbitrary keys go in the shared document.
    doc_id = entry_key(source or verified_form)
    fields = [k for k in ('gestational_week','trimester','chief_complaint','symptoms','observations','tests_followups','next_appointment')
              if verified_form.get(k) not in (None, '', [])]
    fields += ['vitals.'+k for k in ('bp','pulse','weight') if verified_form.get('vitals', {}).get(k)]
    answer = guide['answer'].strip() if isinstance(guide, dict) else GUIDES[guide]
    title = 'Doctor-reviewed entry checklist'
    return {'id': doc_id, 'title': title,
            'content': json.dumps({'title': title, 'field_paths': fields, 'answer': answer}),
            'metadata': {'id': doc_id, 'title': title, 'source': 'doctor_verified', 'pattern_version': 2,
                         'answer': answer, 'flag_for_doctor': False, 'field_paths': json.dumps(fields)}}
