import { ArrowLeft, Check, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

function AuthLayout({ children, heading, intro, mode }) {
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Link className="auth-brand" to="/">
          <span className="brand-mark brand-mark-dark" aria-hidden="true">
            <span /><span /><span />
          </span>
          <span>Take Over My Work</span>
        </Link>

        <div className="auth-aside-content">
          <span className="auth-aside-pill">
            <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" />
            Policy-governed AI workspace
          </span>
          <h2>Your AI Agent.<br />Under strict human control.</h2>
          <p>
            Read-only actions run automatically under <code>ALLOW</code>. Every mutation or external email stays behind explicit approval.
          </p>

          <div className="auth-mini-terminal" aria-hidden="true">
            <div className="auth-mini-terminal-top">
              <span className="terminal-mono">create_task</span>
              <span className="terminal-badge-amber">APPROVAL_REQUIRED</span>
            </div>
            <strong>Prepare weekly DevOps checklist</strong>
            <div className="auth-mini-terminal-meta">
              <span>sha256 · 9f4c…2a81</span>
              <span>TTL 24h</span>
            </div>
            <div className="auth-mini-terminal-actions">
              <span className="terminal-btn-approve"><Check size={12} strokeWidth={2} /> Approve</span>
              <span className="terminal-btn-reject">Reject</span>
            </div>
          </div>
        </div>

        <p className="auth-aside-foot">Verified execution · Full PostgreSQL audit trail</p>
      </aside>

      <section className="auth-main">
        <Link className="back-link" to="/">
          <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          Back to home
        </Link>
        <div className={`auth-card auth-card-${mode}`}>
          <p className="page-eyebrow">Take Over My Work</p>
          <h1>{heading}</h1>
          <p className="auth-intro">{intro}</p>
          {children}
        </div>
        <p className="auth-legal">Sign in or create an account to access your personal workspace.</p>
      </section>
    </main>
  )
}

export default AuthLayout
