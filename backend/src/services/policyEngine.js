const { recordPolicyDecision } = require('../middleware/observability');

const DECISIONS = Object.freeze({
  ALLOW: 'ALLOW',
  APPROVAL_REQUIRED: 'APPROVAL_REQUIRED',
  DENY: 'DENY',
});

const VALID_ROLES = new Set(['STUDENT', 'PROFESSOR', 'PROFESSIONAL']);

/**
 * Declarative tool policy matrix.
 * Centralizes whether a tool can run autonomously (ALLOW),
 * requires explicit human confirmation (APPROVAL_REQUIRED),
 * or is blocked (DENY).
 */
const TOOL_POLICIES = Object.freeze({
  list_tasks: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only access to the authenticated user’s own tasks.',
  },
  read_project_summary: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only access to authorized project summaries.',
  },
  search_documents: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only semantic/text retrieval across the user’s own private documents.',
  },
  answer_question: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only synthesis grounded in the user’s workspace context and uploaded documents.',
  },
  generate_diagram: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only visual Mermaid diagram generation for architecture, workflows, or study mindmaps.',
  },
  generate_image: {
    defaultDecision: DECISIONS.ALLOW,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'LOW',
    reason: 'Read-only AI image generation via NVIDIA NIM (FLUX.1) for illustrations and presentation covers.',
  },
  create_task: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'MEDIUM',
    reason: 'Creating persistent workspace tasks requires human approval.',
  },
  update_task_status: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'MEDIUM',
    reason: 'Modifying task status requires human approval.',
  },
  add_task_checklist: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'MEDIUM',
    reason: 'Adding checklist items to a task requires human approval.',
  },
  draft_email: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'HIGH',
    reason: 'Preparing external communications requires explicit human approval.',
  },
  send_email: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'HIGH',
    reason: 'Creating and sending an external email requires explicit human approval.',
  },
  generate_document: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'MEDIUM',
    reason: 'Generating and saving a downloadable PDF/Markdown document requires human approval.',
  },
  run_multi_agent_mission: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
    risk: 'HIGH',
    reason: 'Orchestrating multiple specialized sub-agents (tasks, PDF report, diagram, email draft) requires explicit human approval.',
  },
  delete_task: {
    defaultDecision: DECISIONS.APPROVAL_REQUIRED,
    allowedRoles: ['STUDENT', 'PROFESSIONAL'],
    risk: 'HIGH',
    reason: 'Deleting a task is destructive and restricted to task owners with approval.',
  },
  delete_all_data: {
    defaultDecision: DECISIONS.DENY,
    allowedRoles: [],
    risk: 'CRITICAL',
    reason: 'Bulk destructive operations are strictly prohibited by security policy.',
  },
  execute_shell: {
    defaultDecision: DECISIONS.DENY,
    allowedRoles: [],
    risk: 'CRITICAL',
    reason: 'Arbitrary shell execution is strictly prohibited by security policy.',
  },
});

/**
 * Evaluates a single tool invocation against the central security policy.
 */
function evaluateToolPolicy({ role, toolName, input = {} }) {
  if (!VALID_ROLES.has(role)) {
    recordPolicyDecision(DECISIONS.DENY);
    return {
      decision: DECISIONS.DENY,
      requiresApproval: false,
      risk: 'HIGH',
      reason: `Unrecognized user role: ${role || 'NONE'}`,
    };
  }

  const policy = TOOL_POLICIES[toolName];
  if (!policy) {
    recordPolicyDecision(DECISIONS.DENY);
    return {
      decision: DECISIONS.DENY,
      requiresApproval: false,
      risk: 'HIGH',
      reason: `Tool "${toolName}" is not allowlisted in the policy engine.`,
    };
  }

  if (policy.defaultDecision === DECISIONS.DENY || !policy.allowedRoles.includes(role)) {
    recordPolicyDecision(DECISIONS.DENY);
    return {
      decision: DECISIONS.DENY,
      requiresApproval: false,
      risk: policy.risk,
      reason: policy.defaultDecision === DECISIONS.DENY
        ? policy.reason
        : `Role "${role}" is not permitted to use tool "${toolName}".`,
    };
  }

  // Guard against overly broad or suspicious inputs on sensitive tools
  if (toolName === 'delete_task' && !input?.taskId && !input?.title) {
    recordPolicyDecision(DECISIONS.DENY);
    return {
      decision: DECISIONS.DENY,
      requiresApproval: false,
      risk: 'HIGH',
      reason: 'Task deletion requires a specific taskId or exact title.',
    };
  }

  recordPolicyDecision(policy.defaultDecision);
  return {
    decision: policy.defaultDecision,
    requiresApproval: policy.defaultDecision === DECISIONS.APPROVAL_REQUIRED,
    risk: policy.risk,
    reason: policy.reason,
  };
}

/**
 * Evaluates all steps in a proposed plan.
 * Returns { allowed, requiresApproval, deniedStep, evaluations }.
 */
function evaluatePlanPolicy(role, steps = []) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return {
      allowed: false,
      requiresApproval: false,
      deniedStep: { reason: 'Plan must contain at least one step.' },
      evaluations: [],
    };
  }

  const evaluations = steps.map((step) => ({
    index: step.index,
    tool: step.tool,
    ...evaluateToolPolicy({ role, toolName: step.tool, input: step.input }),
  }));

  const denied = evaluations.find((ev) => ev.decision === DECISIONS.DENY);
  if (denied) {
    return {
      allowed: false,
      requiresApproval: false,
      deniedStep: denied,
      evaluations,
    };
  }

  const requiresApproval = evaluations.some((ev) => ev.decision === DECISIONS.APPROVAL_REQUIRED);
  return {
    allowed: true,
    requiresApproval,
    deniedStep: null,
    evaluations,
  };
}

module.exports = {
  DECISIONS,
  TOOL_POLICIES,
  evaluateToolPolicy,
  evaluatePlanPolicy,
};
