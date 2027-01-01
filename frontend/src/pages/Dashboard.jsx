import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Bot, CheckCircle2, ClipboardList, FolderKanban, GraduationCap, LogIn, Mail, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import ApiStatus from '../components/ui/ApiStatus.jsx'
import MetricCard from '../components/dashboard/MetricCard.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import StatusBadge from '../components/ui/StatusBadge.jsx'
import { getAgentExecutions, getDocuments, getProjects, getStoredAuth, getTasks } from '../services/api.js'

function formatRole(role) {
  if (!role) return 'Personal workspace'
  return `${role.charAt(0).toUpperCase()}${role.slice(1).toLowerCase()} workspace`
}

function Dashboard() {
  const [tasks, setTasks] = useState([])
  const [executions, setExecutions] = useState([])
  const [projects, setProjects] = useState([])
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const auth = getStoredAuth()
  const user = auth?.user
  const isSignedIn = Boolean(auth?.token && user)
  const isProfessor = user?.role === 'PROFESSOR'

  const loadWorkspace = useCallback(async () => {
    if (!isSignedIn) {
      setLoading(false)
      setLoadError('')
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const [taskResult, executionResult, projectResult, docsResult] = await Promise.allSettled([
        getTasks(),
        getAgentExecutions(),
        isProfessor ? getProjects() : Promise.resolve({ projects: [] }),
        getDocuments(),
      ])

      const errors = []
      if (taskResult.status === 'fulfilled') {
        setTasks(taskResult.value.tasks || [])
      } else {
        errors.push(taskResult.reason?.message || 'Unable to reach workspace API.')
      }

      if (executionResult.status === 'fulfilled') {
        setExecutions(executionResult.value.executions || [])
      } else {
        errors.push(executionResult.reason?.message || 'Unable to reach workspace API.')
      }

      if (projectResult.status === 'fulfilled') {
        setProjects(projectResult.value.projects || [])
      }
      if (docsResult.status === 'fulfilled') {
        setDocuments(docsResult.value.documents || [])
      }

      if (errors.length > 0) {
        setLoadError(errors[0])
      }
    } finally {
      setLoading(false)
    }
  }, [isProfessor, isSignedIn])

  useEffect(() => {
    loadWorkspace()
  }, [loadWorkspace])

  const unavailable = !isSignedIn || Boolean(loadError)
  const pending = executions.filter((execution) => execution.status === 'AWAITING_APPROVAL').length
  const active = tasks.filter((task) => task.status === 'IN_PROGRESS').length
  const completed = tasks.filter((task) => task.status === 'COMPLETED').length
  const outstanding = tasks.filter((task) => task.status === 'PENDING' || task.status === 'IN_PROGRESS')

  const kpiValue = (val) => (loading ? '…' : unavailable ? '—' : String(val))
  const kpiStatus = loading ? 'LOADING' : unavailable ? 'UNAVAILABLE' : 'LIVE'

  const metrics = isProfessor
    ? [
        { label: 'Student projects', value: kpiValue(projects.length), change: unavailable ? 'Unavailable' : 'Read-only', note: 'Active supervision', status: kpiStatus },
        { label: 'Course documents', value: kpiValue(documents.length), change: unavailable ? 'Unavailable' : 'Indexed', note: 'Syllabus & lectures', status: kpiStatus },
        { label: 'Teaching tasks', value: kpiValue(tasks.length), change: unavailable ? 'Unavailable' : `${active} active`, note: 'Preparation list', status: kpiStatus },
        { label: 'Pending approvals', value: kpiValue(pending), change: unavailable ? 'Unavailable' : 'Waiting for you', note: 'Agent actions', status: kpiStatus },
      ]
    : [
        { label: 'Total tasks', value: kpiValue(tasks.length), change: unavailable ? 'Unavailable' : `${completed} done`, note: 'All statuses', status: kpiStatus },
        { label: 'In progress', value: kpiValue(active), change: unavailable ? 'Unavailable' : `${outstanding.length} open`, note: 'Currently active', status: kpiStatus },
        { label: 'Documents', value: kpiValue(documents.length), change: unavailable ? 'Unavailable' : 'Ready for AI', note: 'Uploaded files', status: kpiStatus },
        { label: 'Pending approvals', value: kpiValue(pending), change: unavailable ? 'Unavailable' : 'Waiting for you', note: 'Agent actions', status: kpiStatus },
      ]

  return (
    <div className="page-content dashboard-page page-enter">
      <PageHeader
        eyebrow={formatRole(user?.role)}
        title={isProfessor ? 'Teaching workspace' : 'Workspace'}
        description="Choose what you want to do below. Nothing changes without your approval."
      />

      <div className="dashboard-status-bar">
        <ApiStatus onRetry={loadWorkspace} />
        <div className="session-status-pill">
          <span className={`api-status-dot ${isSignedIn ? 'api-status-healthy' : 'api-status-unavailable'}`} aria-hidden="true" />
          <span className="api-status-label">
            Session: <strong>{isSignedIn ? user.role : 'Signed out'}</strong>
          </span>
          {!isSignedIn && (
            <Link className="status-inline-btn" to="/login">
              <LogIn size={12} strokeWidth={1.75} aria-hidden="true" />
              Sign in
            </Link>
          )}
        </div>
      </div>

      {loadError && isSignedIn && (
        <p className="dashboard-single-alert" role="alert">
          {loadError}
        </p>
      )}

      {isSignedIn && (
        <section aria-label="Start here guide" className="start-here-card">
          <div className="start-here-head">
            <div>
              <p className="panel-eyebrow">Start here · 3-step workflow</p>
              <h2>How to use Take Over My Work</h2>
            </div>
            <Link className="button button-primary start-here-cta" to="/agent">
              <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
              Open AI Agent
              <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
          <ol className="start-here-steps">
            <li className={`start-here-step ${documents.length > 0 ? 'is-done' : ''}`}>
              <span className="start-here-num">
                {documents.length > 0 ? <CheckCircle2 size={16} /> : '1'}
              </span>
              <div>
                <strong>Add a PDF or course file</strong>
                <small>{documents.length > 0 ? `${documents.length} document(s) indexed for RAG` : 'Optional · drop a PDF in Agent Workspace'}</small>
              </div>
            </li>
            <li className={`start-here-step ${executions.length > 0 ? 'is-done' : ''}`}>
              <span className="start-here-num">
                {executions.length > 0 ? <CheckCircle2 size={16} /> : '2'}
              </span>
              <div>
                <strong>Pick a 1-click AI action</strong>
                <small>Multi-Agent Mission, PDF summary, diagram, or image</small>
              </div>
            </li>
            <li className={`start-here-step ${completed > 0 ? 'is-done' : ''}`}>
              <span className="start-here-num">
                {completed > 0 ? <CheckCircle2 size={16} /> : '3'}
              </span>
              <div>
                <strong>Approve &amp; get deliverables</strong>
                <small>{pending > 0 ? `${pending} action(s) waiting for your 1-click approval` : 'Tasks, PDF reports, Mermaid diagrams & Gmail drafts'}</small>
              </div>
            </li>
          </ol>
        </section>
      )}

      <section aria-label="Quick actions" className="quick-actions-grid">
        <Link className="quick-action-card quick-action-primary" to="/agent">
          <span className="quick-action-icon">
            <Bot size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <div className="quick-action-title-row">
              <strong>{isProfessor ? 'Teaching Agent' : 'Ask AI Agent'}</strong>
              {!unavailable && pending > 0 && (
                <StatusBadge status={`${pending} pending`} tone="approval" />
              )}
            </div>
            <small>Give an instruction, upload a PDF, or approve plans</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.6} aria-hidden="true" />
        </Link>

        <Link className="quick-action-card" to="/tasks">
          <span className="quick-action-icon">
            <ClipboardList size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>My Tasks</strong>
            <small>{unavailable ? 'Create, start & complete tasks' : `${outstanding.length} open task(s) to finish`}</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.6} aria-hidden="true" />
        </Link>

        <Link className="quick-action-card" to="/emails">
          <span className="quick-action-icon">
            <Mail size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>Email Assistant</strong>
            <small>Review drafts &amp; send with Gmail approval</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.6} aria-hidden="true" />
        </Link>
      </section>

      <section aria-label="Workspace statistics" className="metrics-grid">
        {metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} />
        ))}
      </section>

      <div className="dashboard-single-panel-wrap">
        {isProfessor ? (
          <section className="panel recent-projects-panel" aria-labelledby="supervision-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">Supervision</p><h2 id="supervision-heading">Student projects</h2></div>
              <Link className="panel-link" to="/agent">Open agent <ArrowRight size={14} strokeWidth={1.6} /></Link>
            </div>
            {loading ? (
              <div className="skeleton-stack"><span className="skeleton-line" /><span className="skeleton-line" /></div>
            ) : projects.length ? (
              <div className="workspace-task-list">
                {projects.slice(0, 6).map((project) => (
                  <div className="workspace-task-row" key={project.id}>
                    <GraduationCap size={16} strokeWidth={1.6} />
                    <div>
                      <strong>{project.name}</strong>
                      <small>
                        {project.owner_name || 'Student'} · {project.environment} · {project.status} · Score {project.quality_score}%
                      </small>
                    </div>
                    <Link aria-label={`Review ${project.name} with agent`} to="/agent"><ArrowRight size={15} strokeWidth={1.6} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-empty">
                <FolderKanban size={20} strokeWidth={1.5} />
                <h3>No student projects yet</h3>
                <p>Student projects will appear here for read-only supervision.</p>
              </div>
            )}
          </section>
        ) : (
          <section className="panel recent-projects-panel" aria-labelledby="tasks-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">Tasks</p><h2 id="tasks-heading">Next up</h2></div>
              <Link className="panel-link" to="/tasks">Manage tasks <ArrowRight size={14} strokeWidth={1.6} /></Link>
            </div>
            {loading ? (
              <div className="skeleton-stack"><span className="skeleton-line" /><span className="skeleton-line" /></div>
            ) : !isSignedIn ? (
              <div className="workspace-empty">
                <LogIn size={20} strokeWidth={1.5} />
                <h3>Sign in to see your tasks</h3>
                <p>Once signed in, your active tasks and agent approvals appear here.</p>
                <Link className="panel-link" to="/login">Go to sign in <ArrowRight size={14} strokeWidth={1.6} /></Link>
              </div>
            ) : loadError ? (
              <p className="workspace-message">Tasks are unavailable while the API is offline. Use Retry above.</p>
            ) : outstanding.length ? (
              <div className="workspace-task-list">
                {outstanding.slice(0, 6).map((task) => (
                  <div className="workspace-task-row" key={task.id}>
                    <span className={`task-status-dot task-status-${task.status.toLowerCase()}`} />
                    <div>
                      <strong>{task.title}</strong>
                      <small>{task.status.replace('_', ' ')}{task.due_date ? ` · Due ${new Date(task.due_date).toLocaleDateString()}` : ''}</small>
                    </div>
                    <Link aria-label={`View ${task.title}`} to="/tasks"><ArrowRight size={15} strokeWidth={1.6} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-empty">
                <ClipboardList size={20} strokeWidth={1.5} />
                <h3>All caught up</h3>
                <p>You have no open tasks. Ask your AI agent to create one in seconds.</p>
                <Link className="panel-link" to="/agent">Ask AI Agent <ArrowRight size={14} strokeWidth={1.6} /></Link>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

export default Dashboard
