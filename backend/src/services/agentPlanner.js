const crypto = require('crypto');
const { evaluatePlanPolicy } = require('./policyEngine');
const { buildRoleEmailDraft } = require('./emailService');

const ROLE_LABELS = {
  STUDENT: 'academic',
  PROFESSOR: 'teaching and administrative',
  PROFESSIONAL: 'professional',
};

const PLAN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function sortObject(val) {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) {
    return val;
  }
  const sorted = {};
  for (const k of Object.keys(val).sort()) {
    sorted[k] = sortObject(val[k]);
  }
  return sorted;
}

function computePlanHash(steps, intent = 'CREATE_TASK') {
  const normalized = {
    intent,
    steps: (steps || []).map((step) => ({
      index: step.index,
      tool: step.tool,
      input: sortObject(step.input),
      requiresApproval: Boolean(step.requiresApproval),
    })),
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

/**
 * Validates any proposed steps against the central Policy Engine,
 * computes the cryptographic plan hash, and attaches TTL metadata.
 * Shared by both deterministic rules and future AI adapters (e.g. Ollama).
 */
function buildValidatedPlan({ intent, interpretation, role, steps, options = {} }) {
  const policyResult = evaluatePlanPolicy(role, steps);
  if (!policyResult.allowed) {
    const err = new Error(policyResult.deniedStep?.reason || 'Action blocked by security policy');
    err.code = 'POLICY_DENIED';
    err.policyEvaluation = policyResult.deniedStep;
    throw err;
  }

  const normalizedSteps = steps.map((step, idx) => {
    const evalItem = policyResult.evaluations[idx];
    return {
      ...step,
      index: idx,
      requiresApproval: evalItem.requiresApproval,
      policyDecision: evalItem.decision,
      risk: evalItem.risk,
    };
  });

  const ttlMs = typeof options.ttlMs === 'number' ? options.ttlMs : PLAN_TTL_MS;
  const now = options.now ? new Date(options.now) : new Date();
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  const planHash = computePlanHash(normalizedSteps, intent);

  return {
    intent,
    interpretation,
    requiresApproval: policyResult.requiresApproval,
    planHash,
    expiresAt,
    steps: normalizedSteps,
  };
}

function planTaskRequest(request, role, options = {}) {
  if (typeof request !== 'string' || request.trim().length < 4 || request.trim().length > 1000) {
    throw new Error('Request must contain between 4 and 1000 characters');
  }

  const normalizedRequest = request.trim();

  // 1. Read-only: List tasks (ALLOW)
  if (/^(?:please\s+)?(?:list|show|get|view)\s+(?:my\s+)?tasks\b/i.test(normalizedRequest)) {
    return buildValidatedPlan({
      intent: 'LIST_TASKS',
      interpretation: `List tasks in your ${ROLE_LABELS[role] || 'personal'} workspace.`,
      role,
      options,
      steps: [{
        index: 0,
        tool: 'list_tasks',
        summary: 'List personal tasks',
        requiresApproval: false,
        input: { limit: 10 },
      }],
    });
  }

  // 2. Read-only: Project summary (ALLOW)
  if (/^(?:please\s+)?(?:list|show|get|view)\s+(?:my\s+)?projects\b/i.test(normalizedRequest)) {
    return buildValidatedPlan({
      intent: 'READ_PROJECTS',
      interpretation: `Read project summaries in your ${ROLE_LABELS[role] || 'personal'} workspace.`,
      role,
      options,
      steps: [{
        index: 0,
        tool: 'read_project_summary',
        summary: 'Read workspace project summaries',
        requiresApproval: false,
        input: { limit: 10 },
      }],
    });
  }

  // 3. Sensitive: Send email (create & send immediately after approval) or Draft email
  const sendEmailMatch = normalizedRequest.match(
    /^(?:please\s+)?send\s+(?:an?\s+)?(?:email|message|announcement|follow[\s-]?up|status\s+update)\s+to\s+(.+?)\s+(?:about|regarding|subject)\s+(.+)$/i
  );
  if (sendEmailMatch) {
    const to = sendEmailMatch[1].trim();
    const subject = sendEmailMatch[2].trim().slice(0, 200);
    const draft = buildRoleEmailDraft({
      role,
      requestText: normalizedRequest,
      userName: options.userName || '',
      workspaceContext: options.workspaceContext || {},
      to,
      subject,
    });
    return buildValidatedPlan({
      intent: 'SEND_EMAIL',
      interpretation: `Create and send an email to ${draft.recipientEmail} once you approve.`,
      role,
      options,
      steps: [{
        index: 0,
        tool: 'send_email',
        summary: `Send email to ${draft.recipientEmail}: ${draft.subject}`,
        requiresApproval: true,
        input: {
          to: draft.recipientEmail,
          subject: draft.subject,
          body: draft.body,
          category: draft.category,
          contextSummary: draft.contextSummary,
        },
      }],
    });
  }

  const emailMatch = normalizedRequest.match(
    /^(?:please\s+)?(?:draft|write|prepare)\s+(?:an?\s+)?(?:email|announcement|follow[\s-]?up|status\s+update)\s+to\s+(.+?)\s+(?:about|regarding|subject)\s+(.+)$/i
  );
  if (emailMatch) {
    const to = emailMatch[1].trim();
    const subject = emailMatch[2].trim().slice(0, 200);
    const draft = buildRoleEmailDraft({
      role,
      requestText: normalizedRequest,
      userName: options.userName || '',
      workspaceContext: options.workspaceContext || {},
      to,
      subject,
    });
    return buildValidatedPlan({
      intent: 'DRAFT_EMAIL',
      interpretation: `Prepare a role-aware email draft to ${draft.recipientEmail} for your review and approval.`,
      role,
      options,
      steps: [{
        index: 0,
        tool: 'draft_email',
        summary: `Draft email to ${draft.recipientEmail}: ${draft.subject}`,
        requiresApproval: true,
        input: {
          to: draft.recipientEmail,
          subject: draft.subject,
          body: draft.body,
          category: draft.category,
          contextSummary: draft.contextSummary,
        },
      }],
    });
  }

  // 4. Task creation (APPROVAL_REQUIRED)
  const taskMatch = normalizedRequest.match(
    /^(?:please\s+)?(?:create|add|schedule|plan|track)\s+(?:a\s+)?(?:new\s+)?task(?:\s+to)?\s+(.+)$/i
  );
  const reminderMatch = normalizedRequest.match(/^(?:please\s+)?remind\s+me\s+to\s+(.+)$/i);
  const taskTitle = (taskMatch?.[1] || reminderMatch?.[1] || '').trim().replace(/[.!?]+$/, '').slice(0, 200);

  if (!taskTitle) {
    throw new Error('The demo planner can currently plan internal task creation. Start with “Create a task to…”');
  }

  return buildValidatedPlan({
    intent: 'CREATE_TASK',
    interpretation: `Create one task in your ${ROLE_LABELS[role] || 'personal'} workspace.`,
    role,
    options,
    steps: [{
      index: 0,
      tool: 'create_task',
      summary: `Create task: ${taskTitle}`,
      requiresApproval: true,
      input: { title: taskTitle, description: normalizedRequest, priority: 'MEDIUM' },
    }],
  });
}

async function planRequestAsync({ request, role, workspaceContext = {}, aiConfig, fetchImpl, options = {} }) {
  if (typeof request !== 'string' || request.trim().length < 4 || request.trim().length > 1000) {
    throw new Error('Request must contain between 4 and 1000 characters');
  }

  const normalizedRequest = request.trim();
  const { isAiConfigured, planWithAi } = require('./aiPlannerAdapter');

  if (isAiConfigured(aiConfig)) {
    try {
      return await planWithAi({
        request: normalizedRequest,
        role,
        workspaceContext,
        aiConfig,
        fetchImpl,
        options,
      });
    } catch (error) {
      if (error.code === 'POLICY_DENIED' || error.code === 'UNSUPPORTED_AI_REQUEST') {
        throw error;
      }
      console.warn(`AI planner fallback (${error.message})`);
      try {
        const fallbackPlan = planTaskRequest(normalizedRequest, role, { ...options, workspaceContext });
        return {
          ...fallbackPlan,
          plannerSource: 'deterministic_fallback',
          fallbackReason: error.message,
        };
      } catch {
        throw new Error(`AI planner could not process this request (${error.message})`);
      }
    }
  }

  const plan = planTaskRequest(normalizedRequest, role, { ...options, workspaceContext });
  return {
    ...plan,
    plannerSource: 'deterministic',
  };
}

module.exports = { planTaskRequest, planRequestAsync, buildValidatedPlan, computePlanHash, PLAN_TTL_MS };
