import { RotateCw } from 'lucide-react'
import { useApiHealthState } from '../../hooks/useApiHealth.js'

function ApiStatus({ onRetry }) {
  const { status, retry } = useApiHealthState()

  function handleRetry() {
    retry()
    if (onRetry) onRetry()
  }

  const label =
    status === 'healthy'
      ? 'Connected'
      : status === 'checking'
        ? 'Checking…'
        : 'Offline'

  return (
    <div className="api-status-pill" aria-live="polite">
      <span className={`api-status-dot api-status-${status}`} aria-hidden="true" />
      <span className="api-status-label">
        API: <strong>{label}</strong>
      </span>
      {status === 'unavailable' && (
        <button className="status-inline-btn" onClick={handleRetry} type="button">
          <RotateCw size={12} strokeWidth={1.75} aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  )
}

export default ApiStatus
