'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertCircle,
  FileText,
  RefreshCw,
  UserCheck,
  ShieldCheck,
  ChevronDown,
  Info,
  Clock,
  ArrowUpRight,
  Play
} from 'lucide-react';

export default function VisitRagPanel({
  patientId,
  visitId,
  readOnly = false,
  sourceVersion,
  onDocument,
  onPublished
}: any) {
  const [analysis, setAnalysis] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);

  const request = useCallback(async (action: string, body: any) => {
    const response = await fetch('/api/rag/visit-' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const result: any = await response.json();
    if (!response.ok) throw Error(result.error || 'RAG request failed.');
    return result;
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setAnalysis(null);
    setError('');
    setConfirmed(false);

    request('result', {
      patient_id: patientId,
      visit_id: visitId,
      view: readOnly ? 'cloud' : 'portal'
    })
      .then(r => {
        if (active) {
          setAnalysis(r.analysis);
          setLoading(false);
        }
      })
      .catch(e => {
        if (active) {
          setError(e.message);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [patientId, visitId, sourceVersion, readOnly, request]);

  useEffect(() => {
    if (!analysis || !['analysing', 'pending'].includes(analysis.status)) return;
    const timer = setInterval(
      () =>
        request('result', {
          patient_id: patientId,
          visit_id: visitId,
          view: readOnly ? 'cloud' : 'portal'
        })
          .then(r => setAnalysis(r.analysis))
          .catch(() => {}),
      analysis.status === 'analysing' ? 5000 : 15000
    );
    return () => clearInterval(timer);
  }, [analysis?.status, patientId, visitId, readOnly, request]);

  async function act(action: string) {
    setBusy(true);
    setError('');
    try {
      const result = await request(
        action,
        action === 'confirm'
          ? { case_id: analysis.case_id, confirmed_against_source: true }
          : action === 'escalate'
          ? { case_id: analysis.case_id }
          : { patient_id: patientId, visit_id: visitId }
      );
      setAnalysis(result.analysis);
      if (result.patient) onPublished?.(result.patient);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isVerified = analysis?.verification === 'verified';
  const isDoctorVerified = isVerified && analysis?.review?.role !== 'staff';

  const formatTime = (ts?: string) => {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return ts;
    }
  };

  return (
    <section className="visit-rag modern-rag-card">
      {/* ── Card Header ── */}
      <div className="rag-header-row">
        <div className="rag-title-block">
          <span className="rag-title-icon">
            <Sparkles size={18} />
          </span>
          <div>
            <h3>Visit Summary & AI Review</h3>
            <span className="rag-subtitle">Source-linked extraction & clinical protocol check</span>
          </div>
        </div>

        <div className="rag-header-badges">
          {isVerified ? (
            <span className="badge green rag-status-pill">
              <CheckCircle2 size={14} />
              {isDoctorVerified ? 'Verified by Doctor' : 'Verified against Source'}
            </span>
          ) : analysis?.pending ? (
            <span className="badge amber rag-status-pill">
              <Clock size={14} /> Pending Doctor Review
            </span>
          ) : (
            <span className="badge neutral rag-status-pill">
              <AlertCircle size={14} /> {analysis ? 'Awaiting Verification' : 'Not Analyzed Yet'}
            </span>
          )}

          {!readOnly && analysis && (
            <button
              className="textbutton rag-refresh-btn"
              disabled={busy || analysis?.status === 'analysing'}
              onClick={() => act('analyze')}
              title="Re-run RAG comparison"
            >
              <RefreshCw size={13} className={busy || analysis?.status === 'analysing' ? 'spin' : ''} />
              <span>{busy || analysis?.status === 'analysing' ? 'Analyzing…' : 'Re-analyze'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="error" role="alert" style={{ marginTop: '1rem' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* ── Initial Load State ── */}
      {loading ? (
        <div className="rag-loading-state">
          <RefreshCw size={20} className="spin" />
          <span>Retrieving visit records…</span>
        </div>
      ) : !analysis ? (
        /* ── Empty State: Not yet analyzed (no endless spinner!) ── */
        <div className="rag-ready-state">
          <div className="rag-ready-info">
            <Sparkles size={24} className="text-blue" />
            <div>
              <strong>Ready for Clinical Protocol Alignment</strong>
              <p>Compare the extracted findings of this visit against pregnancy knowledge-base guidelines.</p>
            </div>
          </div>
          {!readOnly && (
            <button
              className="primary rag-start-btn"
              disabled={busy}
              onClick={() => act('analyze')}
            >
              <Play size={15} />
              <span>{busy ? 'Running Analysis…' : 'Run Protocol Analysis'}</span>
            </button>
          )}
        </div>
      ) : (
        /* ── Active / Completed Analysis ── */
        <div className="rag-content-flow">
          {analysis.stale && (
            <div className="rag-alert-banner warning">
              <AlertCircle size={16} />
              <span>Source files changed. Please re-run analysis to refresh protocol check.</span>
            </div>
          )}

          {analysis.status === 'analysing' && (
            <div className="rag-alert-banner info">
              <RefreshCw size={15} className="spin" />
              <span>Analysis in progress… embedding source facts and matching knowledge base.</span>
            </div>
          )}

          {/* ── Key Metrics Grid ── */}
          <div className="rag-cards-grid">
            {/* Card 1: Extracted Summary */}
            <div className="rag-metric-card">
              <div className="metric-header">
                <FileText size={16} className="text-blue" />
                <strong>Extracted Visit Data</strong>
              </div>
              <div className="metric-body">
                <div className="rag-summary-pill-box">
                  {analysis.review?.summary || analysis.extracted_summary || 'No fields extracted'}
                </div>
              </div>
            </div>

            {/* Card 2: Symptoms & Concerns */}
            <div className="rag-metric-card">
              <div className="metric-header">
                <ShieldCheck size={16} className="text-teal" />
                <strong>Documented Symptoms</strong>
              </div>
              <div className="metric-body">
                {analysis.input?.symptoms?.length ? (
                  <div className="symptoms-list">
                    {analysis.input.symptoms.map((f: any) => (
                      <div key={f.id} className="symptom-item">
                        <span>{f.value}</span>
                        <button
                          className="source-chip"
                          onClick={() => onDocument?.({ id: f.document_id }, f.id)}
                        >
                          Source p. {f.page} <ArrowUpRight size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-symptoms-chip">
                    <CheckCircle2 size={15} />
                    <span>No acute symptoms or distress flagged</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── Clinical Protocol & Knowledge Base Match ── */}
          {analysis.result && (
            <div className="rag-knowledge-card">
              <div className="knowledge-header">
                <div className="knowledge-title">
                  <strong>Protocol Alignment Check</strong>
                  <span className="match-pill">
                    {analysis.result.match_status === 'no_close_match' ? (
                      <span className="dot dot-neutral" />
                    ) : (
                      <span className="dot dot-success" />
                    )}
                    {analysis.result.match_status === 'no_close_match'
                      ? 'No complete template match'
                      : 'Template match'}
                    {' · '}
                    {analysis.result.similarity}% similarity
                  </span>
                </div>
              </div>

              <p className="knowledge-explanation">{analysis.result.explanation}</p>
              {analysis.result.template_answer && <div className="knowledge-explanation">
                <strong>Doctor-reviewed instruction</strong> {analysis.result.template_answer}
                <p>Fields to check · {analysis.result.fields_to_review.join(', ')}</p>
              </div>}

              {analysis.result.requires_doctor && (
                <div className="rag-notice-badge">
                  <UserCheck size={14} />
                  <span>Doctor verification required for this entry.</span>
                </div>
              )}

              {analysis.result.warnings?.length > 0 && (
                <div className="rag-alert-banner danger">
                  <AlertCircle size={16} />
                  <span>Flagged items: {analysis.result.warnings.join('; ')}</span>
                </div>
              )}

              {analysis.result.sources?.length > 0 && (
                <div className="rag-sources-grid">
                  {analysis.result.sources.map((s: any) => (
                    <div key={s.id} className="rag-source-chip">
                      <strong>{s.title}</strong>
                      <small>
                        {s.id} · {s.similarity}% match
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Doctor Verification Audit History Card ── */}
          {analysis.review && (
            <div className="rag-audit-card">
              <div className="audit-icon">
                <UserCheck size={20} />
              </div>
              <div className="audit-details">
                <div className="audit-title-row">
                  <strong>
                    {analysis.review.decision === 'VERIFY'
                      ? analysis.review.role === 'staff'
                        ? 'Staff Verified & Published'
                        : 'Doctor Verified & Published'
                      : 'Doctor Review Pending'}
                  </strong>
                  <span className="audit-time">
                    {formatTime(analysis.review.reviewed_at)}
                  </span>
                </div>
                <p className="audit-notes">{analysis.review.notes}</p>
                <small className="audit-reviewer">Reviewer: {analysis.review.reviewer}</small>
              </div>
            </div>
          )}

          {/* ── Collapsible Source Facts ── */}
          {analysis.input?.facts?.length > 0 && (
            <details className="rag-source-facts-toggle">
              <summary>
                <span>View all verified facts ({analysis.input.facts.length})</span>
                <ChevronDown size={14} />
              </summary>
              <div className="facts-grid">
                {analysis.input.facts.map((f: any) => (
                  <div key={f.id} className="fact-pill">
                    <span className="fact-name">{f.name}:</span>
                    <strong className="fact-val">
                      {f.value} {f.unit}
                    </strong>
                    <button
                      className="fact-source-link"
                      onClick={() => onDocument?.({ id: f.document_id }, f.id)}
                    >
                      p.{f.page}
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}

          {/* ── Verification Action Bar ── */}
          {!readOnly && (
            <div className="rag-action-footer">
              {!isVerified && (
                <label className="verification-toggle-box">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={e => setConfirmed(e.target.checked)}
                  />
                  <span>I have verified these extracted values against the original records</span>
                </label>
              )}

              <div className="rag-buttons-cluster">
                <button
                  className="primary rag-cta-verify"
                  disabled={
                    busy ||
                    !confirmed ||
                    analysis.stale ||
                    analysis.pending ||
                    isVerified ||
                    analysis.status !== 'draft' ||
                    analysis.result?.match_status !== 'reference_match' ||
                    analysis.result?.requires_doctor
                  }
                  onClick={() => act('confirm')}
                >
                  <CheckCircle2 size={16} />
                  {isVerified ? 'Verified' : 'Verify & Publish to Dashboard'}
                </button>

                <button
                  className="rag-cta-escalate"
                  disabled={busy || analysis.stale || analysis.pending || isVerified}
                  onClick={() => act('escalate')}
                >
                  <UserCheck size={16} />
                  {analysis.pending ? 'Pending Doctor Review' : 'Send to Doctor'}
                </button>
              </div>

              {(analysis.result?.match_status === 'no_close_match' ||
                analysis.result?.requires_doctor) &&
                !isVerified && (
                  <p className="rag-footer-hint">
                    <Info size={14} />
                    <span>This entry will populate dashboard cards once verified by a clinician.</span>
                  </p>
                )}
            </div>
          )}

          {/* ── Discreet Protocol Disclaimer Accordion ── */}
          <div className="rag-disclaimer-wrap">
            <button
              type="button"
              className="disclaimer-toggle"
              onClick={() => setShowDisclaimer(!showDisclaimer)}
            >
              <Info size={12} />
              <span>Protocol Reference & Compliance Notice</span>
              <ChevronDown
                size={12}
                style={{
                  transform: showDisclaimer ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s'
                }}
              />
            </button>
            {showDisclaimer && (
              <div className="disclaimer-text-body">
                Similarity scores represent knowledge-base retrieval alignment, not clinical
                risk. Transcribed fields are preserved from source documents without AI-generated
                diagnoses. Hospital clinician review is required before publishing values to the active
                dashboard.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
