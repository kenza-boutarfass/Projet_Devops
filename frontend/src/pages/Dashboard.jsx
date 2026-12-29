import { useEffect, useState } from 'react'
import { ArrowRight, Bot, ClipboardList, FolderKanban, GraduationCap, Mail, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import ApiStatus from '../components/ui/ApiStatus.jsx'
import MetricCard from '../components/dashboard/MetricCard.jsx'
import Button from '../components/ui/Button.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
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
  const [taskError, setTaskError] = useState('')
  const [executionError, setExecutionError] = useState('')
  const user = getStoredAuth()?.user
  const isProfessor = user?.role === 'PROFESSOR'

  useEffect(() => {
    async function loadWorkspace() {
      try {
        const [taskResult, executionResult, projectResult, docsResult] = await Promise.allSettled([
          getTasks(),
          getAgentExecutions(),
          isProfessor ? getProjects() : Promise.resolve({ projects: [] }),
          getDocuments(),
        ])
        if (taskResult.status === 'fulfilled') {
          setTasks(taskResult.value.tasks || [])
        } else {
          setTaskError(taskResult.reason.message || 'Unable to load your tasks.')
        }
        if (executionResult.status === 'fulfilled') {
          setExecutions(executionResult.value.executions || [])
        } else {
          setExecutionError(executionResult.reason.message || 'Unable to load agent approvals.')
        }
        if (projectResult.status === 'fulfilled') {
          setProjects(projectResult.value.projects || [])
        }
        if (docsResult.status === 'fulfilled') {
          setDocuments(docsResult.value.documents || [])
        }
      } finally {
        setLoading(false)
      }
    }
    loadWorkspace()
  }, [isProfessor])

  const pending = executions.filter((execution) => execution.status === 'AWAITING_APPROVAL').length
  const active = tasks.filter((task) => task.status === 'IN_PROGRESS').length
  const completed = tasks.filter((task) => task.status === 'COMPLETED').length
  const outstanding = tasks.filter((task) => task.status === 'PENDING' || task.status === 'IN_PROGRESS')

  const roleDescription = {
    STUDENT: 'Plan study tasks, query course PDFs, and review agent actions before they run.',
    PROFESSOR: 'Supervise student projects, prepare teaching material, and review pending approvals.',
    PROFESSIONAL: 'Organize deliverables, search private documents, and approve communications.',
  }[user?.role] || 'Organize tasks and review agent actions before execution.'

  const metrics = isProfessor
    ? [
        { label: 'Student projects', value: loading ? '—' : String(projects.length), change: 'Read-only oversight', note: 'Active supervision', status: loading ? 'LOADING' : 'LIVE' },
        { label: 'Course documents', value: loading ? '—' : String(documents.length), change: 'Indexed for RAG', note: 'Syllabus and lectures', status: loading ? 'LOADING' : 'LIVE' },
        { label: 'Teaching tasks', value: loading || taskError ? '—' : String(tasks.length), change: `${active} in progress`, note: 'Preparation list', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE' },
        { label: 'Pending approvals', value: loading || executionError ? '—' : String(pending), change: 'Agent actions', note: 'Awaiting decision', status: loading ? 'LOADING' : executionError ? 'UNAVAILABLE' : 'LIVE' },
      ]
    : [
        { label: 'Total tasks', value: loading || taskError ? '—' : String(tasks.length), change: `${completed} completed`, note: 'Across all statuses', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE' },
        { label: 'In progress', value: loading || taskError ? '—' : String(active), change: `${outstanding.length} open`, note: 'Currently underway', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE' },
        { label: 'Documents', value: loading ? '—' : String(documents.length), change: 'Private RAG', note: 'Available to agent', status: loading ? 'LOADING' : 'LIVE' },
        { label: 'Pending approvals', value: loading || executionError ? '—' : String(pending), change: 'Human review', note: 'Awaiting decision', status: loading ? 'LOADING' : executionError ? 'UNAVAILABLE' : 'LIVE' },
      ]

  return (
    <div className="page-content dashboard-page page-enter">
      <PageHeader
        eyebrow={formatRole(user?.role)}
        title={isProfessor ? 'Teaching workspace' : 'Workspace'}
        description={roleDescription}
        actions={<Button to="/agent" icon={Plus}>{isProfessor ? 'Open Teaching Agent' : 'Ask your agent'}</Button>}
      />

      <div className="dashboard-context-row">
        <ApiStatus />
        {user?.fullName && <span className="demo-context">{user.fullName}</span>}
      </div>

      <section aria-label="Quick actions" className="quick-actions-grid">
        <Link className="quick-action-card quick-action-primary" to="/agent">
          <span className="quick-action-icon">
            <Bot size={18} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>{isProfessor ? 'Teaching Agent' : 'Agent Workspace'}</strong>
            <small>Plan tasks, query PDFs, and approve actions</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
        </Link>

        <Link className="quick-action-card" to="/tasks">
          <span className="quick-action-icon">
            <ClipboardList size={18} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>My Tasks</strong>
            <small>{outstanding.length > 0 ? `${outstanding.length} open task(s) to track` : 'View, start, and complete tasks'}</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
        </Link>

        <Link className="quick-action-card" to="/emails">
          <span className="quick-action-icon">
            <Mail size={18} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>Email Assistant</strong>
            <small>Draft, review, and send emails with approval</small>
          </div>
          <ArrowRight className="quick-action-arrow" size={16} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </section>

      {taskError && <p className="form-error" role="alert">{taskError}</p>}
      {executionError && <p className="form-error" role="alert">{executionError}</p>}

      <section aria-label="Workspace statistics" className="metrics-grid">
        {metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} />
        ))}
      </section>

      <div className="dashboard-main-grid">
        {isProfessor ? (
          <section className="panel recent-projects-panel" aria-labelledby="supervision-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">Supervision</p><h2 id="supervision-heading">Student projects</h2></div>
              <Link className="panel-link" to="/agent">Ask agent <ArrowRight size={14} strokeWidth={1.5} /></Link>
            </div>
            {loading ? (
              <p className="workspace-message">Loading student projects…</p>
            ) : projects.length ? (
              <div className="workspace-task-list">
                {projects.slice(0, 6).map((project) => (
                  <div className="workspace-task-row" key={project.id}>
                    <GraduationCap size={16} strokeWidth={1.5} />
                    <div>
                      <strong>{project.name}</strong>
                      <small>
                        {project.owner_name || 'Student'} · {project.environment} · {project.status} · Score {project.quality_score}%
                      </small>
                    </div>
                    <Link aria-label={`Review ${project.name} with agent`} to="/agent"><ArrowRight size={15} strokeWidth={1.5} /></Link>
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
              <Link className="panel-link" to="/tasks">View all <ArrowRight size={14} strokeWidth={1.5} /></Link>
            </div>
            {loading ? (
              <p className="workspace-message">Loading your tasks…</p>
            ) : taskError ? (
              <p className="workspace-message">Your task list could not be loaded.</p>
            ) : outstanding.length ? (
              <div className="workspace-task-list">
                {outstanding.slice(0, 5).map((task) => (
                  <div className="workspace-task-row" key={task.id}>
                    <span className={`task-status-dot task-status-${task.status.toLowerCase()}`} />
                    <div>
                      <strong>{task.title}</strong>
                      <small>{task.status.replace('_', ' ')}{task.due_date ? ` · Due ${new Date(task.due_date).toLocaleDateString()}` : ''}</small>
                    </div>
                    <Link aria-label={`View ${task.title}`} to="/tasks"><ArrowRight size={15} strokeWidth={1.5} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-empty">
                <ClipboardList size={20} strokeWidth={1.5} />
                <h3>No tasks yet</h3>
                <p>Ask your agent to plan a task, then review and approve it.</p>
                <Link className="panel-link" to="/agent">Open Agent Workspace <ArrowRight size={14} strokeWidth={1.5} /></Link>
              </div>
            )}
          </section>
        )}

        <section className="panel assistant-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-eyebrow">{isProfessor ? 'Teaching agent' : 'Agent'}</p>
              <h2>{isProfessor ? 'Prepare courses and exercises' : 'Delegate with approval'}</h2>
            </div>
            <Bot size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <p className="assistant-panel-copy">
            {isProfessor
              ? 'Upload your syllabus or lecture PDFs, draft TD exercises, and approve actions before saving.'
              : 'Your agent plans tasks, searches uploaded documents, and waits for your approval before making changes.'}
          </p>
          <Link className="button button-primary" to="/agent">{isProfessor ? 'Open Teaching Agent' : 'Give an instruction'} <ArrowRight size={15} strokeWidth={1.5} /></Link>
          {executionError ? (
            <p className="pending-approval-link">Approval status is unavailable.</p>
          ) : pending > 0 ? (
            <Link className="pending-approval-link" to="/agent">{pending} action{pending === 1 ? '' : 's'} awaiting approval</Link>
          ) : null}
        </section>
      </div>
    </div>
  )
}

export default Dashboard
