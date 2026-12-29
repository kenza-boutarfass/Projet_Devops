const TONE_MAP = {
  allow: 'allow',
  'read-only': 'allow',
  healthy: 'allow',
  available: 'allow',
  connected: 'allow',
  completed: 'allow',
  approval_required: 'approval',
  'approval required': 'approval',
  awaiting_approval: 'approval',
  'needs review': 'approval',
  pending: 'approval',
  deny: 'error',
  denied: 'error',
  rejected: 'error',
  failed: 'error',
  offline: 'error',
  unavailable: 'error',
  expired: 'error',
}

function StatusBadge({ status, tone }) {
  const normalized = String(status || '').trim().toLowerCase()
  const resolvedTone = tone || TONE_MAP[normalized] || 'neutral'

  return <span className={`status-badge status-tone-${resolvedTone}`}>{status}</span>
}

export default StatusBadge
