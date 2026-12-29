import { Menu, Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getStoredAuth } from '../../services/api.js'

function formatRole(role) {
  if (!role) return 'Workspace'
  return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase()
}

function Topbar({ onMenuClick }) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const auth = getStoredAuth()
  const user = auth?.user

  function handleSearch(event) {
    event.preventDefault()
    navigate(`/tasks${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ''}`)
  }

  const initial = user?.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'
  const displayName = user?.fullName || 'Guest'
  const roleLabel = formatRole(user?.role)

  return (
    <header className="topbar">
      <button
        aria-label="Open navigation"
        className="icon-button mobile-menu-button"
        onClick={onMenuClick}
        type="button"
      >
        <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <form className="topbar-search" onSubmit={handleSearch} role="search">
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        <label className="sr-only" htmlFor="global-search">Search tasks</label>
        <input
          id="global-search"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          type="search"
          value={query}
        />
        <kbd>↵</kbd>
      </form>
      <div className="topbar-actions">
        <div className="topbar-user" aria-label="Authenticated user">
          <span className="user-avatar">{initial}</span>
          <span className="topbar-user-copy">
            <strong>{displayName}</strong>
            <small>{roleLabel}</small>
          </span>
        </div>
      </div>
    </header>
  )
}

export default Topbar
