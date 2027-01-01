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
  if (Array.isArray(val)) {
    return val.map(sortObject);
  }
  if (val === null || typeof val !== 'object') {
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

  // 3.5. Complex Multi-Agent Mission ("Take over..." / "multi-agent" / FR equivalents) (APPROVAL_REQUIRED)
  if (/(?:take\s+over|prends?\s+en\s+charge|multi[-\s]?agent|sous[-\s]?agents?|orchestrate|full\s+mission|mission\s+compl[eè]te|pr[eé]pare\s+tout)/i.test(normalizedRequest)) {
    const emailFound = normalizedRequest.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] || '';
    const excerpts = Array.isArray(options.workspaceContext?.documentExcerpts)
      ? options.workspaceContext.documentExcerpts
      : [];
    const docSources = Array.from(new Set(excerpts.map((d) => d.document_title).filter(Boolean))).slice(0, 4);
    const contextSnippet = excerpts.length > 0
      ? excerpts.slice(0, 2).map((e) => `- **${e.document_title || 'Document'}**: ${String(e.content || '').slice(0, 220)}`).join('\n')
      : '- Grounded in current workspace objectives and DevSecOps best practices.';

    const missionTitle = normalizedRequest.split(/[:.!?]/)[0].trim().slice(0, 100) || 'Autonomous Multi-Agent Mission';
    const emailDraft = emailFound
      ? buildRoleEmailDraft({
        role,
        requestText: normalizedRequest,
        userName: options.userName || '',
        workspaceContext: options.workspaceContext || {},
        to: emailFound,
        subject: `Mission Update: ${missionTitle}`,
      })
      : null;

    return buildValidatedPlan({
      intent: 'RUN_MULTI_AGENT_MISSION',
      interpretation: `Orchestrate 4 specialized sub-agents (Research, Planner, Architect/Writer, Communicator) for "${missionTitle}".`,
      role,
      options,
      steps: [{
        index: 0,
        tool: 'run_multi_agent_mission',
        summary: `Multi-Agent Mission: ${missionTitle}`,
        requiresApproval: true,
        input: {
          missionTitle,
          executiveSummary: `Coordinated 4-sub-agent mission covering RAG analysis, prioritized tasks, PDF deliverable, Mermaid architecture diagram${emailFound ? `, and email draft to ${emailFound}` : ''}.`,
          researchQuery: missionTitle,
          sources: docSources,
          tasks: [
            {
              title: `${missionTitle} — Core architecture & verification`,
              description: normalizedRequest,
              priority: 'HIGH',
              checklist: ['Review key requirements & uploaded docs', 'Validate CI/CD & security gates', 'Run end-to-end verification'],
            },
            {
              title: `${missionTitle} — Deliverables & presentation polish`,
              description: 'Finalize report, diagrams, and demo walkthrough.',
              priority: 'MEDIUM',
              checklist: ['Export PDF summary report', 'Verify Mermaid architecture diagram', 'Rehearse live demo'],
            },
          ],
          document: {
            title: `${missionTitle} — Executive Report`,
            format: 'pdf',
            content: `# ${missionTitle}\n\n## Executive Overview\nPrepared autonomously by the Take Over My Work Multi-Agent Orchestrator.\n\n## Workspace & Document Findings\n${contextSnippet}\n\n## Action Plan\n1. Validate core technical deliverables and security controls.\n2. Verify automated CI/CD, containerization, and live deployment.\n3. Deliver final status update to stakeholders.\n`,
          },
          diagram: {
            title: `${missionTitle} — Workflow Diagram`,
            mermaidCode: 'flowchart LR\n  U["User Mission"] --> O["Supervisor Orchestrator"]\n  O --> R["Research Sub-Agent (ALLOW)"]\n  O --> P["Planner Sub-Agent (APPROVAL)"]\n  O --> A["Architect & Writer Sub-Agent"]\n  O --> C["Communicator Sub-Agent"]',
            explanation: 'Governed multi-agent pipeline separating read-only RAG analysis from human-approved state mutations.',
          },
          ...(emailDraft ? {
            email: {
              to: emailDraft.recipientEmail,
              subject: emailDraft.subject,
              body: emailDraft.body,
              category: emailDraft.category,
            },
          } : {}),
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
