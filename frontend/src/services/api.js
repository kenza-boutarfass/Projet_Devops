import { API_BASE_URL } from '../config.js'

export function getStoredAuth() {
  try {
    const raw = localStorage.getItem('dq_auth')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function setStoredAuth(authData) {
  try {
    localStorage.setItem('dq_auth', JSON.stringify(authData))
  } catch (err) {
    console.error('Failed to save auth to localStorage:', err)
  }
}

export function clearStoredAuth() {
  try {
    localStorage.removeItem('dq_auth')
  } catch (err) {
    console.error('Failed to clear auth:', err)
  }
}

export async function getHealth({ signal } = {}) {
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/health`, {
    signal,
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`)
  }

  return response.json()
}

export async function login({ email, password }) {
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email, password }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Login failed')
  }

  setStoredAuth({ token: data.token, user: data.user })
  return data
}

export async function register({ email, password, fullName, role }) {
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email, password, fullName, role }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Registration failed')
  }

  setStoredAuth({ token: data.token, user: data.user })
  return data
}

export async function getMe() {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Not authenticated')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/auth/me`, {
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    clearStoredAuth()
    throw new Error(data.message || 'Session expired')
  }

  setStoredAuth({ token: auth.token, user: data.user })
  return data.user
}

export async function getProjects() {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch projects')
  }

  return data
}

async function authenticatedRequest(path, options = {}) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Please sign in to access your workspace.')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${auth.token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || `Request failed with status ${response.status}`)
  }
  return data
}

export async function getTasks(filters = {}) {
  const params = new URLSearchParams()
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status)
  if (filters.priority && filters.priority !== 'ALL') params.set('priority', filters.priority)
  if (filters.due && filters.due !== 'ALL') params.set('due', filters.due)
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim())

  const queryString = params.toString()
  return authenticatedRequest(`/tasks${queryString ? `?${queryString}` : ''}`)
}

export async function getTask(id) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}`)
}

export async function createTask(taskData) {
  return authenticatedRequest('/tasks', {
    method: 'POST',
    body: JSON.stringify(taskData),
  })
}

export async function updateTask(id, updates) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

export async function startTask(id) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}/start`, { method: 'POST' })
}

export async function completeTask(id) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}/complete`, { method: 'POST' })
}

export async function deleteTask(id) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function addTaskChecklist(id, items) {
  return authenticatedRequest(`/tasks/${encodeURIComponent(id)}/checklist`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  })
}

export async function createAgentExecution(request) {
  return authenticatedRequest('/agent/executions', {
    method: 'POST',
    body: JSON.stringify({ request }),
  })
}

export async function getAgentExecutions() {
  return authenticatedRequest('/agent/executions')
}

export async function approveAgentExecution(id, data = {}) {
  return authenticatedRequest(`/agent/executions/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export async function rejectAgentExecution(id) {
  return authenticatedRequest(`/agent/executions/${encodeURIComponent(id)}/reject`, { method: 'POST' })
}

export async function getAgentActivity() {
  return authenticatedRequest('/agent/activity')
}

export async function getAgentStatus() {
  return authenticatedRequest('/agent/status')
}

export async function getDocuments() {
  return authenticatedRequest('/documents')
}

export async function uploadDocument(file, title = '') {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Please sign in to access your workspace.')
  }

  const formData = new FormData()
  formData.append('file', file)
  if (title && title.trim()) {
    formData.append('title', title.trim())
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/documents`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${auth.token}`,
    },
    body: formData,
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || `Upload failed with status ${response.status}`)
  }
  return data
}

export async function deleteDocument(id) {
  return authenticatedRequest(`/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function downloadGeneratedArtifact(artifactId, filename = 'document.pdf') {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Please sign in to download this document.')
  }

  const response = await fetch(
    `${API_BASE_URL.replace(/\/$/, '')}/agent/artifacts/${encodeURIComponent(artifactId)}/download`,
    {
      headers: {
        Authorization: `Bearer ${auth.token}`,
      },
    }
  )

  if (!response.ok) {
    let message = `Download failed with status ${response.status}`
    try {
      const errData = await response.json()
      if (errData?.message) message = errData.message
    } catch {}
    throw new Error(message)
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function getProject(id) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${id}`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch project details')
  }

  return data
}

export async function createProject({ name, description, environment, datasetName }) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('You must be signed in to create a project')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ name, description, environment, datasetName }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to create project')
  }

  return data.project
}

export async function updateProject(id, updateData) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${id}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(updateData),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update project')
  }

  return data.project
}

export async function deleteProject(id) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${id}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete project')
  }

  return data
}

export async function getDatasets(projectId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/datasets`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch datasets')
  }

  return data
}

export async function getDataset(projectId, datasetId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/datasets/${datasetId}`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch dataset')
  }

  return data.dataset
}

export async function uploadDataset(projectId, formData) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/datasets/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
    body: formData,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Upload and profiling failed')
  }

  return data.dataset
}

export async function attachSampleDataset(projectId, sampleType = 'customers') {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/datasets/sample`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ sampleType }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to attach sample dataset')
  }

  return data.dataset
}

export async function getRules(projectId, status) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const queryParam = status && status !== 'ALL' ? `?status=${status}` : ''
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/rules${queryParam}`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch rules')
  }

  return data
}

export async function discoverRules(projectId, datasetId) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/rules/discover`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ datasetId }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Rule discovery failed')
  }

  return data
}

export async function updateRuleStatus(projectId, ruleId, status) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/rules/${ruleId}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ status }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update rule status')
  }

  return data.rule
}

export async function deleteRule(projectId, ruleId) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/rules/${ruleId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete rule')
  }

  return data
}

export async function getContract(projectId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/contract`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch contract')
  }

  return data
}

export async function generateContract(projectId, { datasetId, version = 'v1.0.0' } = {}) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/contract/generate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ datasetId, version }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate contract')
  }

  return data
}

export async function getLatestValidation(projectId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/validation/latest`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch latest validation')
  }

  return data
}

export async function getValidationRuns(projectId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/validation/runs`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch validation history')
  }

  return data
}

export async function runValidation(projectId, { contractId, datasetId } = {}) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/validation/run`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ contractId, datasetId }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Validation execution failed')
  }

  return data
}

export async function getQualityReport(projectId) {
  const auth = getStoredAuth()
  const headers = { Accept: 'application/json' }
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/report`, {
    headers,
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch quality report')
  }

  return data
}

export async function submitProfessorFeedback(projectId, feedback) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/projects/${projectId}/report/feedback`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ feedback }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to submit review')
  }

  return data
}

export async function getEmailDrafts(status = 'ALL') {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const queryPart = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : ''
  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails${queryPart}`, {
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to load email drafts')
  }

  return data
}

export async function createEmailDraft(payload) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/draft`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to prepare email draft')
  }

  return data
}

export async function updateEmailDraft(id, payload) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/${id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update email draft')
  }

  return data
}

export async function sendEmailDraft(id) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/${id}/send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ approved: true }),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to send email')
  }

  return data
}

export async function rejectEmailDraft(id) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/${id}/reject`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({}),
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to reject email draft')
  }

  return data
}

export async function deleteEmailDraft(id) {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/${id}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete email draft')
  }

  return data
}

export async function startGmailConnect() {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/gmail/connect`, {
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to start Gmail connection')
  }

  return data
}

export async function disconnectGmailAccount() {
  const auth = getStoredAuth()
  if (!auth?.token) {
    throw new Error('Authentication required')
  }

  const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/emails/gmail/disconnect`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
    },
  })

  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.message || 'Failed to disconnect Gmail')
  }

  return data
}