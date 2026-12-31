const { retrieveRelevantChunks } = require('./documentService');
const { buildRoleEmailDraft } = require('./emailService');
const { config } = require('../config');

const ALLOWED_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH']);

const SUB_AGENT_REGISTRY = Object.freeze([
  {
    id: 'researcher',
    name: 'Research Sub-Agent',
    role: 'RAG Context & Knowledge Analyst',
    permission: 'documents:read',
    policy: 'ALLOW',
  },
  {
    id: 'planner',
    name: 'Planner Sub-Agent',
    role: 'Task & Checklist Architect',
    permission: 'tasks:write',
    policy: 'APPROVAL_REQUIRED',
  },
  {
    id: 'architect',
    name: 'Architect & Writer Sub-Agent',
    role: 'Deliverables & Diagram Specialist',
    permission: 'documents:generate',
    policy: 'APPROVAL_REQUIRED',
  },
  {
    id: 'communicator',
    name: 'Communicator Sub-Agent',
    role: 'Stakeholder Email Specialist',
    permission: 'email:draft',
    policy: 'APPROVAL_REQUIRED',
  },
]);

function normalizeChecklist(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, idx) => {
      const text = typeof item === 'string' ? item.trim() : String(item?.text || '').trim();
      return text ? { id: `step-${idx + 1}`, text: text.slice(0, 200), done: false } : null;
    })
    .filter(Boolean)
    .slice(0, 8);
}

async function runResearchSubAgent({ userId, queryText, providedSources = [] }) {
  const started = Date.now();
  const sources = new Set(
    Array.isArray(providedSources)
      ? providedSources.map((s) => String(s).trim()).filter(Boolean)
      : []
  );
  let excerptCount = 0;

  if (userId && queryText) {
    try {
      const chunks = await retrieveRelevantChunks({ userId, queryText, limit: 4 });
      excerptCount = chunks.length;
      for (const c of chunks) {
        if (c.document_title) sources.add(c.document_title);
      }
    } catch {
      // Keep running even if RAG query returns empty
    }
  }

  const sourceList = Array.from(sources).slice(0, 6);
  return {
    trace: {
      ...SUB_AGENT_REGISTRY[0],
      status: 'COMPLETED',
      durationMs: Math.max(1, Date.now() - started),
      summary: sourceList.length > 0
        ? `Analyzed ${excerptCount || sourceList.length} excerpt(s) from ${sourceList.join(', ')}.`
        : 'Synthesized workspace context and mission objective.',
    },
    sources: sourceList,
  };
}

async function runPlannerSubAgent({ client, userId, executionId, tasksInput = [] }) {
  const started = Date.now();
  const rawTasks = Array.isArray(tasksInput) ? tasksInput.slice(0, 5) : [];
  const createdTasks = [];

  for (let i = 0; i < rawTasks.length; i += 1) {
    const item = rawTasks[i];
    const title = typeof item?.title === 'string' ? item.title.trim().slice(0, 200) : '';
    if (!title) continue;
    const description = typeof item?.description === 'string' ? item.description.trim().slice(0, 2000) : '';
    const priority = ALLOWED_PRIORITIES.has(String(item?.priority || '').toUpperCase())
      ? String(item.priority).toUpperCase()
      : 'MEDIUM';
    const checklist = normalizeChecklist(item?.checklist);

    if (client && userId) {
      // Only link the first task to source_execution_id because tasks.source_execution_id is UNIQUE
      const linkedExecutionId = i === 0 ? executionId : null;
      const inserted = await client.query(
        `INSERT INTO tasks (user_id, source_execution_id, title, description, priority, status, checklist)
         VALUES ($1, $2, $3, $4, $5, 'PENDING', $6::jsonb)
         ON CONFLICT (source_execution_id) DO NOTHING
         RETURNING id, title, priority, status, checklist`,
        [userId, linkedExecutionId, title, description, priority, JSON.stringify(checklist)]
      );
      if (inserted.rows[0]) {
        createdTasks.push({
          id: inserted.rows[0].id,
          title: inserted.rows[0].title,
          priority: inserted.rows[0].priority,
          status: inserted.rows[0].status,
          checklistCount: checklist.length,
        });
      }
    } else {
      createdTasks.push({
        id: `preview-task-${i + 1}`,
        title,
        priority,
        status: 'PENDING',
        checklistCount: checklist.length,
      });
    }
  }

  return {
    trace: {
      ...SUB_AGENT_REGISTRY[1],
      status: createdTasks.length > 0 ? 'COMPLETED' : 'SKIPPED',
      durationMs: Math.max(1, Date.now() - started),
      summary: createdTasks.length > 0
        ? `Created ${createdTasks.length} prioritized task(s) with actionable checklists.`
        : 'No new tasks requested for this mission.',
    },
    tasks: createdTasks,
  };
}

async function runArchitectSubAgent({ client, userId, executionId, documentInput, diagramInput }) {
  const started = Date.now();
  let artifact = null;
  let diagram = null;

  const docTitle = typeof documentInput?.title === 'string' ? documentInput.title.trim().slice(0, 255) : '';
  const docContent = typeof documentInput?.content === 'string' ? documentInput.content.trim().slice(0, 30000) : '';
  const docFormat = documentInput?.format === 'md' ? 'md' : 'pdf';

  if (docTitle && docContent) {
    if (client && userId) {
      const res = await client.query(
        `INSERT INTO generated_artifacts (user_id, execution_id, title, format, content_markdown)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, format, created_at`,
        [userId, executionId, docTitle, docFormat, docContent]
      );
      const row = res.rows[0];
      artifact = {
        artifactId: row.id,
        title: row.title,
        format: row.format,
        downloadUrl: `/api/agent/artifacts/${row.id}/download`,
        preview: docContent.slice(0, 400),
      };
    } else {
      artifact = {
        artifactId: 'preview-artifact',
        title: docTitle,
        format: docFormat,
        downloadUrl: '/api/agent/artifacts/preview-artifact/download',
        preview: docContent.slice(0, 400),
      };
    }
  }

  const mermaidCode = typeof diagramInput?.mermaidCode === 'string'
    ? diagramInput.mermaidCode.trim().replace(/^```(?:mermaid)?\s*/i, '').replace(/\s*```$/i, '').trim()
    : '';
  if (mermaidCode) {
    diagram = {
      title: typeof diagramInput?.title === 'string' && diagramInput.title.trim()
        ? diagramInput.title.trim().slice(0, 140)
        : 'Mission Architecture Diagram',
      mermaidCode: mermaidCode.slice(0, 5000),
      explanation: typeof diagramInput?.explanation === 'string'
        ? diagramInput.explanation.trim().slice(0, 1500)
        : '',
    };
  }

  const deliverables = [artifact ? `${docFormat.toUpperCase()} report` : null, diagram ? 'Mermaid diagram' : null].filter(Boolean);
  return {
    trace: {
      ...SUB_AGENT_REGISTRY[2],
      status: deliverables.length > 0 ? 'COMPLETED' : 'SKIPPED',
      durationMs: Math.max(1, Date.now() - started),
      summary: deliverables.length > 0
        ? `Generated ${deliverables.join(' + ')}.`
        : 'No document or diagram requested.',
    },
    artifact,
    diagram,
  };
}

async function runCommunicatorSubAgent({ client, userId, role, executionId, emailInput }) {
  const started = Date.now();
  const to = typeof emailInput?.to === 'string' ? emailInput.to.trim() : '';
  const subject = typeof emailInput?.subject === 'string' ? emailInput.subject.trim() : '';
  const body = typeof emailInput?.body === 'string' ? emailInput.body.trim() : '';

  if (!to || !subject || !body) {
    return {
      trace: {
        ...SUB_AGENT_REGISTRY[3],
        status: 'SKIPPED',
        durationMs: Math.max(1, Date.now() - started),
        summary: 'No outbound email requested for this mission.',
      },
      emailDraft: null,
    };
  }

  const normalized = buildRoleEmailDraft({
    role,
    to,
    subject,
    body,
    category: typeof emailInput?.category === 'string' ? emailInput.category : '',
  });

  let savedDraft = {
    id: null,
    recipient_email: normalized.recipientEmail,
    subject: normalized.subject,
    body: normalized.body,
    category: normalized.category,
  };

  if (client && userId && executionId) {
    const inserted = await client.query(
      `INSERT INTO email_drafts (
         user_id, source_execution_id, role, category, recipient_email, subject, body, context_summary, status, delivery_mode
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'DRAFT', $9)
       ON CONFLICT (source_execution_id) DO NOTHING
       RETURNING id, category, recipient_email, subject, body`,
      [
        userId,
        executionId,
        normalized.role,
        normalized.category,
        normalized.recipientEmail,
        normalized.subject,
        normalized.body,
        JSON.stringify(normalized.contextSummary || {}),
        config.emailDeliveryMode.toUpperCase(),
      ]
    );
    if (inserted.rows[0]) {
      savedDraft = inserted.rows[0];
    }
  }

  return {
    trace: {
      ...SUB_AGENT_REGISTRY[3],
      status: 'COMPLETED',
      durationMs: Math.max(1, Date.now() - started),
      summary: `Prepared email draft to ${savedDraft.recipient_email} (“${savedDraft.subject}”).`,
    },
    emailDraft: {
      status: 'DRAFT_READY',
      draftId: savedDraft.id,
      to: savedDraft.recipient_email,
      subject: savedDraft.subject,
      body: savedDraft.body,
      category: savedDraft.category,
    },
  };
}

async function executeMultiAgentMission({ client, userId, role, executionId, input = {} }) {
  const missionTitle = typeof input.missionTitle === 'string' && input.missionTitle.trim()
    ? input.missionTitle.trim().slice(0, 180)
    : 'Autonomous Multi-Agent Mission';
  const executiveSummary = typeof input.executiveSummary === 'string'
    ? input.executiveSummary.trim().slice(0, 3000)
    : '';

  const research = await runResearchSubAgent({
    userId,
    queryText: input.researchQuery || missionTitle,
    providedSources: input.sources,
  });

  const planner = await runPlannerSubAgent({
    client,
    userId,
    executionId,
    tasksInput: input.tasks,
  });

  const architect = await runArchitectSubAgent({
    client,
    userId,
    executionId,
    documentInput: input.document,
    diagramInput: input.diagram,
  });

  const communicator = await runCommunicatorSubAgent({
    client,
    userId,
    role,
    executionId,
    emailInput: input.email,
  });

  const subAgents = [research.trace, planner.trace, architect.trace, communicator.trace];

  if (client && userId && executionId) {
    await client.query(
      `INSERT INTO audit_events (user_id, execution_id, event_type, summary, metadata)
       VALUES ($1, $2, 'MULTI_AGENT_MISSION_COMPLETED', $3, $4)`,
      [
        userId,
        executionId,
        `Multi-agent mission "${missionTitle}" executed (${planner.tasks.length} tasks, ${architect.artifact ? '1 report' : '0 reports'}, ${communicator.emailDraft ? '1 email draft' : '0 emails'})`,
        JSON.stringify({ subAgents: subAgents.map((a) => ({ id: a.id, status: a.status, durationMs: a.durationMs })) }),
      ]
    );
  }

  return {
    multiAgent: true,
    missionTitle,
    executiveSummary,
    subAgents,
    sources: research.sources,
    tasks: planner.tasks,
    artifact: architect.artifact,
    diagram: architect.diagram,
    emailDraft: communicator.emailDraft,
  };
}

module.exports = {
  SUB_AGENT_REGISTRY,
  executeMultiAgentMission,
};
