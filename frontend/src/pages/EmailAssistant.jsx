import { useEffect, useState } from 'react'
import { Check, Edit3, Link2, Mail, Mic, MicOff, Send, Trash2, Unlink, Volume2, VolumeX, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import StatusBadge from '../components/ui/StatusBadge.jsx'
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.js'
import {
  createEmailDraft,
  deleteEmailDraft,
  disconnectGmailAccount,
  getEmailDrafts,
  getStoredAuth,
  rejectEmailDraft,
  sendEmailDraft,
  startGmailConnect,
  updateEmailDraft,
} from '../services/api.js'

const ROLE_EMAIL_MODES = {
  STUDENT: {
    eyebrow: 'TAKE OVER MY STUDY · EMAIL ASSISTANT',
    description:
      'Prepare structured emails to professors (TP submissions, deadline questions, absence justifications) or teammate follow-ups. Drafts are never sent without your approval.',
  },
  PROFESSOR: {
    eyebrow: 'TAKE OVER MY TEACHING · EMAIL ASSISTANT',
    description:
      'Draft class announcements (exams, TD/TP schedules, room changes) and structured student project feedback grounded in project status. Drafts require your approval before sending.',
  },
  PROFESSIONAL: {
    eyebrow: 'TAKE OVER MY WORK · EMAIL ASSISTANT',
    description:
      'Prepare weekly project status updates and stakeholder follow-ups using your workspace tasks and projects. No email is ever sent autonomously.',
  },
}

const CATEGORY_LABELS = {
  PROFESSOR_INQUIRY: 'Professor Inquiry',
  TEAMMATE_FOLLOWUP: 'Teammate Follow-up',
  CLASS_ANNOUNCEMENT: 'Class Announcement',
  PROJECT_FEEDBACK: 'Project Feedback',
  STATUS_UPDATE: 'Status Update',
  STAKEHOLDER_COMM: 'Stakeholder Comm',
  GENERAL: 'General',
}

function EmailAssistant() {
  const auth = getStoredAuth()
  const role = auth?.user?.role || 'STUDENT'
  const modeConfig = ROLE_EMAIL_MODES[role] || ROLE_EMAIL_MODES.STUDENT

  const [emails, setEmails] = useState([])
  const [templates, setTemplates] = useState([])
  const [deliveryMode, setDeliveryMode] = useState('SANDBOX')
  const [gmailConnection, setGmailConnection] = useState({ configured: false, connected: false, emailAddress: null })
  const [gmailBusy, setGmailBusy] = useState(false)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Compose / AI draft form
  const [recipientEmail, setRecipientEmail] = useState('')
  const [category, setCategory] = useState('')
  const [prompt, setPrompt] = useState('')
  const [subject, setSubject] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Inline review & edit state
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ recipientEmail: '', subject: '', body: '' })
  const [busyId, setBusyId] = useState(null)
  const voice = useVoiceAssistant()

  async function loadEmails(filter = statusFilter) {
    setLoading(true)
    setError('')
    try {
      const data = await getEmailDrafts(filter)
      setEmails(data.emails || [])
      setTemplates(data.templates || [])
      if (data.deliveryMode) setDeliveryMode(data.deliveryMode)
      if (data.gmailConnection) setGmailConnection(data.gmailConnection)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const gmailParam = params.get('gmail')
    if (gmailParam === 'connected') {
      setNotice('Your Google Gmail account is now linked. Approved emails will be sent from your Gmail.')
      window.history.replaceState({}, '', window.location.pathname)
    } else if (gmailParam === 'error') {
      setError(`Gmail connection failed: ${params.get('reason') || 'unknown error'}`)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    loadEmails(statusFilter)
  }, [statusFilter])

  async function handleConnectGmail() {
    if (!gmailConnection.configured) {
      setError('')
      setNotice('Google Gmail OAuth2 is not configured on the server yet. SANDBOX mode is active so you can draft, edit, approve, and send emails safely for your demo.')
      return
    }
    setGmailBusy(true)
    setError('')
    try {
      const data = await startGmailConnect()
      if (data.authUrl) {
        window.location.href = data.authUrl
        return
      }
      setError('Unable to retrieve Google OAuth authorization URL.')
      setGmailBusy(false)
    } catch (err) {
      setError(err.message)
      setGmailBusy(false)
    }
  }

  async function handleDisconnectGmail() {
    setGmailBusy(true)
    setError('')
    setNotice('')
    try {
      await disconnectGmailAccount()
      setGmailConnection((prev) => ({ ...prev, connected: false, emailAddress: null }))
      setDeliveryMode('SANDBOX')
      setNotice('Google Gmail disconnected.')
    } catch (err) {
      setError(err.message)
    } finally {
      setGmailBusy(false)
    }
  }

  function applyTemplate(tpl) {
    setRecipientEmail(tpl.defaultTo || '')
    setCategory(tpl.category || '')
    setPrompt(tpl.prompt || '')
    setSubject('')
    setNotice('')
  }

  async function handleGenerateDraft(event) {
    event.preventDefault()
    if (!recipientEmail.trim() && !prompt.trim()) {
      setError('Please enter a recipient email or describe what the email should communicate.')
      return
    }
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const payload = {
        prompt: prompt.trim() || undefined,
        subject: subject.trim() || undefined,
        category: category || undefined,
      }
      if (recipientEmail.trim()) {
        payload.recipientEmail = recipientEmail.trim()
      }
      const data = await createEmailDraft(payload)
      setNotice('Email draft prepared and saved for your review. It has NOT been sent.')
      setPrompt('')
      setSubject('')
      setEmails((prev) => [data.email, ...prev])
      startEditing(data.email)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  function startEditing(item) {
    setEditingId(item.id)
    setEditForm({
      recipientEmail: item.recipient_email || '',
      subject: item.subject || '',
      body: item.body || '',
    })
  }

  async function handleSaveEdit(id) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      const data = await updateEmailDraft(id, {
        recipientEmail: editForm.recipientEmail.trim(),
        subject: editForm.subject.trim(),
        body: editForm.body,
      })
      setEmails((prev) => prev.map((e) => (e.id === id ? data.email : e)))
      setEditingId(null)
      setNotice('Draft updated. Review and approve when ready to send.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleApproveAndSend(id) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      const data = await sendEmailDraft(id)
      setEmails((prev) => prev.map((e) => (e.id === id ? data.email : e)))
      if (editingId === id) setEditingId(null)
      setNotice(`Email approved and sent (${data.email.delivery_mode} mode).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleReject(id) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      const data = await rejectEmailDraft(id)
      setEmails((prev) => prev.map((e) => (e.id === id ? data.email : e)))
      if (editingId === id) setEditingId(null)
      setNotice('Email draft rejected.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(id) {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      await deleteEmailDraft(id)
      setEmails((prev) => prev.filter((e) => e.id !== id))
      if (editingId === id) setEditingId(null)
      setNotice('Email draft deleted.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="page-content page-enter">
      <PageHeader
        eyebrow={modeConfig.eyebrow}
        title="Email Assistant"
        description={modeConfig.description}
        actions={
          <div className="email-header-actions">
            <StatusBadge status={`Approval required · ${deliveryMode}`} tone="approval" />
            {gmailConnection.connected ? (
              <button
                type="button"
                className="button button-secondary"
                disabled={gmailBusy}
                onClick={handleDisconnectGmail}
              >
                <Unlink size={14} strokeWidth={1.75} /> {gmailConnection.emailAddress} (Disconnect)
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary"
                disabled={gmailBusy}
                onClick={handleConnectGmail}
              >
                <Link2 size={14} strokeWidth={1.75} /> {gmailBusy ? 'Connecting…' : 'Connect Google Gmail'}
              </button>
            )}
          </div>
        }
      />

      {!auth?.token && (
        <div className="panel" style={{ marginBottom: '1.25rem', borderColor: 'rgba(245, 158, 11, 0.45)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <strong>Sign in required</strong>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', opacity: 0.85 }}>
                Please sign in first to connect Gmail, generate email drafts, or send emails.
              </p>
            </div>
            <a href="/login" className="button button-primary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
              Go to Sign in
            </a>
          </div>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </p>
      )}
      {notice && (
        <p className="agent-notice" role="status" style={{ marginBottom: '1rem' }}>
          {notice}
        </p>
      )}

      <section className="panel" style={{ marginBottom: '20px' }}>
        <div className="panel-heading">
          <div>
            <p className="panel-eyebrow">Context-aware drafting</p>
            <h2>Prepare an email draft</h2>
          </div>
        </div>

        <div className="panel-body">
          {templates.length > 0 && (
            <div className="email-templates-row">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="prompt-chip-btn"
                  onClick={() => applyTemplate(tpl)}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleGenerateDraft} className="email-draft-form">
            <div className="email-form-grid">
              <label className="field-group">
                <span>Recipient email</span>
                <input
                  type="email"
                  placeholder="recipient@domain.com"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span>Subject <small className="optional-label">(optional)</small></span>
                <input
                  type="text"
                  placeholder="e.g., TP3 Submission & Deadline Question"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </label>
            </div>

            <label className="field-group">
              <span>What should this email communicate?</span>
              <textarea
                rows={3}
                placeholder="e.g., Ask my professor for a 48h extension on the DevOps TP and mention my current task progress…"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>

            <div className="email-submit-row">
              <button type="submit" className="button button-primary" disabled={submitting}>
                <Mail size={15} strokeWidth={1.75} /> {submitting ? 'Preparing draft…' : 'Generate Email Draft'}
              </button>
              <button
                className={`voice-mic-btn ${voice.listening ? 'voice-mic-recording' : ''}`}
                onClick={() => (voice.listening ? voice.stopListening() : voice.startListening((text) => setPrompt(text)))}
                type="button"
              >
                {voice.listening ? <MicOff size={15} strokeWidth={1.75} /> : <Mic size={15} strokeWidth={1.75} />}
                <span>{voice.listening ? 'Listening…' : 'Dictate by voice'}</span>
              </button>
              <button
                className="voice-lang-btn"
                onClick={() => voice.setVoiceLang((l) => (l === 'fr-FR' ? 'en-US' : 'fr-FR'))}
                type="button"
              >
                {voice.voiceLang === 'fr-FR' ? 'FR' : 'EN'}
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <p className="panel-eyebrow">Human-in-the-loop queue</p>
            <h2>Drafts &amp; Sent Emails</h2>
          </div>
          <div className="email-filter-tabs">
            {['ALL', 'DRAFT', 'SENT', 'REJECTED', 'FAILED'].map((st) => (
              <button
                key={st}
                type="button"
                className={`email-filter-tab ${statusFilter === st ? 'email-filter-tab-active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="workspace-message">Loading email drafts...</p>
        ) : emails.length === 0 ? (
          <p className="workspace-message">No email drafts found for this filter. Use the form above to prepare your first draft.</p>
        ) : (
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {emails.map((item) => {
              const isEditing = editingId === item.id
              const isBusy = busyId === item.id
              const ctx = item.context_summary || {}
              const canAct = item.status === 'DRAFT' || item.status === 'FAILED'

              return (
                <article
                  key={item.id}
                  style={{
                    padding: '0.95rem 1.05rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(128, 128, 128, 0.22)',
                    background: 'rgba(128, 128, 128, 0.04)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <strong>{item.subject}</strong>
                        <span className="feature-status">{item.status}</span>
                        <button
                          className="status-inline-btn"
                          onClick={() => voice.speak(item.id, `${item.subject}. ${item.body}`)}
                          type="button"
                        >
                          {voice.speakingId === item.id ? <VolumeX size={12} /> : <Volume2 size={12} />}
                          {voice.speakingId === item.id ? 'Stop' : 'Listen'}
                        </button>
                        <span className="feature-status">{CATEGORY_LABELS[item.category] || item.category}</span>
                      </div>
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', opacity: 0.85 }}>
                        To: <strong>{item.recipient_email}</strong>
                        {item.sent_at && ` · Sent ${new Date(item.sent_at).toLocaleString()}`}
                      </p>
                    </div>

                    {canAct && !isEditing && (
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => startEditing(item)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
                        >
                          <Edit3 size={14} /> Edit
                        </button>
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={isBusy}
                          onClick={() => handleApproveAndSend(item.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.7rem', fontSize: '0.82rem' }}
                        >
                          <Send size={14} /> Approve &amp; Send
                        </button>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => handleReject(item.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
                        >
                          <X size={14} /> Reject
                        </button>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => handleDelete(item.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div style={{ marginTop: '0.85rem', display: 'grid', gap: '0.65rem' }}>
                      <input
                        type="email"
                        value={editForm.recipientEmail}
                        onChange={(e) => setEditForm((f) => ({ ...f, recipientEmail: e.target.value }))}
                        placeholder="Recipient email"
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.28)', background: 'transparent', color: 'inherit' }}
                      />
                      <input
                        type="text"
                        value={editForm.subject}
                        onChange={(e) => setEditForm((f) => ({ ...f, subject: e.target.value }))}
                        placeholder="Subject"
                        style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.28)', background: 'transparent', color: 'inherit' }}
                      />
                      <textarea
                        rows={7}
                        value={editForm.body}
                        onChange={(e) => setEditForm((f) => ({ ...f, body: e.target.value }))}
                        style={{ padding: '0.6rem 0.7rem', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.28)', background: 'transparent', color: 'inherit', resize: 'vertical', lineHeight: 1.5 }}
                      />
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={isBusy}
                          onClick={() => handleSaveEdit(item.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                        >
                          <Check size={14} /> Save Changes
                        </button>
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={isBusy}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p style={{ margin: '0.7rem 0 0', fontSize: '0.88rem', lineHeight: 1.55, whiteSpace: 'pre-line', opacity: 0.92 }}>
                      {item.body}
                    </p>
                  )}

                  {(ctx.tasksReferenced?.length > 0 || ctx.projectsReferenced?.length > 0 || ctx.documentsReferenced?.length > 0) && (
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.65rem' }}>
                      {ctx.projectsReferenced?.map((p) => (
                        <span key={p.id || p.name} className="feature-status">Project: {p.name}</span>
                      ))}
                      {ctx.tasksReferenced?.slice(0, 2).map((t) => (
                        <span key={t.id || t.title} className="feature-status">Task: {t.title}</span>
                      ))}
                      {ctx.documentsReferenced?.map((doc) => (
                        <span key={doc} className="feature-status">Doc: {doc}</span>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

export default EmailAssistant

