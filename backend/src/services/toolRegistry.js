const ALLOWED_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH']);
const ALLOWED_STATUSES = new Set(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED']);
const { retrieveRelevantChunks } = require('./documentService');
const { buildRoleEmailDraft, deliverEmail } = require('./emailService');
const { executeMultiAgentMission } = require('./multiAgentOrchestrator');
const { config } = require('../config');

const tools = {
  answer_question: {
    purpose: 'Provide a clear, structured answer or summary grounded in the user’s uploaded documents and workspace context.',
    permission: 'documents:read',
    requiresApproval: false,
    async execute({ input = {} }) {
      const answer = typeof input.answer === 'string' ? input.answer.trim() : '';
      if (!answer) {
        throw new Error('Answer text is required');
      }
      const sources = Array.isArray(input.sources)
        ? input.sources.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
        : [];
      return {
        answer: answer.slice(0, 6000),
        sources,
      };
    },
  },
  generate_diagram: {
    purpose: 'Generate a clean Mermaid visual diagram (flowchart, sequenceDiagram, erDiagram, or mindmap) with a concise explanation.',
    permission: 'documents:read',
    requiresApproval: false,
    async execute({ input = {} }) {
      const title = typeof input.title === 'string' && input.title.trim()
        ? input.title.trim().slice(0, 140)
        : 'Workspace Diagram';
      const mermaidCode = typeof input.mermaidCode === 'string'
        ? input.mermaidCode.trim().replace(/^```(?:mermaid)?\s*/i, '').replace(/\s*```$/i, '').trim()
        : '';
      if (!mermaidCode) {
        throw new Error('Mermaid diagram code is required');
      }
      const explanation = typeof input.explanation === 'string'
        ? input.explanation.trim().slice(0, 2000)
        : '';
      return {
        title,
        mermaidCode: mermaidCode.slice(0, 5000),
        explanation,
      };
    },
  },
  generate_image: {
    purpose: 'Generate a custom AI illustration or cover image using NVIDIA NIM (FLUX.1-schnell).',
    permission: 'documents:read',
    requiresApproval: false,
    async execute({ input = {} }) {
      const title = typeof input.title === 'string' && input.title.trim()
        ? input.title.trim().slice(0, 140)
        : 'Generated Image';
      const prompt = typeof input.prompt === 'string' ? input.prompt.trim().slice(0, 1000) : '';
      if (!prompt) {
        throw new Error('Image prompt is required');
      }
      const apiKey = config.nvidiaApiKey || config.aiApiKey;

      if (apiKey) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 35000);
        try {
          const response = await fetch(config.nvidiaImageApiUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            signal: controller.signal,
            body: JSON.stringify({
              prompt,
              width: 1024,
              height: 1024,
              seed: 0,
              steps: 4,
            }),
          });
          if (response.ok) {
            const data = await response.json();
            const b64 = data?.artifacts?.[0]?.base64 || data?.image || data?.data?.[0]?.b64_json;
            if (b64) {
              return {
                title,
                prompt,
                imageDataUrl: b64.startsWith('data:image/') ? b64 : `data:image/jpeg;base64,${b64}`,
                provider: 'NVIDIA NIM · FLUX.1-schnell',
              };
            }
          }
        } catch {
          // Fall through cleanly to resilient image fallback below
        } finally {
          clearTimeout(timer);
        }
      }

      // Resilient fallback so visual generation never fails during live demos
      const encodedPrompt = encodeURIComponent(prompt.slice(0, 400));
      return {
        title,
        prompt,
        imageUrl: `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&nologo=true`,
        provider: 'NVIDIA NIM Planner · Pollinations Image Fallback',
      };
    },
  },
  search_documents: {
    purpose: 'Search and retrieve relevant excerpts from the user’s uploaded private documents.',
    permission: 'documents:read',
    requiresApproval: false,
    async execute({ userId, input = {} }) {
      const queryText = typeof input.query === 'string' ? input.query.trim() : '';
      const limit = Math.min(Math.max(Number(input.limit) || 4, 1), 8);
      const chunks = await retrieveRelevantChunks({ userId, queryText, limit });
      return {
        count: chunks.length,
        excerpts: chunks.map((c) => ({
          documentTitle: c.document_title,
          chunkIndex: c.chunk_index,
          content: c.content,
        })),
      };
    },
  },
  list_tasks: {
    purpose: 'List personal tasks for the authenticated user.',
    permission: 'tasks:read',
    requiresApproval: false,
    async execute({ client, userId, input = {} }) {
      const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 25);
      const status = input.status && ALLOWED_STATUSES.has(input.status) ? input.status : null;

      const params = [userId];
      let whereClause = 'WHERE user_id = $1';
      if (status) {
        params.push(status);
        whereClause += ` AND status = $${params.length}`;
      }
      params.push(limit);

      const result = await client.query(
        `SELECT id, title, description, priority, status, due_date, checklist, created_at
         FROM tasks ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${params.length}`,
        params
      );
      return { count: result.rows.length, tasks: result.rows };
    },
  },

  read_project_summary: {
    purpose: 'Read summaries of projects owned by the user (or supervised projects for PROFESSOR).',
    permission: 'projects:read',
    requiresApproval: false,
    async execute({ client, userId, role, input = {} }) {
      const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 20);
      if (role === 'PROFESSOR') {
        const result = await client.query(
          `SELECT p.id, p.name, p.environment, p.status, p.quality_score, u.full_name AS owner_name
           FROM projects p
           JOIN users u ON u.id = p.owner_id
           ORDER BY p.created_at DESC
           LIMIT $1`,
          [limit]
        );
        return { count: result.rows.length, projects: result.rows };
      }

      const result = await client.query(
        `SELECT id, name, environment, status, quality_score, created_at
         FROM projects
         WHERE owner_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [userId, limit]
      );
      return { count: result.rows.length, projects: result.rows };
    },
  },

  create_task: {
    purpose: 'Create a task in the authenticated user’s workspace.',
    permission: 'tasks:create',
    requiresApproval: true,
    async execute({ client, userId, executionId, input }) {
      if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200) {
        throw new Error('Task title must contain between 1 and 200 characters');
      }

      const priority = ALLOWED_PRIORITIES.has(input.priority) ? input.priority : 'MEDIUM';
      const rawChecklist = Array.isArray(input.checklist) ? input.checklist : [];
      const checklist = rawChecklist
        .map((item) => (typeof item === 'string' ? item : item?.text))
        .map((text) => (typeof text === 'string' ? text.trim() : ''))
        .filter((text) => text.length > 0 && text.length <= 200)
        .slice(0, 15)
        .map((text, idx) => ({
          id: `chk-${Date.now()}-${idx}`,
          text,
          done: false,
        }));

      const result = await client.query(
        `INSERT INTO tasks (user_id, source_execution_id, title, description, priority, checklist)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (source_execution_id) DO NOTHING
         RETURNING id, title, description, priority, status, due_date, checklist, created_at`,
        [userId, executionId, input.title.trim(), input.description || '', priority, JSON.stringify(checklist)]
      );

      if (result.rows[0]) return result.rows[0];

      const existing = await client.query(
        `SELECT id, title, description, priority, status, due_date, checklist, created_at
         FROM tasks WHERE source_execution_id = $1 AND user_id = $2`,
        [executionId, userId]
      );
      if (!existing.rows[0]) throw new Error('Task creation could not be verified');
      return existing.rows[0];
    },
  },

  update_task_status: {
    purpose: 'Update the status of an existing task owned by the user.',
    permission: 'tasks:update',
    requiresApproval: true,
    async execute({ client, userId, input }) {
      if (!input?.taskId || !ALLOWED_STATUSES.has(input.status)) {
        throw new Error('Valid taskId and status (PENDING, IN_PROGRESS, COMPLETED, FAILED) are required');
      }

      const result = await client.query(
        `UPDATE tasks
         SET status = $1,
             completed_at = CASE WHEN $1 = 'COMPLETED' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id::text = $2 AND user_id = $3
         RETURNING id, title, status, priority, completed_at, updated_at`,
        [input.status, String(input.taskId), userId]
      );

      if (!result.rows[0]) {
        throw new Error('Task not found or not owned by the current user');
      }
      return result.rows[0];
    },
  },

  add_task_checklist: {
    purpose: 'Append checklist items to an existing task owned by the user.',
    permission: 'tasks:update',
    requiresApproval: true,
    async execute({ client, userId, input }) {
      if (!input?.taskId || !Array.isArray(input.items) || input.items.length === 0 || input.items.length > 15) {
        throw new Error('Valid taskId and 1 to 15 checklist items are required');
      }

      const taskRes = await client.query(
        `SELECT id, checklist FROM tasks WHERE id::text = $1 AND user_id = $2`,
        [String(input.taskId), userId]
      );
      if (!taskRes.rows[0]) {
        throw new Error('Task not found or not owned by the current user');
      }

      const existingChecklist = Array.isArray(taskRes.rows[0].checklist) ? taskRes.rows[0].checklist : [];
      const newItems = input.items
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((text) => text.length > 0 && text.length <= 200)
        .map((text, idx) => ({
          id: `chk-${Date.now()}-${idx}`,
          text,
          done: false,
        }));

      if (newItems.length === 0) {
        throw new Error('Checklist items must be non-empty strings');
      }

      const merged = [...existingChecklist, ...newItems].slice(0, 50);
      const updated = await client.query(
        `UPDATE tasks SET checklist = $1::jsonb, updated_at = NOW()
         WHERE id = $2 AND user_id = $3
         RETURNING id, title, checklist, updated_at`,
        [JSON.stringify(merged), taskRes.rows[0].id, userId]
      );
      return updated.rows[0];
    },
  },

  draft_email: {
    purpose: 'Prepare and save a structured email draft for human review (never sent automatically).',
    permission: 'email:draft',
    requiresApproval: true,
    async execute({ client, userId, role, executionId, input = {} }) {
      const to = typeof input?.to === 'string' ? input.to.trim() : '';
      const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
      const body = typeof input?.body === 'string' ? input.body.trim() : '';
      if (!to || !subject || !body) {
        throw new Error('Email draft requires recipient (to), subject, and body');
      }

      const normalizedDraft = buildRoleEmailDraft({
        role,
        to,
        subject,
        body,
        category: typeof input?.category === 'string' ? input.category : '',
      });
      const contextSummary =
        input?.contextSummary && typeof input.contextSummary === 'object'
          ? input.contextSummary
          : normalizedDraft.contextSummary;

      let savedDraft = null;
      if (client && userId && executionId) {
        const inserted = await client.query(
          `INSERT INTO email_drafts (
             user_id, source_execution_id, role, category, recipient_email, subject, body, context_summary, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'DRAFT')
           ON CONFLICT (source_execution_id) DO NOTHING
           RETURNING id, category, recipient_email, subject, body, context_summary, status, created_at`,
          [
            userId,
            executionId,
            normalizedDraft.role,
            normalizedDraft.category,
            normalizedDraft.recipientEmail,
            normalizedDraft.subject,
            normalizedDraft.body,
            JSON.stringify(contextSummary),
          ]
        );
        savedDraft = inserted.rows[0] || null;
        if (!savedDraft) {
          const existing = await client.query(
            `SELECT id, category, recipient_email, subject, body, context_summary, status, created_at
             FROM email_drafts
             WHERE source_execution_id = $1 AND user_id = $2`,
            [executionId, userId]
          );
          savedDraft = existing.rows[0] || null;
        }
      }

      return {
        status: 'DRAFT_READY',
        draftId: savedDraft?.id || null,
        category: savedDraft?.category || normalizedDraft.category,
        to: savedDraft?.recipient_email || normalizedDraft.recipientEmail,
        subject: savedDraft?.subject || normalizedDraft.subject,
        body: savedDraft?.body || normalizedDraft.body,
        contextSummary: savedDraft?.context_summary || contextSummary,
        generatedAt: savedDraft?.created_at || new Date().toISOString(),
      };
    },
  },

  send_email: {
    purpose: 'Create an email draft and send it immediately via configured email provider (Gmail/SMTP/Webhook/Sandbox) after human approval.',
    permission: 'email:send',
    requiresApproval: true,
    async execute({ client, userId, role, senderEmail, executionId, input = {} }) {
      const to = typeof input?.to === 'string' ? input.to.trim() : '';
      const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
      const body = typeof input?.body === 'string' ? input.body.trim() : '';
      if (!to || !subject || !body) {
        throw new Error('Sending an email requires recipient (to), subject, and body');
      }

      const normalizedDraft = buildRoleEmailDraft({
        role,
        to,
        subject,
        body,
        category: typeof input?.category === 'string' ? input.category : '',
      });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedDraft.recipientEmail)) {
        throw new Error('Valid recipient email address is required before sending');
      }

      const contextSummary =
        input?.contextSummary && typeof input.contextSummary === 'object'
          ? input.contextSummary
          : normalizedDraft.contextSummary;

      let savedDraft = {
        id: null,
        recipient_email: normalizedDraft.recipientEmail,
        subject: normalizedDraft.subject,
        body: normalizedDraft.body,
        category: normalizedDraft.category,
        context_summary: contextSummary,
      };

      if (client && userId && executionId) {
        const inserted = await client.query(
          `INSERT INTO email_drafts (
             user_id, source_execution_id, role, category, recipient_email, subject, body, context_summary, status, delivery_mode
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'DRAFT', $9)
           ON CONFLICT (source_execution_id) DO NOTHING
           RETURNING id, category, recipient_email, subject, body, context_summary, status, created_at`,
          [
            userId,
            executionId,
            normalizedDraft.role,
            normalizedDraft.category,
            normalizedDraft.recipientEmail,
            normalizedDraft.subject,
            normalizedDraft.body,
            JSON.stringify(contextSummary),
            config.emailDeliveryMode.toUpperCase(),
          ]
        );
        if (inserted.rows[0]) {
          savedDraft = inserted.rows[0];
        } else {
          const existing = await client.query(
            `SELECT id, category, recipient_email, subject, body, context_summary, status, delivery_mode, provider_message_id, sent_at
             FROM email_drafts
             WHERE source_execution_id = $1 AND user_id = $2`,
            [executionId, userId]
          );
          if (existing.rows[0]) {
            savedDraft = existing.rows[0];
            if (savedDraft.status === 'SENT') {
              return {
                status: 'SENT',
                draftId: savedDraft.id,
                category: savedDraft.category,
                to: savedDraft.recipient_email,
                subject: savedDraft.subject,
                body: savedDraft.body,
                deliveryMode: savedDraft.delivery_mode,
                providerMessageId: savedDraft.provider_message_id,
                sentAt: savedDraft.sent_at,
                contextSummary: savedDraft.context_summary,
              };
            }
          }
        }
      }

      const deliveryResult = await deliverEmail({
        draft: savedDraft,
        sender: { email: senderEmail },
        userId,
        dbClient: client,
        emailConfig: config,
      });

      if (client && savedDraft.id) {
        await client.query(
          `UPDATE email_drafts
           SET status = 'SENT',
               delivery_mode = $1,
               provider_message_id = $2,
               error_message = NULL,
               approved_at = NOW(),
               sent_at = $3,
               updated_at = NOW()
           WHERE id = $4`,
          [deliveryResult.deliveryMode, deliveryResult.providerMessageId, deliveryResult.sentAt, savedDraft.id]
        );
        await client.query(
          `INSERT INTO audit_events (user_id, execution_id, event_type, summary, metadata)
           VALUES ($1, $2, 'EMAIL_SENT', $3, $4)`,
          [
            userId,
            executionId,
            `Agent created and sent email to ${savedDraft.recipient_email}: ${savedDraft.subject}`,
            JSON.stringify({
              draftId: savedDraft.id,
              deliveryMode: deliveryResult.deliveryMode,
              providerMessageId: deliveryResult.providerMessageId,
            }),
          ]
        );
      }

      return {
        status: 'SENT',
        draftId: savedDraft.id,
        category: savedDraft.category,
        to: savedDraft.recipient_email,
        subject: savedDraft.subject,
        body: savedDraft.body,
        deliveryMode: deliveryResult.deliveryMode,
        providerMessageId: deliveryResult.providerMessageId,
        sentAt: deliveryResult.sentAt,
        contextSummary: savedDraft.context_summary,
      };
    },
  },

  generate_document: {
    purpose: 'Generate a downloadable PDF or Markdown document (TD, TP, exam, answer key, study guide, or report).',
    permission: 'documents:generate',
    requiresApproval: true,
    async execute({ client, userId, executionId, input = {} }) {
      const title = typeof input.title === 'string' ? input.title.trim().slice(0, 255) : '';
      const content = typeof input.content === 'string' ? input.content.trim().slice(0, 30000) : '';
      const format = input.format === 'md' ? 'md' : 'pdf';

      if (!title || !content) {
        throw new Error('Document generation requires a non-empty title and content');
      }

      const result = await client.query(
        `INSERT INTO generated_artifacts (user_id, execution_id, title, format, content_markdown)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, format, created_at`,
        [userId, executionId, title, format, content]
      );
      const artifact = result.rows[0];
      return {
        artifactId: artifact.id,
        title: artifact.title,
        format: artifact.format,
        downloadUrl: `/api/agent/artifacts/${artifact.id}/download`,
        preview: content.slice(0, 500),
        createdAt: artifact.created_at,
      };
    },
  },

  run_multi_agent_mission: {
    purpose: 'Orchestrate 4 specialized sub-agents (Research, Planner, Architect/Writer, Communicator) to complete a complex multi-deliverable mission in one governed workflow.',
    permission: 'mission:orchestrate',
    requiresApproval: true,
    async execute({ client, userId, role, executionId, input = {} }) {
      return executeMultiAgentMission({ client, userId, role, executionId, input });
    },
  },

  delete_task: {
    purpose: 'Delete a specific task owned by the user.',
    permission: 'tasks:delete',
    requiresApproval: true,
    async execute({ client, userId, input }) {
      if (!input?.taskId) {
        throw new Error('Valid taskId is required to delete a task');
      }
      const result = await client.query(
        `DELETE FROM tasks WHERE id::text = $1 AND user_id = $2 RETURNING id, title`,
        [String(input.taskId), userId]
      );
      if (!result.rows[0]) {
        throw new Error('Task not found or not owned by the current user');
      }
      return { deleted: true, task: result.rows[0] };
    },
  },
};

function getTool(name) {
  return tools[name] || null;
}

function listRegisteredTools() {
  return Object.entries(tools).map(([name, def]) => ({
    name,
    purpose: def.purpose,
    permission: def.permission,
    requiresApproval: def.requiresApproval,
  }));
}

module.exports = { getTool, listRegisteredTools };
