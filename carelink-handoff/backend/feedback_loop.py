"""Idempotent, privacy-preserving feedback: learn field structure, never patient values."""
import asyncio
import json
import os
import uuid
from threading import Lock
from datetime import datetime, timezone
from pathlib import Path
from rag_knowledge import feedback_document
from rag_pipeline import collection

_stats_lock = Lock()

async def add_verified_case_to_kb(case_id: str, verified_form: dict, source=None, guide="fields"):
    doc = feedback_document(case_id, verified_form, source, guide)
    # This tier is read only by exact ID. It is excluded from the seed vector search.
    # Local feature hashing keeps the Chroma row valid even if Gemini is offline.
    import hashlib
    vector = [0.0] * 768
    for feature in json.loads(doc['metadata']['field_paths']) + ['checklist']:
        bucket = int.from_bytes(hashlib.sha256(feature.encode()).digest()[:4], 'big') % len(vector)
        vector[bucket] += 1.0
    col = await asyncio.to_thread(collection)
    metadata = {**doc['metadata'], 'date': datetime.now(timezone.utc).isoformat(), 'embedding_model': 'carelink-reviewed-v2'}
    await asyncio.to_thread(col.upsert, ids=[doc['id']], documents=[doc['content']], embeddings=[vector], metadatas=[metadata])
    def write_stats():
        with _stats_lock:
            all_metadata = col.get(include=['metadatas'])
            stats = {'total_documents': col.count(), 'doctor_verified_cases_added': sum(m.get('pattern_version') == 2 for m in all_metadata['metadatas']), 'last_updated': metadata['date']}
            target = Path(os.getenv('CARELINK_KB_STATS_PATH', Path(__file__).parent / 'kb_stats.json'))
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = target.with_name(target.name + '.' + uuid.uuid4().hex + '.tmp')
            temporary.write_text(json.dumps(stats, indent=2), encoding='utf-8')
            os.replace(temporary, target)
            return stats
    stats = await asyncio.to_thread(write_stats)
    print(f"Knowledge base updated. Total documents: {stats['total_documents']}")
    return stats
