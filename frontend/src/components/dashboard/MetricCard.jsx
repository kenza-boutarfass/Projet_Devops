function MetricCard({ label, value, change, note, status }) {
  const statusDot =
    status === 'UNAVAILABLE'
      ? 'status-dot-negative'
      : status === 'LOADING'
        ? 'status-dot-muted'
        : 'status-dot-positive'

  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <p className="metric-label">{label}</p>
        <span className={`metric-status-dot ${statusDot}`} aria-hidden="true" />
      </div>
      <div className="metric-value-row">
        <strong className="metric-value">{value}</strong>
        <span className="metric-change">{change}</span>
      </div>
      <p className="metric-footnote">{note}</p>
    </article>
  )
}

export default MetricCard
