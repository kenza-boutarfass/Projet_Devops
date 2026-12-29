import { useState } from 'react'
import { ArrowRight, BookOpen, Check, CheckCircle2, FileText, ListTodo, Mail, RotateCw, ShieldCheck, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import StatusBadge from '../components/ui/StatusBadge.jsx'
import LandingNav from '../components/navigation/LandingNav.jsx'
import AudienceSection from '../components/landing/AudienceSection.jsx'

const bentoCapabilities = [
  {
    icon: ShieldCheck,
    title: 'Human approval gate',
    detail: 'Every mutation is sealed with a SHA-256 plan hash, 24h TTL, and PostgreSQL row lock before execution.',
    policy: 'Approval required',
    tool: 'policy_engine',
    wide: true,
  },
  {
    icon: FileText,
    title: 'Private Knowledge (RAG)',
    detail: 'Upload PDFs, syllabi, or notes and retrieve grounded excerpts automatically.',
    policy: 'Read-only',
    tool: 'search_documents',
  },
  {
    icon: ListTodo,
    title: 'Task management',
    detail: 'Plan structured tasks with checklists, track progress, and verify completion in PostgreSQL.',
    policy: 'Approval required',
    tool: 'create_task',
  },
  {
    icon: BookOpen,
    title: 'Content preparation',
    detail: 'Generate downloadable PDF and Markdown study guides, TD exercises, and status summaries.',
    policy: 'Approval required',
    tool: 'generate_document',
  },
  {
    icon: Mail,
    title: 'Email assistant & Gmail OAuth2',
    detail: 'Draft context-aware communications with AES-256-GCM encrypted per-user Gmail tokens.',
    policy: 'Approval required',
    tool: 'send_email',
    wide: true,
  },
]

function Landing() {
  const [demoState, setDemoState] = useState('pending')

  return (
    <main className="landing-page min-h-screen">
      <LandingNav />

      <section className="landing-hero">
        <div className="landing-dot-grid" aria-hidden="true" />
        <div className="landing-container landing-hero-inner">
          <div className="hero-content">
            <div className="hero-copy">
              <div className="hero-policy-strip">
                <StatusBadge status="ALLOW" />
                <span>Read-only runs automatically</span>
                <span aria-hidden="true">·</span>
                <StatusBadge status="APPROVAL_REQUIRED" />
                <span>Mutations wait for you</span>
              </div>
              <h1>Your AI Agent.<br /><em>Your work, under control</em></h1>
              <p className="hero-description">
                A policy-governed personal workspace to plan tasks, query private PDFs, and draft emails with explicit human approval before anything changes.
              </p>
              <div className="hero-actions">
                <Button to="/register" icon={ArrowRight}>Get started</Button>
                <a className="button button-secondary" href="#features">Explore features</a>
              </div>
              <div className="hero-footnote">
                <span className="hero-status-dot" aria-hidden="true" />
                <span>Cryptographic SHA-256 plan verification · Full audit trail</span>
              </div>
            </div>

            <div className="hero-visual" aria-label="Interactive approval terminal">
              <div className="visual-topline">
                <div className="visual-title-group">
                  <span className="terminal-dot" aria-hidden="true" />
                  <span>Pending approval</span>
                </div>
                <StatusBadge
                  status={
                    demoState === 'approved'
                      ? 'COMPLETED'
                      : demoState === 'rejected'
                        ? 'REJECTED'
                        : 'APPROVAL_REQUIRED'
                  }
                />
              </div>

              <div className="hero-preview-card">
                <div className="hero-preview-meta">
                  <span className="mono-chip">create_task</span>
                  <span className="hero-preview-hash">sha256 · 9f4c…2a81</span>
                </div>
                <h3>Prepare the DevOps presentation</h3>
                <ol className="hero-preview-steps">
                  <li><span>01</span> Validate policy rule &amp; plan hash</li>
                  <li><span>02</span> Insert task + 3 checklist items in PostgreSQL</li>
                  <li><span>03</span> Verify database state &amp; record audit event</li>
                </ol>

                {demoState === 'pending' ? (
                  <div className="hero-preview-actions">
                    <button className="button button-primary hero-demo-btn" onClick={() => setDemoState('approved')} type="button">
                      <Check size={14} strokeWidth={2} aria-hidden="true" /> Approve
                    </button>
                    <button className="button button-secondary hero-demo-btn" onClick={() => setDemoState('rejected')} type="button">
                      <X size={14} strokeWidth={2} aria-hidden="true" /> Reject
                    </button>
                  </div>
                ) : (
                  <div className={`hero-demo-result hero-demo-${demoState}`}>
                    <span>
                      {demoState === 'approved'
                        ? 'Task created and verified in PostgreSQL.'
                        : 'Action rejected. Nothing was executed.'}
                    </span>
                    <button className="status-inline-btn" onClick={() => setDemoState('pending')} type="button">
                      <RotateCw size={12} strokeWidth={1.75} aria-hidden="true" /> Reset
                    </button>
                  </div>
                )}
              </div>

              <div className="visual-bottomline">
                <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Try clicking Approve or Reject above — zero blind execution</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="workflow-section" id="workflow">
        <div className="landing-container workflow-layout">
          <div className="section-intro">
            <p className="section-kicker">How it works</p>
            <h2>From instruction to verified execution</h2>
          </div>
          <div className="workflow-copy">
            <p>
              Describe what you need in plain language. Your agent builds a structured plan, evaluates its policy matrix, executes safe reads immediately, and pauses for your sign-off on any write or external email.
            </p>
            <div className="workflow-steps-inline">
              <span>01 Instruct</span><i /><span>02 Policy check</span><i /><span>03 Approve</span><i /><span>04 Verify</span>
            </div>
          </div>
        </div>
      </section>

      <section className="principles-section" id="features">
        <div className="landing-container">
          <div className="principles-heading">
            <div>
              <p className="section-kicker">Capabilities</p>
              <h2>Clear boundaries between read and write</h2>
            </div>
            <p>Every tool is explicitly allowlisted and tagged with its execution policy.</p>
          </div>

          <div className="bento-grid">
            {bentoCapabilities.map(({ icon: Icon, title, detail, policy, tool, wide }) => (
              <article className={`bento-card ${wide ? 'bento-card-wide' : ''}`} key={title}>
                <div className="bento-card-top">
                  <span className="bento-icon"><Icon size={18} strokeWidth={1.6} aria-hidden="true" /></span>
                  <StatusBadge status={policy} />
                </div>
                <h3>{title}</h3>
                <p>{detail}</p>
                <div className="bento-card-footer">
                  <span className="mono-chip">{tool}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <AudienceSection />

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <span className="footer-label">Take Over My Work</span>
          <span>Policy-governed AI workspace · Verified execution</span>
          <Link to="/register">Get Started <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" /></Link>
        </div>
      </footer>
    </main>
  )
}

export default Landing
