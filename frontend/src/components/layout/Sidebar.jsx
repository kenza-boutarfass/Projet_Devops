import {
  Activity,
  Bot,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Mail,
  Settings,
} from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import { clearStoredAuth, getStoredAuth } from '../../services/api.js'

const groups = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Workspace',
    items: [
      { label: 'Agent Workspace', to: '/agent', icon: Bot },
      { label: 'My Tasks', to: '/tasks', icon: ClipboardList },
      { label: 'Email Assistant', to: '/emails', icon: Mail },
      { label: 'Activity History', to: '/activity', icon: Activity },
    ],
  },
]

function Sidebar({ mobileOpen, onNavigate }) {
  const navigate = useNavigate()
  const auth = getStoredAuth()
  const user = auth?.user
  const isSignedIn = Boolean(auth?.token && user)

  function handleSignOut() {
    clearStoredAuth()
    navigate('/login')
  }

  return (
    <>
      <button
        aria-label="Close navigation"
        className={`sidebar-scrim ${mobileOpen ? 'is-visible' : ''}`}
        onClick={onNavigate}
        tabIndex={mobileOpen ? 0 : -1}
        type="button"
      />
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <NavLink className="sidebar-brand" onClick={onNavigate} to="/">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-copy">
            <strong>Take Over My Work</strong>
          </span>
        </NavLink>

        <div className="sidebar-workspace">
          <span className="workspace-avatar">{user ? user.role.charAt(0) : '?'}</span>
          <span>
            <span className="sidebar-role-badge">{user ? user.role : 'SIGNED OUT'}</span>
            <small>{user ? user.fullName : 'Sign in to sync'}</small>
          </span>
        </div>

        <nav aria-label="Main navigation" className="sidebar-nav">
          {groups.map((group) => (
            <section className="nav-group" key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(({ label, to, icon: Icon }) => (
                <NavLink
                  className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
                  end={to === '/dashboard'}
                  key={to}
                  onClick={onNavigate}
                  to={to}
                >
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </section>
          ))}
          <section className="nav-group">
            <h2>System</h2>
            <NavLink
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
              onClick={onNavigate}
              to="/settings"
            >
              <Settings size={16} strokeWidth={1.6} aria-hidden="true" />
              <span>Settings</span>
            </NavLink>
          </section>
        </nav>

        <div className="sidebar-bottom">
          <div className="preview-note">
            <span
              className={`preview-note-mark ${isSignedIn ? 'preview-note-online' : 'preview-note-offline'}`}
              aria-hidden="true"
            />
            <span>
              <strong>{isSignedIn ? 'Session active' : 'Signed out'}</strong>
              <small>{isSignedIn ? user.email : 'Authentication required'}</small>
            </span>
          </div>
          <button className="nav-link signout-link" onClick={handleSignOut} type="button">
            <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
            <span>{isSignedIn ? 'Sign out' : 'Sign in'}</span>
          </button>
        </div>
      </aside>
    </>
  )
}

export default Sidebar
