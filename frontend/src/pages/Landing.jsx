import { ArrowRight, BookOpen, Check, CheckCircle2, FileText, ListTodo, Mail, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import LandingNav from '../components/navigation/LandingNav.jsx'
import AudienceSection from '../components/landing/AudienceSection.jsx'

const features = [
  { icon: ListTodo, title: 'Task management', detail: 'Plan, start, filter, and complete personal tasks with checklists and audit trails.', status: 'Available' },
  { icon: FileText, title: 'Document assistance (RAG)', detail: 'Upload private PDFs, notes, or syllabi and query them directly with your agent.', status: 'Available' },
  { icon: BookOpen, title: 'Content preparation', detail: 'Generate downloadable PDF and Markdown study guides, TD exercises, and summaries.', status: 'Available' },
  { icon: ShieldCheck, title: 'Human approval gate', detail: 'Every mutation is hashed with SHA-256 and waits for your explicit decision.', status: 'Available' },
  { icon: Mail, title: 'Email assistant', detail: 'Draft context-aware emails, review before sending, and connect Gmail via OAuth2.', status: 'Available' },
]

function Landing() {
  return (
    <main className="landing-page min-h-screen">
      <section className="landing-hero">
        <div className="landing-container landing-hero-inner">
          <LandingNav />
          <div className="hero-content">
            <div className="hero-copy">
              <p className="eyebrow">Personal AI workspace</p>
              <h1>Your AI Agent.<br /><em>Your work, under control</em></h1>
              <p className="hero-description">
                Delegate tasks, search your private documents, and draft emails with a policy-governed agent that asks before anything changes.
              </p>
              <div className="hero-actions">
                <Button to="/register" icon={ArrowRight}>Get started</Button>
                <a className="button button-secondary" href="#features">Explore features</a>
              </div>
              <div className="hero-footnote">
                <span className="hero-status-dot" aria-hidden="true" />
                <span>Every mutation requires explicit human approval</span>
              </div>
            </div>

            <div className="hero-visual" aria-label="Agent approval preview">
              <div className="visual-topline">
                <span>Pending approval</span>
                <span className="visual-mono">policy · APPROVAL_REQUIRED</span>
              </div>
              <div className="hero-preview-card">
                <div className="hero-preview-meta">
                  <span className="hero-preview-dot" aria-hidden="true" />
                  <span>create_task</span>
                  <span className="hero-preview-hash">sha256 · 9f4c…2a81</span>
                </div>
                <h3>Prepare the DevOps presentation</h3>
                <p>Creates a tracked task with a 3-step checklist and verifies the record in PostgreSQL.</p>
                <div className="hero-preview-actions">
                  <span className="hero-preview-approve"><Check size={14} strokeWidth={1.75} aria-hidden="true" /> Approve</span>
                  <span className="hero-preview-reject">Reject</span>
                </div>
              </div>
              <div className="visual-bottomline">
                <CheckCircle2 size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>Logged in Activity History and verified after execution</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="workflow-section" id="workflow">
        <div className="landing-container workflow-layout">
          <div className="section-intro">
            <p className="section-kicker">How it works</p>
            <h2>From instruction to verified result</h2>
          </div>
          <div className="workflow-copy">
            <p>
              Describe what you need in plain language. Your agent builds a structured plan, checks its policy engine, and pauses for your approval before creating tasks, generating documents, or sending emails.
            </p>
            <div className="workflow-steps-inline">
              <span>01 Instruct</span><i /><span>02 Review</span><i /><span>03 Approve</span><i /><span>04 Verify</span>
            </div>
          </div>
        </div>
      </section>

      <section className="principles-section" id="features">
        <div className="landing-container">
          <div className="principles-heading">
            <div>
              <p className="section-kicker">Capabilities</p>
              <h2>Useful tools, clearly scoped</h2>
            </div>
            <p>Read-only tools run immediately. Mutations and external actions always stay behind your approval.</p>
          </div>
          <div className="principle-list">
            {features.map(({ icon: Icon, title, detail, status }, index) => (
              <article className="principle-row" key={title}>
                <span className="principle-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="principle-icon"><Icon size={18} strokeWidth={1.5} aria-hidden="true" /></span>
                <div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </div>
                <span className="feature-status feature-status-live">{status}</span>
              </article>
            ))}
          </div>
        </div>
      </section>

      <AudienceSection />

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <span className="footer-label">Take Over My Work</span>
          <span>Your tasks, your documents, your decisions</span>
          <Link to="/register">Get started <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" /></Link>
        </div>
      </footer>
    </main>
  )
}

export default Landing
