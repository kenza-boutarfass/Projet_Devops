import { AlertTriangle, Check, Clock3, X } from 'lucide-react'
import StatusBadge from './StatusBadge.jsx'

function ApprovalCard({ execution, busyId, onDecide }) {
  const step = execution.plan?.steps?.[0]
  const isExpired = execution.plan?.expiresAt && new Date(execution.plan.expiresAt) < new Date()
  const isActionBusy = busyId === execution.id
  const isAnyBusy = Boolean(busyId)
  const shortHash = execution.plan?.planHash ? `${execution.plan.planHash.slice(0, 8)}…${execution.plan.planHash.slice(-4)}` : null

  return (
    <article className="approval-card">
      <div className={`approval-card-icon ${isExpired ? 'approval-icon-expired' : 'approval-icon-pending'}`}>
        {isExpired ? <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" /> : <Clock3 size={16} strokeWidth={1.75} aria-hidden="true" />}
      </div>
      <div className="approval-card-copy">
        <div className="approval-meta-row">
          <StatusBadge status={isExpired ? 'EXPIRED' : 'APPROVAL_REQUIRED'} />
          {step?.tool && <span className="mono-chip">{step.tool}</span>}
          {shortHash && <span className="mono-chip">sha256 · {shortHash}</span>}
          {execution.plan?.plannerModel && <span className="mono-chip">{execution.plan.plannerModel}</span>}
        </div>
        <h3>{step?.summary || step?.input?.title || 'Proposed action'}</h3>
        <p>{execution.user_request}</p>
        {Array.isArray(step?.input?.checklist) && step.input.checklist.length > 0 && (
          <ul className="approval-checklist">
            {step.input.checklist.map((item, idx) => (
              <li key={idx}>{typeof item === 'string' ? item : item?.text}</li>
            ))}
          </ul>
        )}
        {step?.tool === 'generate_document' && step?.input?.content && (
          <div className="approval-doc-preview">
            <strong>{(step.input.format || 'pdf').toUpperCase()} Preview — {step.input.title}</strong>
            <p>{step.input.content.slice(0, 320)}{step.input.content.length > 320 ? '…' : ''}</p>
          </div>
        )}
        <small>
          Created {new Date(execution.created_at).toLocaleString()}
          {execution.plan?.expiresAt && (
            <span> · {isExpired ? 'Expired' : `Expires ${new Date(execution.plan.expiresAt).toLocaleTimeString()}`}</span>
          )}
        </small>
      </div>
      <div className="approval-card-actions">
        <button
          className="button button-primary"
          disabled={isAnyBusy || isExpired}
          onClick={() => onDecide(execution, 'approve')}
          type="button"
        >
          <Check size={14} strokeWidth={2} aria-hidden="true" />
          {isActionBusy ? 'Processing…' : 'Approve'}
        </button>
        <button
          className="button button-secondary"
          disabled={isAnyBusy}
          onClick={() => onDecide(execution, 'reject')}
          type="button"
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
          Reject
        </button>
      </div>
    </article>
  )
}

export default ApprovalCard
