import { ArrowLeft, BookOpen, ClipboardList, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'

function AuthLayout({ children, heading, intro, mode }) {
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Link className="auth-brand" to="/">
          <span className="brand-mark brand-mark-light" aria-hidden="true">
            <span /><span /><span />
          </span>
          <span>Take Over My Work</span>
        </Link>
        <div className="auth-aside-content">
          <p className="eyebrow">Your work, under control</p>
          <h2>Turn instructions into verified work</h2>
          <p>Choose your profile to organize tasks, search private documents, and approve agent actions before anything runs.</p>
          <div className="auth-capabilities">
            <span><ClipboardList size={16} strokeWidth={1.5} aria-hidden="true" /> Plan and track tasks</span>
            <span><FileText size={16} strokeWidth={1.5} aria-hidden="true" /> Work with private documents</span>
            <span><BookOpen size={16} strokeWidth={1.5} aria-hidden="true" /> Review every action before approval</span>
          </div>
        </div>
        <p className="auth-aside-foot">Every mutation requires explicit approval</p>
      </aside>

      <section className="auth-main">
        <Link className="back-link" to="/">
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          Back to home
        </Link>
        <div className={`auth-card auth-card-${mode}`}>
          <p className="page-eyebrow">Take Over My Work</p>
          <h1>{heading}</h1>
          <p className="auth-intro">{intro}</p>
          {children}
        </div>
        <p className="auth-legal">Sign in or create an account to open your workspace</p>
      </section>
    </main>
  )
}

export default AuthLayout
