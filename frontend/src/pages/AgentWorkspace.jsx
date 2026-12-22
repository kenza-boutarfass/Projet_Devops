import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, Bot, Check, Clock3, Download, FileText, Lightbulb, Send, Trash2, Upload, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import {
  approveAgentExecution,
  createAgentExecution,
  deleteDocument,
  downloadGeneratedArtifact,
  getAgentExecutions,
  getAgentStatus,
  getDocuments,
  getStoredAuth,
  rejectAgentExecution,
  sendEmailDraft,
  uploadDocument,
} from '../services/api.js'

const ROLE_WORKSPACE_CONFIG = {
  STUDENT: {
    eyebrow: 'TAKE OVER MY STUDY · STUDENT',
    description: 'Organize courses, revise uploaded PDFs, plan TP deadlines, and approve sensitive actions.',
    placeholder: 'For example: Create a revision plan for my DevOps exam based on my uploaded PDF',
    docsDescription: 'Upload course PDFs, TP specs, or study notes (max 5 MB). The agent retrieves relevant excerpts automatically.',
    prompts: [
      'Summarize the key concepts from my uploaded document',
      'List my tasks',
      'Create a task to finish the DevOps TP',
      'Send an email to prof@uni.edu about Project submission',
    ],
  },
  PROFESSOR: {
    eyebrow: 'TAKE OVER MY TEACHING · PROFESSOR',
    description: 'Prepare TD/TP exercises and answer keys from your syllabus, supervise student projects, and draft class announcements.',
    placeholder: 'For example: Prepare a TD exercise set and answer key from my uploaded course PDF',
    docsDescription: 'Upload your syllabus, lecture slides, or past exams (max 5 MB). The agent uses them to generate exercises, rubrics, and corrections.',
    prompts: [
      'Show my projects',
      'Prepare a TD exercise and answer key from my uploaded course',
      'Create a grading rubric task for the student DevOps projects',
      'Draft an email to students@uni.edu about Next week exam schedule',
    ],
  },
  PROFESSIONAL: {
    eyebrow: 'TAKE OVER MY WORK · PROFESSIONAL',
    description: 'Manage procedures, generate weekly project status updates, track deliverables, and approve stakeholder emails.',
    placeholder: 'For example: Prepare a weekly project status checklist from my uploaded procedure',
    docsDescription: 'Upload procedures, project briefs, or reports (max 5 MB). The agent retrieves relevant context automatically.',
    prompts: [
      'Show my projects',
      'Summarize key procedures from my uploaded document',
      'Create a weekly project status checklist',
      'Draft an email to team@company.com about Weekly status update',
    ],
  },
}

function renderCompletedResult(execution, { onSendDraft, sentDrafts = {}, sendingDraftId = '' } = {}) {
  const result = execution.tool_result
  if (!result) return null

  if (typeof result.answer === 'string' && result.answer.trim()) {
    return (
      <div
        style={{
          marginTop: '0.6rem',
          padding: '0.75rem 0.9rem',
          borderRadius: '8px',
          background: 'rgba(128, 128, 128, 0.08)',
          border: '1px solid rgba(128, 128, 128, 0.16)',
        }}
      >
        <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55, whiteSpace: 'pre-line' }}>
          {result.answer}
        </p>
        {Array.isArray(result.sources) && result.sources.length > 0 && (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
            {result.sources.map((src) => (
              <span key={src} className="feature-status" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <FileText size={12} /> {src}
              </span>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (Array.isArray(result.excerpts)) {
    if (result.excerpts.length === 0) {
      return <p className="workspace-message" style={{ marginTop: '0.4rem' }}>No matching excerpts found in your uploaded documents.</p>
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.6rem' }}>
        {result.excerpts.map((item, idx) => (
          <div
            key={`${item.documentTitle}-${item.chunkIndex}-${idx}`}
            style={{
              padding: '0.6rem 0.75rem',
              borderRadius: '8px',
              background: 'rgba(128, 128, 128, 0.08)',
              border: '1px solid rgba(128, 128, 128, 0.16)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', fontSize: '0.78rem', fontWeight: 600 }}>
              <FileText size={14} />
              <span>{item.documentTitle || 'Document'}</span>
              <span className="feature-status">Chunk #{(item.chunkIndex ?? idx) + 1}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.45, whiteSpace: 'pre-line' }}>
              {item.content?.length > 360 ? `${item.content.slice(0, 360)}…` : item.content}
            </p>
          </div>
        ))}
      </div>
    )
  }

  if (Array.isArray(result.tasks)) {
    if (result.tasks.length === 0) {
      return <p className="workspace-message" style={{ marginTop: '0.4rem' }}>No tasks found.</p>
    }
    return (
      <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.86rem' }}>
        {result.tasks.map((t) => (
          <li key={t.id}>
            <strong>{t.title}</strong> · <span className="feature-status">{t.status}</span> · <span className="feature-status">{t.priority}</span>
          </li>
        ))}
      </ul>
    )
  }

  if (Array.isArray(result.projects)) {
    if (result.projects.length === 0) {
      return <p className="workspace-message" style={{ marginTop: '0.4rem' }}>No projects found.</p>
    }
    return (
      <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.86rem' }}>
        {result.projects.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong> · <span className="feature-status">{p.status}</span>
            {typeof p.quality_score === 'number' && <span> · Score: {p.quality_score}%</span>}
          </li>
        ))}
      </ul>
    )
  }

  if (result.status === 'SENT') {
    return (
      <div
        style={{
          marginTop: '0.6rem',
          padding: '0.65rem 0.8rem',
          borderRadius: '8px',
          background: 'rgba(16, 185, 129, 0.08)',
          border: '1px solid rgba(16, 185, 129, 0.25)',
          fontSize: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
          <span className="feature-status" style={{ color: '#10b981' }}>
            Sent via {result.deliveryMode || 'EMAIL'}
          </span>
          {result.sentAt && (
            <span style={{ opacity: 0.75, fontSize: '0.78rem' }}>
              {new Date(result.sentAt).toLocaleString()}
            </span>
          )}
        </div>
        <div><strong>To:</strong> {result.to}</div>
        <div><strong>Subject:</strong> {result.subject}</div>
        <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-line', opacity: 0.9 }}>{result.body}</p>
        <div style={{ marginTop: '0.6rem' }}>
          <a href="/emails" className="button button-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}>
            View in Email Assistant
          </a>
        </div>
      </div>
    )
  }

  if (result.status === 'DRAFT_READY') {
    const sentInfo = result.draftId ? sentDrafts[result.draftId] : null
    const isSending = result.draftId && sendingDraftId === result.draftId
    return (
      <div
        style={{
          marginTop: '0.6rem',
          padding: '0.65rem 0.8rem',
          borderRadius: '8px',
          background: 'rgba(128, 128, 128, 0.08)',
          border: '1px solid rgba(128, 128, 128, 0.16)',
          fontSize: '0.85rem',
        }}
      >
        <div><strong>To:</strong> {result.to}</div>
        <div><strong>Subject:</strong> {result.subject}</div>
        <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-line', opacity: 0.9 }}>{result.body}</p>
        <div style={{ marginTop: '0.6rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {result.draftId && !sentInfo && onSendDraft && (
            <button
              type="button"
              className="button button-primary"
              disabled={isSending}
              onClick={() => onSendDraft(result.draftId)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.32rem 0.7rem', fontSize: '0.8rem' }}
            >
              <Send size={13} /> {isSending ? 'Sending...' : 'Approve & Send'}
            </button>
          )}
          {sentInfo && (
            <span className="feature-status" style={{ color: '#10b981' }}>
              Sent ({sentInfo.delivery_mode})
            </span>
          )}
          <a href="/emails" className="button" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}>
            Review &amp; Edit in Email Assistant
          </a>
        </div>
      </div>
    )
  }

  if (result.artifactId && result.title) {
    const ext = result.format === 'md' ? 'md' : 'pdf'
    const safeName = `${result.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document'}.${ext}`
    return (
      <div
        style={{
          marginTop: '0.6rem',
          padding: '0.75rem 0.9rem',
          borderRadius: '8px',
          background: 'rgba(128, 128, 128, 0.08)',
          border: '1px solid rgba(128, 128, 128, 0.16)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={16} />
            <strong>{result.title}</strong>
            <span className="feature-status">{ext.toUpperCase()}</span>
          </div>
          <button
            type="button"
            className="button button-primary"
            onClick={() => downloadGeneratedArtifact(result.artifactId, safeName)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem' }}
          >
            <Download size={14} /> Download {ext.toUpperCase()}
          </button>
        </div>
        {result.preview && (
          <p style={{ margin: '0.5rem 0 0', fontSize: '0.84rem', lineHeight: 1.45, whiteSpace: 'pre-line', opacity: 0.9 }}>
            {result.preview}{result.preview.length >= 500 ? '…' : ''}
          </p>
        )}
      </div>
    )
  }

  if (result.taskId) {
    return <p className="workspace-message" style={{ marginTop: '0.4rem' }}>Task created and verified in database.</p>
  }

  return (
    <pre style={{ marginTop: '0.5rem', fontSize: '0.78rem', whiteSpace: 'pre-wrap', opacity: 0.85 }}>
      {JSON.stringify(result, null, 2)}
    </pre>
  )
}

function AgentWorkspace() {
  const role = getStoredAuth()?.user?.role || 'STUDENT'
  const roleConfig = ROLE_WORKSPACE_CONFIG[role] || ROLE_WORKSPACE_CONFIG.STUDENT

  const [request, setRequest] = useState('')
  const [executions, setExecutions] = useState([])
  const [documents, setDocuments] = useState([])
  const [aiStatus, setAiStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [sendingDraftId, setSendingDraftId] = useState('')
  const [sentDrafts, setSentDrafts] = useState({})
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSendDraft(draftId) {
    setSendingDraftId(draftId)
    setError('')
    setNotice('')
    try {
      const data = await sendEmailDraft(draftId)
      setSentDrafts((prev) => ({ ...prev, [draftId]: data.email }))
      setNotice(`Email approved and sent (${data.email.delivery_mode} mode).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSendingDraftId('')
    }
  }

  async function loadExecutions() {
    setLoading(true)
    try {
      const [execData, statusData, docsData] = await Promise.all([
        getAgentExecutions(),
        getAgentStatus().catch(() => null),
        getDocuments().catch(() => ({ documents: [] })),
      ])
      setExecutions(execData.executions || [])
      if (statusData?.ai) setAiStatus(statusData.ai)
      setDocuments(docsData?.documents || [])
      setLoadError('')
    } catch (loadError) {
      setLoadError(loadError.message || 'Unable to load agent activity.')
    } finally {
      setLoading(false)
    }
  }

  async function handleFileUpload(event) {
    const file = event.target.files?.[0]
    if (!file || uploading) return
    setUploading(true)
    setError('')
    setNotice('')
    try {
      const data = await uploadDocument(file)
      if (data.document) {
        setDocuments((current) => [data.document, ...current])
        setNotice(`Indexed "${data.document.title}" (${data.document.chunk_count} chunks) for RAG retrieval.`)
      }
    } catch (uploadError) {
      setError(uploadError.message || 'Failed to upload document.')
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  async function handleDeleteDocument(docId) {
    try {
      await deleteDocument(docId)
      setDocuments((current) => current.filter((d) => d.id !== docId))
    } catch (delError) {
      setError(delError.message || 'Could not delete document.')
    }
  }

  useEffect(() => { loadExecutions() }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const data = await createAgentExecution(request)
      setExecutions((current) => [data.execution, ...current])
      if (data.execution?.status === 'COMPLETED') {
        setNotice('Action completed automatically (ALLOW policy) and verified.')
      } else {
        setNotice('Plan created. Review the proposed action below; nothing will execute until you approve it.')
      }
      setRequest('')
    } catch (submitError) {
      setError(submitError.message || 'The agent could not plan this request.')
    } finally {
      setSubmitting(false)
    }
  }

  async function decide(execution, action) {
    if (busyId) return
    setBusyId(execution.id)
    setError('')
    setNotice('')
    try {
      if (action === 'approve') {
        const result = await approveAgentExecution(execution.id, {
          planHash: execution.plan?.planHash,
        })
        if (result.verified && result.task) {
          setNotice(`Task “${result.task.title}” was created and verified in the database.`)
        } else if (result.verified && result.result) {
          setNotice(`Action “${execution.intent}” completed and verified.`)
        } else if (result.status === 'UNCERTAIN') {
          setError('Action outcome is uncertain: the result could not be confirmed in the database.')
        } else {
          setError(result.message || 'The approved action could not be verified by the backend.')
        }
      } else {
        await rejectAgentExecution(execution.id)
        setNotice('You rejected this proposed action. Nothing was executed.')
      }
      await loadExecutions()
    } catch (decisionError) {
      setError(decisionError.message || 'The action could not be completed.')
      await loadExecutions()
    } finally {
      setBusyId('')
    }
  }

  const pending = executions.filter((execution) => execution.status === 'AWAITING_APPROVAL')
  const recentCompleted = executions
    .filter((execution) => execution.status === 'COMPLETED')
    .slice(0, 5)

  const aiLabel = aiStatus?.configured
    ? aiStatus.reachable
      ? `AI: ${aiStatus.model} (${aiStatus.provider})`
      : `AI offline (${aiStatus.provider}) · Fallback active`
    : 'Deterministic planner'

  return (
    <div className="page-content page-enter agent-workspace-page">
      <PageHeader
        eyebrow={roleConfig.eyebrow}
        title="Agent Workspace"
        description={roleConfig.description}
      />

      <section className="panel agent-prompt-panel" aria-labelledby="agent-prompt-heading">
        <div className="panel-heading">
          <div>
            <p className="panel-eyebrow">POLICY-GOVERNED AGENT</p>
            <h2 id="agent-prompt-heading">Plan & execute with your agent</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {aiStatus && <span className="feature-status">{aiLabel}</span>}
            <Bot size={21} aria-hidden="true" />
          </div>
        </div>
        <p className="assistant-panel-copy">
          Read-only actions run automatically under ALLOW policy; mutations and email drafts require your approval.
        </p>
        <form className="agent-request-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="agent-request">Instruction for the agent</label>
          <textarea
            id="agent-request"
            maxLength={1000}
            onChange={(event) => setRequest(event.target.value)}
            placeholder={roleConfig.placeholder}
            required
            rows={3}
            value={request}
          />
          <div className="agent-request-footer">
            <small>{request.length}/1000 · Ask anything: generate a PDF, summarize docs, draft an email, or create a task</small>
            <button className="button button-primary" disabled={submitting || request.trim().length < 4} type="submit">
              {submitting ? 'Working…' : 'Run with Agent'} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="agent-notice" role="status">{notice}</p>}
      </section>

      <section className="suggestions-section">
        <div className="suggestions-heading"><Lightbulb size={16} /><h2>Supported prompts</h2></div>
        <p>Click any example below to test ALLOW and APPROVAL_REQUIRED workflows:</p>
        <ul>
          {roleConfig.prompts.map((idea) => (
            <li key={idea}>
              <button
                type="button"
                onClick={() => setRequest(idea)}
                style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer', textAlign: 'left' }}
              >
                {idea}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel" aria-labelledby="documents-heading" style={{ marginBottom: '1.5rem' }}>
        <div className="panel-heading">
          <div>
            <p className="panel-eyebrow">PRIVATE KNOWLEDGE (RAG)</p>
            <h2 id="documents-heading">Your Uploaded Documents</h2>
          </div>
          <label className="button button-secondary" style={{ cursor: uploading ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Upload size={15} />
            {uploading ? 'Indexing…' : 'Upload PDF / TXT / MD'}
            <input
              type="file"
              accept=".pdf,.txt,.md,.csv,.json"
              disabled={uploading}
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>
        <p className="assistant-panel-copy">
          {roleConfig.docsDescription}
        </p>
        {documents.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
            {documents.map((doc) => (
              <div
                key={doc.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.55rem 0.75rem',
                  border: '1px solid var(--border-color, rgba(255,255,255,0.12))',
                  borderRadius: '8px',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                  <FileText size={16} />
                  <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.title}</span>
                  <span className="feature-status">{doc.chunk_count} chunks</span>
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => handleDeleteDocument(doc.id)}
                  title="Delete document"
                  style={{ padding: '0.25rem 0.5rem' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="workspace-message" style={{ marginTop: '0.5rem' }}>No private documents uploaded yet.</p>
        )}
      </section>

      <section className="agent-approvals-section" aria-labelledby="approvals-heading">
        <div className="panel-heading">
          <div><p className="panel-eyebrow">HUMAN REVIEW</p><h2 id="approvals-heading">Pending Approvals</h2></div>
          <span className="approval-count">{pending.length}</span>
        </div>
        {loading ? <p className="workspace-message">Loading pending actions…</p> : loadError ? (
          <p className="workspace-message">Pending approvals could not be loaded.</p>
        ) : pending.length ? (
          <div className="approval-list">
            {pending.map((execution) => {
              const step = execution.plan?.steps?.[0]
              const isExpired = execution.plan?.expiresAt && new Date(execution.plan.expiresAt) < new Date()
              const isActionBusy = busyId === execution.id
              const isAnyBusy = Boolean(busyId)

              return (
                <article className="approval-card" key={execution.id}>
                  <div className="approval-card-icon">
                    {isExpired ? <AlertTriangle size={17} className="text-warning" /> : <Clock3 size={17} />}
                  </div>
                  <div className="approval-card-copy">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <p className="panel-eyebrow">{execution.intent || 'ACTION REQUEST'}</p>
                      {step?.tool && <span className="feature-status">{step.tool}</span>}
                      {execution.plan?.plannerModel && (
                        <span className="feature-status">{execution.plan.plannerModel}</span>
                      )}
                      {isExpired && <span className="feature-status" style={{ color: '#ef4444', borderColor: '#ef4444' }}>EXPIRED</span>}
                    </div>
                    <h3>{step?.summary || step?.input?.title || 'Proposed action'}</h3>
                    <p>{execution.user_request}</p>
                    {Array.isArray(step?.input?.checklist) && step.input.checklist.length > 0 && (
                      <ul style={{ margin: '0.45rem 0', paddingLeft: '1.15rem', fontSize: '0.84rem', opacity: 0.9 }}>
                        {step.input.checklist.map((item, idx) => (
                          <li key={idx}>{typeof item === 'string' ? item : item?.text}</li>
                        ))}
                      </ul>
                    )}
                    {step?.tool === 'generate_document' && step?.input?.content && (
                      <div style={{ margin: '0.5rem 0', padding: '0.55rem 0.7rem', borderRadius: '6px', background: 'rgba(128,128,128,0.08)', fontSize: '0.82rem', whiteSpace: 'pre-line' }}>
                        <strong>{(step.input.format || 'pdf').toUpperCase()} Preview — {step.input.title}:</strong>
                        {'\n'}
                        {step.input.content.slice(0, 400)}{step.input.content.length > 400 ? '…' : ''}
                      </div>
                    )}
                    <small>
                      Created {new Date(execution.created_at).toLocaleString()}
                      {execution.plan?.expiresAt && (
                        <span> · {isExpired ? 'Expired' : `Expires ${new Date(execution.plan.expiresAt).toLocaleTimeString()}`}</span>
                      )}
                    </small>
                  </div>
                  <div className="approval-card-actions">
                    <button
                      className="button button-primary"
                      disabled={isAnyBusy || isExpired}
                      onClick={() => decide(execution, 'approve')}
                      type="button"
                    >
                      <Check size={15} /> {isActionBusy ? 'Processing…' : 'Approve'}
                    </button>
                    <button
                      className="button button-secondary"
                      disabled={isAnyBusy}
                      onClick={() => decide(execution, 'reject')}
                      type="button"
                    >
                      <X size={15} /> Reject
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="workspace-empty compact-empty"><Check size={20} /><h3>No action awaiting approval</h3><p>When you create a plan that needs approval, it will appear here for review.</p></div>
        )}
      </section>

      {recentCompleted.length > 0 && (
        <section className="agent-approvals-section" aria-labelledby="completed-heading" style={{ marginTop: '1.5rem' }}>
          <div className="panel-heading">
            <div><p className="panel-eyebrow">VERIFIED RESULTS</p><h2 id="completed-heading">Recent Completed Actions</h2></div>
            <span className="approval-count">{recentCompleted.length}</span>
          </div>
          <div className="approval-list">
            {recentCompleted.map((execution) => {
              const step = execution.plan?.steps?.[0]
              return (
                <article className="approval-card" key={execution.id}>
                  <div className="approval-card-icon"><Check size={17} /></div>
                  <div className="approval-card-copy">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <p className="panel-eyebrow">{execution.intent}</p>
                      {step?.tool && <span className="feature-status">{step.tool}</span>}
                      {execution.plan?.plannerSource && (
                        <span className="feature-status">{execution.plan.plannerSource}</span>
                      )}
                    </div>
                    <h3>{step?.summary || execution.user_request}</h3>
                    {renderCompletedResult(execution, {
                      onSendDraft: handleSendDraft,
                      sentDrafts,
                      sendingDraftId,
                    })}
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

export default AgentWorkspace
