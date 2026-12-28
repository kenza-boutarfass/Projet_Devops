import { useEffect, useState } from 'react'
import { ArrowRight, BookOpen, Bot, CheckCircle2, ClipboardList, Clock3, FileText, FolderKanban, GraduationCap, Mail, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import ApiStatus from '../components/ui/ApiStatus.jsx'
import MetricCard from '../components/dashboard/MetricCard.jsx'
import Button from '../components/ui/Button.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import { getAgentExecutions, getDocuments, getProjects, getStoredAuth, getTasks } from '../services/api.js'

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

  const roleGreeting = {
    STUDENT: 'Ready to make progress on your studies?',
    PROFESSOR: 'Supervise student projects, prepare teaching materials, and review pending approvals.',
    PROFESSIONAL: 'Ready to move your work forward?',
  }[user?.role] || 'Your personal workspace is ready.'

  const metrics = isProfessor
    ? [
        { label: 'Student projects', value: loading ? '—' : String(projects.length), change: 'Under supervision', note: 'Read-only oversight', status: loading ? 'LOADING' : 'LIVE', icon: FolderKanban },
        { label: 'Course documents', value: loading ? '—' : String(documents.length), change: 'Indexed for RAG', note: 'Syllabus & lectures', status: loading ? 'LOADING' : 'LIVE', icon: BookOpen },
        { label: 'Teaching tasks', value: loading || taskError ? '—' : String(tasks.length), change: `${active} in progress`, note: 'Your preparation list', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE', icon: ClipboardList },
        { label: 'Pending approvals', value: loading || executionError ? '—' : String(pending), change: 'Agent actions', note: 'Awaiting your decision', status: loading ? 'LOADING' : executionError ? 'UNAVAILABLE' : 'LIVE', icon: Bot },
      ]
    : [
        { label: 'My tasks', value: loading || taskError ? '—' : String(tasks.length), change: 'All statuses', note: 'From your account', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE', icon: ClipboardList },
        { label: 'In progress', value: loading || taskError ? '—' : String(active), change: 'Tasks underway', note: 'From your task list', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE', icon: Clock3 },
        { label: 'Completed', value: loading || taskError ? '—' : String(completed), change: 'Tasks finished', note: 'From your task list', status: loading ? 'LOADING' : taskError ? 'UNAVAILABLE' : 'LIVE', icon: CheckCircle2 },
        { label: 'Pending approvals', value: loading || executionError ? '—' : String(pending), change: 'Agent actions', note: 'Awaiting your decision', status: loading ? 'LOADING' : executionError ? 'UNAVAILABLE' : 'LIVE', icon: Bot },
      ]

  return (
    <div className="page-content dashboard-page page-enter">
      <PageHeader
        eyebrow={isProfessor ? 'TAKE OVER MY TEACHING · PROFESSOR' : (user?.role || 'PERSONAL WORKSPACE')}
        title={`Welcome back${user?.fullName ? `, ${user.fullName}` : ''}.`}
        description={roleGreeting}
        actions={<Button to="/agent" icon={Plus}>{isProfessor ? 'Open Teaching Agent' : 'Ask your agent'}</Button>}
      />

      <div className="dashboard-context-row">
        <ApiStatus />
        <span className="demo-context">
          {isProfessor ? 'SUPERVISION & TEACHING WORKSPACE · PROFESSOR' : `PERSONAL WORKSPACE · ${user?.role || 'GUEST'} PROFILE`}
        </span>
      </div>

      <section aria-label="Quick actions" className="quick-actions-grid">
        <Link className="quick-action-card quick-action-primary" to="/agent">
          <span className="quick-action-icon">
            <Bot size={22} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>{isProfessor ? 'Open Teaching Agent' : 'Ask AI Agent'}</strong>
            <small>Plan tasks, analyze PDFs &amp; approve actions</small>
          </div>
          <span className="quick-action-cta">
            Open <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>

        <Link className="quick-action-card quick-action-tasks" to="/tasks">
          <span className="quick-action-icon">
            <ClipboardList size={22} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>My Tasks</strong>
            <small>{outstanding.length > 0 ? `${outstanding.length} active task(s) to track` : 'View, start & complete your tasks'}</small>
          </div>
          <span className="quick-action-cta">
            Open <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>

        <Link className="quick-action-card quick-action-emails" to="/emails">
          <span className="quick-action-icon">
            <Mail size={22} aria-hidden="true" />
          </span>
          <div className="quick-action-body">
            <strong>Email Assistant</strong>
            <small>Draft, approve &amp; send emails with Gmail</small>
          </div>
          <span className="quick-action-cta">
            Open <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>
      </section>

      {taskError && <p className="form-error" role="alert">{taskError}</p>}
      {executionError && <p className="form-error" role="alert">{executionError}</p>}

      <section aria-label="Workspace statistics" className="metrics-grid">
        {metrics.map(({ icon, ...metric }) => (
          <MetricCard icon={icon} key={metric.label} {...metric} />
        ))}
      </section>

      <div className="dashboard-main-grid">
        {isProfessor ? (
          <section className="panel recent-projects-panel" aria-labelledby="supervision-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">STUDENT SUPERVISION</p><h2 id="supervision-heading">Student projects</h2></div>
              <Link className="panel-link" to="/agent">Ask agent <ArrowRight size={14} /></Link>
            </div>
            {loading ? (
              <p className="workspace-message">Loading student projects…</p>
            ) : projects.length ? (
              <div className="workspace-task-list">
                {projects.slice(0, 6).map((project) => (
                  <div className="workspace-task-row" key={project.id}>
                    <GraduationCap size={16} />
                    <div>
                      <strong>{project.name}</strong>
                      <small>
                        {project.owner_name || 'Student'} · {project.environment} · {project.status} · Score {project.quality_score}%
                      </small>
                    </div>
                    <Link aria-label={`Review ${project.name} with agent`} to="/agent"><ArrowRight size={15} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-empty">
                <FolderKanban size={23} />
                <h3>No student projects yet</h3>
                <p>Student projects will appear here for read-only supervision.</p>
              </div>
            )}
          </section>
        ) : (
          <section className="panel recent-projects-panel" aria-labelledby="tasks-heading">
            <div className="panel-heading">
              <div><p className="panel-eyebrow">MY TASKS</p><h2 id="tasks-heading">Next up</h2></div>
              <Link className="panel-link" to="/tasks">View all <ArrowRight size={14} /></Link>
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
                    <div><strong>{task.title}</strong><small>{task.status.replace('_', ' ')}{task.due_date ? ` · Due ${new Date(task.due_date).toLocaleDateString()}` : ''}</small></div>
                    <Link aria-label={`View ${task.title}`} to="/tasks"><ArrowRight size={15} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-empty"><ClipboardList size={23} /><h3>No tasks yet</h3><p>Ask your agent to plan a task, then review and approve it.</p><Link className="panel-link" to="/agent">Open Agent Workspace <ArrowRight size={14} /></Link></div>
            )}
          </section>
        )}

        <section className="panel assistant-panel">
          <div className="panel-heading">
            <div>
              <p className="panel-eyebrow">{isProfessor ? 'TAKE OVER MY TEACHING' : 'AGENT WORKSPACE'}</p>
              <h2>{isProfessor ? 'Prepare courses, TD & announcements' : 'Turn an instruction into a task'}</h2>
            </div>
            <Bot size={19} aria-hidden="true" />
          </div>
          <p className="assistant-panel-copy">
            {isProfessor
              ? 'Upload your syllabus or lecture PDFs, generate TD exercises and grading rubrics, and approve drafts before publishing.'
              : 'Your agent plans tasks with checklists, searches your uploaded documents, and waits for your approval on mutations.'}
          </p>
          <Link className="button button-primary" to="/agent">{isProfessor ? 'Open Teaching Agent' : 'Give an instruction'} <ArrowRight size={15} /></Link>
          {executionError ? <p className="pending-approval-link">Approval status is unavailable.</p> : pending > 0 && <Link className="pending-approval-link" to="/agent">{pending} action{pending === 1 ? '' : 's'} awaiting your approval</Link>}
        </section>
      </div>

      <section className="coming-soon-grid" aria-label="Workspace capabilities">
        <Link className="coming-soon-card" to="/agent" style={{ textDecoration: 'none', color: 'inherit' }}>
          <FileText size={18} />
          <div>
            <h3>{isProfessor ? 'Course Documents (RAG)' : 'My Documents (RAG)'}</h3>
            <p>{documents.length > 0 ? `${documents.length} private document(s) indexed for AI retrieval.` : 'Upload PDFs, syllabi, or notes in Agent Workspace.'}</p>
          </div>
          <span>Live</span>
        </Link>
        <Link className="coming-soon-card" to="/emails" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Mail size={18} />
          <div>
            <h3>{isProfessor ? 'Student Announcements' : 'Email Drafts'}</h3>
            <p>Prepare email drafts with explicit human approval before sending.</p>
          </div>
          <span>Approval-gated</span>
        </Link>
      </section>
    </div>
  )
}

export default Dashboard
