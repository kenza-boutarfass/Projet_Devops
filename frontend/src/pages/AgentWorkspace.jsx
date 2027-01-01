import { useEffect, useState } from 'react'
import { ArrowRight, Bot, Check, CheckSquare, Download, FileText, GitBranch, Image as ImageIcon, Lightbulb, Mail, Mic, MicOff, Send, Sparkles, Trash2, Upload, Volume2, VolumeX } from 'lucide-react'
import ApprovalCard from '../components/ui/ApprovalCard.jsx'
import DiagramPreview from '../components/ui/DiagramPreview.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import StatusBadge from '../components/ui/StatusBadge.jsx'
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js'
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

const ACTION_ICON_MAP = {
  mission: Sparkles,
  pdf: FileText,
  diagram: GitBranch,
  image: ImageIcon,
  task: CheckSquare,
  email: Mail,
}

function detectActionIcon(text) {
  const q = String(text || '').trim().toLowerCase()
  if (q.length < 3) return ''
  if (/(take\s+over|prends?\s+en\s+charge|multi[-\s]?agent|sous[-\s]?agents?|mission\s+compl[eè]te|orchestrat|pr[eé]pare\s+tout)/.test(q)) {
    return 'mission'
  }
  const hasDiagram = /(diagram|diagramme|sch[eé]ma|mermaid|flowchart|architecture|mindmap|organigramme)/.test(q)
  const hasImage = /(image|illustration|cover|couverture|poster|affiche|visuel|dessine\s+une\s+image)/.test(q)
  const hasEmail = /(email|e-mail|mail\b|gmail|envoie|envoyer|draft|r[eé]dige\s+un\s+mail)/.test(q)
  const hasTask = /(task|t[aâ]che|checklist|todo|rappel|remind)/.test(q)
  const hasPdf = /(pdf|r[eé]sume|summarize|summary|document|fichier|cours|syllabus|proc[eé]dure|projects?|projets?)/.test(q)

  // If the prompt combines 2+ deliverables, auto-route visually to Multi-Agent Mission
  const deliverableSignals = [hasDiagram, hasEmail, hasTask, hasPdf].filter(Boolean).length
  if (deliverableSignals >= 2 && (hasTask || hasEmail)) return 'mission'
  if (hasImage) return 'image'
  if (hasDiagram) return 'diagram'
  if (hasEmail) return 'email'
  if (hasTask) return 'task'
  if (hasPdf) return 'pdf'
  return ''
}

const ROLE_WORKSPACE_CONFIG = {
  STUDENT: {
    eyebrow: 'Student workspace',
    description: 'Organize courses, query uploaded PDFs, plan TP deadlines, and approve sensitive actions.',
    placeholder: 'Ask your agent: summarize my uploaded PDF, list my tasks, or create a revision plan…',
    docsDescription: 'Drop course PDFs, TP specs, or study notes (PDF, TXT, MD · max 5 MB).',
    prompts: [
      {
        title: 'Multi-Agent Mission',
        subtitle: '4 sub-agents: Tasks + PDF report + Diagram + Email',
        icon: 'mission',
        featured: true,
        text: 'Take over my DevOps defense prep: analyze my uploaded PDF, create 3 prioritized tasks with checklists, generate a PDF study report, draw a CI/CD Mermaid diagram, and draft a status email to prof@uni.edu',
        policy: 'APPROVAL_REQUIRED',
      },
      {
        title: 'Summarize my PDF',
        subtitle: 'Instant RAG analysis of uploaded files',
        icon: 'pdf',
        text: 'Summarize the key concepts from my uploaded document',
        policy: 'ALLOW',
      },
      {
        title: 'Architecture Diagram',
        subtitle: 'Mermaid SVG CI/CD or system flowchart',
        icon: 'diagram',
        text: 'Draw an architecture diagram of our DevSecOps CI/CD pipeline',
        policy: 'ALLOW',
      },
      {
        title: 'AI Cover Illustration',
        subtitle: 'Generate a slide visual with NVIDIA NIM',
        icon: 'image',
        text: 'Generate a modern illustration for my DevSecOps presentation cover',
        policy: 'ALLOW',
      },
    ],
    quickExtras: [
      { label: 'List my tasks', text: 'List my tasks', policy: 'ALLOW' },
      { label: '+ Create a task', text: 'Create a task to finish the DevOps TP', policy: 'APPROVAL_REQUIRED' },
      { label: '+ Send an email', text: 'Send an email to prof@uni.edu about Project submission', policy: 'APPROVAL_REQUIRED' },
    ],
  },
  PROFESSOR: {
    eyebrow: 'Teaching workspace',
    description: 'Prepare TD/TP exercises from your syllabus, supervise student projects, and draft class announcements.',
    placeholder: 'Ask your agent: show student projects, prepare a TD exercise, or draft a class email…',
    docsDescription: 'Drop your syllabus, lecture slides, or past exams (PDF, TXT, MD · max 5 MB).',
    prompts: [
      {
        title: 'Multi-Agent Lecture Prep',
        subtitle: '4 sub-agents: Tasks + TD PDF + Diagram + Email',
        icon: 'mission',
        featured: true,
        text: 'Take over my next DevOps lecture prep: analyze my uploaded syllabus, create 3 grading tasks with checklists, generate a PDF TD & answer key, draw a concept Mermaid diagram, and draft a class announcement to students@uni.edu',
        policy: 'APPROVAL_REQUIRED',
      },
      {
        title: 'Student Projects',
        subtitle: 'Read-only supervision overview',
        icon: 'pdf',
        text: 'Show my projects',
        policy: 'ALLOW',
      },
      {
        title: 'Generate TD & Key',
        subtitle: 'Downloadable PDF from your uploaded course',
        icon: 'diagram',
        text: 'Prepare a TD exercise and answer key from my uploaded course',
        policy: 'APPROVAL_REQUIRED',
      },
      {
        title: 'Draft Class Email',
        subtitle: 'Prepare an announcement for students',
        icon: 'email',
        text: 'Draft an email to students@uni.edu about Next week exam schedule',
        policy: 'APPROVAL_REQUIRED',
      },
    ],
    quickExtras: [
      { label: '+ Grading rubric task', text: 'Create a grading rubric task for the student DevOps projects', policy: 'APPROVAL_REQUIRED' },
    ],
  },
  PROFESSIONAL: {
    eyebrow: 'Professional workspace',
    description: 'Manage procedures, generate weekly status updates, track deliverables, and approve stakeholder emails.',
    placeholder: 'Ask your agent: summarize procedures, show projects, or create a weekly checklist…',
    docsDescription: 'Drop procedures, project briefs, or reports (PDF, TXT, MD · max 5 MB).',
    prompts: [
      {
        title: 'Multi-Agent Release Prep',
        subtitle: '4 sub-agents: Tasks + Status PDF + Diagram + Email',
        icon: 'mission',
        featured: true,
        text: 'Take over our weekly release review: analyze my uploaded brief, create 3 release tasks with checklists, generate an executive PDF status report, draw a deployment Mermaid diagram, and draft an update email to team@company.com',
        policy: 'APPROVAL_REQUIRED',
      },
      {
        title: 'Summarize Procedures',
        subtitle: 'Instant RAG extraction from uploaded docs',
        icon: 'pdf',
        text: 'Summarize key procedures from my uploaded document',
        policy: 'ALLOW',
      },
      {
        title: 'Weekly Checklist',
        subtitle: 'Create a tracked status checklist task',
        icon: 'task',
        text: 'Create a weekly project status checklist',
        policy: 'APPROVAL_REQUIRED',
      },
      {
        title: 'Stakeholder Email',
        subtitle: 'Draft a polished weekly update email',
        icon: 'email',
        text: 'Draft an email to team@company.com about Weekly status update',
        policy: 'APPROVAL_REQUIRED',
      },
    ],
    quickExtras: [
      { label: 'Show my projects', text: 'Show my projects', policy: 'ALLOW' },
    ],
  },
}

function renderCompletedResult(execution, { onSendDraft, sentDrafts = {}, sendingDraftId = '', speakingId = '', onSpeak } = {}) {
  const result = execution.tool_result
  if (!result) return null

  if (result.multiAgent) {
    const isSpeaking = speakingId === execution.id
    const artifact = result.artifact
    const artifactExt = artifact?.format === 'md' ? 'md' : 'pdf'
    const artifactName = artifact?.title
      ? `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mission-report'}.${artifactExt}`
      : 'mission-report.pdf'
    const sentInfo = result.emailDraft?.draftId ? sentDrafts[result.emailDraft.draftId] : null
    const isSending = result.emailDraft?.draftId && sendingDraftId === result.emailDraft.draftId

    return (
      <div className="multi-agent-card">
        <div className="multi-agent-header">
          <div className="multi-agent-title-row">
            <Bot size={16} />
            <strong>{result.missionTitle || 'Multi-Agent Mission'}</strong>
            <span className="mono-chip">4 Sub-Agents</span>
          </div>
          {onSpeak && result.executiveSummary && (
            <button
              className="status-inline-btn"
              onClick={() => onSpeak(execution.id, `${result.missionTitle || ''}. ${result.executiveSummary}`)}
              type="button"
            >
              {isSpeaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
              {isSpeaking ? 'Stop' : 'Listen'}
            </button>
          )}
        </div>

        {result.executiveSummary && (
          <p className="multi-agent-summary">{result.executiveSummary}</p>
        )}

        {Array.isArray(result.subAgents) && result.subAgents.length > 0 && (
          <div className="subagent-trace-list">
            {result.subAgents.map((agent) => (
              <div className={`subagent-trace-item ${agent.status === 'COMPLETED' ? 'is-completed' : 'is-skipped'}`} key={agent.id}>
                <div className="subagent-trace-top">
                  <span className="subagent-trace-name">
                    {agent.status === 'COMPLETED' ? <Check size={13} /> : <span className="subagent-skip-dot" />}
                    <strong>{agent.name}</strong>
                  </span>
                  <div className="subagent-trace-meta">
                    <span className="mono-chip">{agent.permission}</span>
                    <span className={`subagent-policy-tag ${agent.policy === 'ALLOW' ? 'allow' : 'approval'}`}>{agent.policy}</span>
                    <span className="mono-chip">{agent.durationMs}ms</span>
                  </div>
                </div>
                <p className="subagent-trace-desc">{agent.summary}</p>
              </div>
            ))}
          </div>
        )}

        {Array.isArray(result.tasks) && result.tasks.length > 0 && (
          <div className="multi-agent-block">
            <div className="multi-agent-block-head">
              <strong>Created Tasks ({result.tasks.length})</strong>
              <a className="status-inline-btn" href="/tasks">Open My Tasks</a>
            </div>
            <ul className="multi-agent-task-list">
              {result.tasks.map((t) => (
                <li key={t.id}>
                  <span>{t.title}</span>
                  <span className="mono-chip">{t.priority}</span>
                  {t.checklistCount > 0 && <span className="mono-chip">{t.checklistCount} steps</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {artifact?.artifactId && (
          <div className="multi-agent-block">
            <div className="multi-agent-block-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <FileText size={15} />
                <strong>{artifact.title}</strong>
                <span className="mono-chip">{artifactExt.toUpperCase()}</span>
              </span>
              <button
                className="button button-primary"
                onClick={() => downloadGeneratedArtifact(artifact.artifactId, artifactName)}
                style={{ padding: '0.32rem 0.7rem', fontSize: '0.8rem' }}
                type="button"
              >
                <Download size={13} /> Download {artifactExt.toUpperCase()}
              </button>
            </div>
          </div>
        )}

        {result.diagram?.mermaidCode && (
          <DiagramPreview
            explanation={result.diagram.explanation}
            mermaidCode={result.diagram.mermaidCode}
            title={result.diagram.title}
          />
        )}

        {result.emailDraft && (
          <div className="multi-agent-block">
            <div className="multi-agent-block-head">
              <strong>Prepared Email Draft</strong>
              <span className="mono-chip">{result.emailDraft.to}</span>
            </div>
            <div style={{ fontSize: '0.84rem', marginTop: '0.3rem' }}>
              <div><strong>Subject:</strong> {result.emailDraft.subject}</div>
              <p style={{ margin: '0.35rem 0 0', whiteSpace: 'pre-line', opacity: 0.88 }}>{result.emailDraft.body}</p>
            </div>
            <div style={{ marginTop: '0.55rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {result.emailDraft.draftId && !sentInfo && onSendDraft && (
                <button
                  className="button button-primary"
                  disabled={isSending}
                  onClick={() => onSendDraft(result.emailDraft.draftId)}
                  style={{ padding: '0.32rem 0.7rem', fontSize: '0.8rem' }}
                  type="button"
                >
                  <Send size={13} /> {isSending ? 'Sending…' : 'Approve & Send'}
                </button>
              )}
              {sentInfo && (
                <span className="feature-status" style={{ color: '#16A34A' }}>
                  Sent ({sentInfo.delivery_mode})
                </span>
              )}
              <a className="status-inline-btn" href="/emails">Review in Email Assistant</a>
            </div>
          </div>
        )}
      </div>
    )
  }

  const imgSrc =
    (typeof result.imageDataUrl === 'string' && result.imageDataUrl.startsWith('data:image/') && result.imageDataUrl) ||
    (typeof result.imageUrl === 'string' && /^https:\/\//.test(result.imageUrl) && result.imageUrl) ||
    ''

  if (imgSrc) {
    const slug = (result.title || 'generated-image').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)
    return (
      <div className="diagram-preview-card">
        <div className="diagram-preview-header">
          <div>
            <strong>{result.title || 'Generated Image'}</strong>
            {result.provider && <span className="mono-chip" style={{ marginLeft: '8px' }}>{result.provider}</span>}
          </div>
          <a className="status-inline-btn" download={`${slug}.jpg`} href={imgSrc} rel="noreferrer" target="_blank">
            <Download size={13} /> Download
          </a>
        </div>
        <div className="generated-image-wrap">
          <img alt={result.title || 'Generated AI image'} src={imgSrc} />
        </div>
        {result.prompt && <p className="diagram-explanation">{result.prompt}</p>}
      </div>
    )
  }

  if (typeof result.mermaidCode === 'string' && result.mermaidCode.trim()) {
    return (
      <DiagramPreview
        explanation={result.explanation}
        isSpeaking={speakingId === execution.id}
        mermaidCode={result.mermaidCode}
        onSpeak={onSpeak ? () => onSpeak(execution.id, `${result.title || ''}. ${result.explanation || ''}`) : undefined}
        title={result.title}
      />
    )
  }

  if (typeof result.answer === 'string' && result.answer.trim()) {
    const isSpeaking = speakingId === execution.id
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
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.35rem' }}>
          {onSpeak && (
            <button
              className="status-inline-btn"
              onClick={() => onSpeak(execution.id, result.answer)}
              type="button"
            >
              {isSpeaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
              {isSpeaking ? 'Stop' : 'Listen'}
            </button>
          )}
        </div>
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

  const [dragging, setDragging] = useState(false)
  const voice = useVoiceAssistant()
  const detectedIcon = detectActionIcon(request)

  async function uploadSingleFile(file) {
    if (!file) return
    setUploading(true)
    setError('')
    setNotice('')
    try {
      const result = await uploadDocument(file)
      setNotice(`Document “${result.document.title}” uploaded and indexed (${result.document.chunk_count} chunks).`)
      await loadDocuments()
    } catch (uploadError) {
      setError(uploadError.message || 'Document upload failed.')
    } finally {
      setUploading(false)
    }
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer?.files?.[0]
    if (file) uploadSingleFile(file)
  }

  function handleComposerKeyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !submitting && request.trim().length >= 4) {
      event.preventDefault()
      handleSubmit(event)
    }
  }

  return (
    <div className="page-content page-enter agent-workspace-page">
      <PageHeader
        eyebrow={roleConfig.eyebrow}
        title="Agent Workspace"
        description="Pick a 1-click action on the right or type your own instruction below."
      />

      <div aria-label="Policy governance guide" className="policy-strip">
        <span className="policy-strip-item">
          <i className="policy-dot policy-dot-allow" aria-hidden="true" />
          <strong>ALLOW</strong> · Read-only &amp; diagrams run instantly
        </span>
        <span className="policy-strip-item">
          <i className="policy-dot policy-dot-approval" aria-hidden="true" />
          <strong>APPROVAL</strong> · Tasks, PDFs &amp; emails ask 1-click permission (SHA-256)
        </span>
        <span className="policy-strip-item">
          <i className="policy-dot policy-dot-deny" aria-hidden="true" />
          <strong>DENY</strong> · Destructive actions are blocked
        </span>
      </div>

      <div className="agent-cockpit-grid">
        <div className="agent-cockpit-main">
          <section className="panel agent-prompt-panel" aria-labelledby="agent-prompt-heading">
            <div className="panel-heading">
              <div>
                <p className="panel-eyebrow">Step 1 · Ask</p>
                <h2 id="agent-prompt-heading">What should your agent do?</h2>
              </div>
              <div className="composer-header-meta">
                {aiStatus && <span className="mono-chip">{aiLabel}</span>}
                <Bot size={18} strokeWidth={1.6} aria-hidden="true" />
              </div>
            </div>
            <form className="agent-request-form" onSubmit={handleSubmit}>
              <label className="sr-only" htmlFor="agent-request">Instruction for the agent</label>
              <textarea
                id="agent-request"
                maxLength={1000}
                onChange={(event) => setRequest(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={roleConfig.placeholder}
                required
                rows={3}
                value={request}
              />
              <div className="agent-request-footer">
                <div className="voice-controls-group">
                  <button
                    className={`voice-mic-btn ${voice.listening ? 'voice-mic-recording' : ''}`}
                    onClick={() => (voice.listening ? voice.stopListening() : voice.startListening((text) => setRequest(text)))}
                    title={voice.listening ? 'Stop recording' : 'Speak your prompt'}
                    type="button"
                  >
                    {voice.listening ? <MicOff size={15} strokeWidth={1.75} /> : <Mic size={15} strokeWidth={1.75} />}
                    <span>{voice.listening ? 'Listening…' : 'Voice'}</span>
                  </button>
                  <button
                    className="voice-lang-btn"
                    onClick={() => voice.setVoiceLang((l) => (l === 'fr-FR' ? 'en-US' : 'fr-FR'))}
                    title="Switch voice language"
                    type="button"
                  >
                    {voice.voiceLang === 'fr-FR' ? 'FR' : 'EN'}
                  </button>
                  <small className="composer-counter">{request.length}/1000</small>
                </div>
                <div className="composer-submit-group">
                  <kbd className="composer-kbd">⌘↵</kbd>
                  <button className="button button-primary" disabled={submitting || request.trim().length < 4} type="submit">
                    {submitting ? 'Working…' : 'Run with Agent'} <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </form>
            {voice.voiceError && <p className="form-error" role="alert">{voice.voiceError}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            {notice && <p className="agent-notice" role="status">{notice}</p>}
          </section>

          <section className="agent-approvals-section" aria-labelledby="approvals-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">Step 2 · Review</p><h2 id="approvals-heading">Pending Approvals</h2></div>
              <span className="approval-count">{pending.length}</span>
            </div>
            {loading ? <p className="workspace-message">Loading pending actions…</p> : loadError ? (
              <p className="workspace-message">Pending approvals could not be loaded.</p>
            ) : pending.length ? (
              <div className="approval-list">
                {pending.map((execution) => (
                  <ApprovalCard busyId={busyId} execution={execution} key={execution.id} onDecide={decide} />
                ))}
              </div>
            ) : (
              <div className="workspace-empty compact-empty">
                <Check size={18} strokeWidth={1.75} aria-hidden="true" />
                <h3>No action awaiting approval</h3>
                <p>When you ask to create a task, document, or email, it appears right here for 1-click approval.</p>
              </div>
            )}
          </section>

          {recentCompleted.length > 0 && (
            <section className="agent-approvals-section" aria-labelledby="completed-heading">
              <div className="panel-heading">
                <div><p className="panel-eyebrow">Verified results</p><h2 id="completed-heading">Recent Completed Actions</h2></div>
                <span className="approval-count">{recentCompleted.length}</span>
              </div>
              <div className="approval-list">
                {recentCompleted.map((execution) => {
                  const step = execution.plan?.steps?.[0]
                  return (
                    <article className="approval-card" key={execution.id}>
                      <div className="approval-card-icon"><Check size={16} strokeWidth={1.75} /></div>
                      <div className="approval-card-copy">
                        <div className="approval-meta-row">
                          <StatusBadge status="COMPLETED" />
                          {step?.tool && <span className="mono-chip">{step.tool}</span>}
                        </div>
                        <h3>{step?.summary || execution.user_request}</h3>
                        {renderCompletedResult(execution, {
                          onSendDraft: handleSendDraft,
                          sentDrafts,
                          sendingDraftId,
                          speakingId: voice.speakingId,
                          onSpeak: voice.speak,
                        })}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="agent-cockpit-aside">
          <section className="suggestions-section">
            <div className="suggestions-header-row">
              <div className="suggestions-heading">
                <Lightbulb size={15} strokeWidth={1.75} aria-hidden="true" />
                <h2>1-Click Actions</h2>
              </div>
              <small className="suggestions-sub">
                {detectedIcon ? 'Auto-routing active' : 'Or just type — AI auto-routes'}
              </small>
            </div>
            <div className="action-cards-stack">
              {roleConfig.prompts.map((idea) => {
                const IconComp = ACTION_ICON_MAP[idea.icon] || Sparkles
                const isAllow = idea.policy === 'ALLOW'
                const isAutoMatched = Boolean(detectedIcon) && idea.icon === detectedIcon
                const isHighlighted = detectedIcon ? isAutoMatched : Boolean(idea.featured)
                return (
                  <button
                    className={`action-starter-card ${isHighlighted ? 'is-featured' : ''} ${isAutoMatched ? 'is-auto-active' : ''}`}
                    key={idea.title}
                    onClick={() => {
                      setRequest(idea.text)
                      document.getElementById('agent-request')?.focus()
                    }}
                    type="button"
                  >
                    <span className="action-starter-icon" aria-hidden="true">
                      <IconComp size={16} strokeWidth={1.75} />
                    </span>
                    <div className="action-starter-copy">
                      <div className="action-starter-top">
                        <strong>{idea.title}</strong>
                        {isAutoMatched ? (
                          <span className="action-starter-pill auto">Auto-detected</span>
                        ) : (
                          <span className={`action-starter-pill ${isAllow ? 'allow' : 'approval'}`}>
                            {isAllow ? 'Instant' : 'Approval'}
                          </span>
                        )}
                      </div>
                      <small>{idea.subtitle}</small>
                    </div>
                  </button>
                )
              })}
            </div>
            {Array.isArray(roleConfig.quickExtras) && roleConfig.quickExtras.length > 0 && (
              <div className="action-extras-row">
                {roleConfig.quickExtras.map((extra) => (
                  <button
                    className="action-extra-pill"
                    key={extra.label}
                    onClick={() => {
                      setRequest(extra.text)
                      document.getElementById('agent-request')?.focus()
                    }}
                    type="button"
                  >
                    <span className={`policy-dot ${extra.policy === 'ALLOW' ? 'policy-dot-allow' : 'policy-dot-approval'}`} aria-hidden="true" />
                    {extra.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="panel rag-panel" aria-labelledby="documents-heading">
            <div className="panel-heading">
              <div>
                <p className="panel-eyebrow">Private Knowledge (RAG)</p>
                <h2 id="documents-heading">Documents</h2>
              </div>
              <StatusBadge status={`${documents.length}`} tone={documents.length > 0 ? 'allow' : 'neutral'} />
            </div>

            <label
              className={`rag-dropzone rag-dropzone-compact ${dragging ? 'rag-dropzone-active' : ''} ${uploading ? 'rag-dropzone-busy' : ''}`}
              onDragLeave={() => setDragging(false)}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDrop={handleDrop}
            >
              <span className="rag-dropzone-icon" aria-hidden="true">
                <Upload size={16} strokeWidth={1.6} />
              </span>
              <div className="rag-dropzone-copy">
                <strong>{uploading ? 'Indexing…' : 'Drop PDF, TXT or MD'}</strong>
                <small>Max 5 MB · Click to browse</small>
              </div>
              <input
                accept=".pdf,.txt,.md,.csv,.json"
                disabled={uploading}
                onChange={handleFileUpload}
                style={{ display: 'none' }}
                type="file"
              />
            </label>

            {documents.length > 0 ? (
              <div className="rag-doc-list">
                {documents.map((doc) => (
                  <div className="rag-doc-row" key={doc.id}>
                    <div className="rag-doc-info">
                      <FileText size={14} strokeWidth={1.6} aria-hidden="true" />
                      <span className="rag-doc-title">{doc.title}</span>
                    </div>
                    <button
                      className="icon-button rag-doc-delete"
                      onClick={() => handleDeleteDocument(doc.id)}
                      title="Delete document"
                      type="button"
                    >
                      <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rag-empty-note">Upload a PDF to ask questions about it.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}

export default AgentWorkspace
