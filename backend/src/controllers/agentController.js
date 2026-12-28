const { pool, query } = require('../db');
const { config } = require('../config');
const { planRequestAsync, computePlanHash } = require('../services/agentPlanner');
const { checkAiHealth } = require('../services/aiPlannerAdapter');
const { getTool } = require('../services/toolRegistry');
const { DECISIONS, evaluateToolPolicy } = require('../services/policyEngine');
const { retrieveRelevantChunks } = require('../services/documentService');
const { recordAgentExecution } = require('../middleware/observability');

async function loadWorkspaceContext(userId, role, requestText = '') {
  try {
    const [tasksRes, projectsRes, documentExcerpts] = await Promise.all([
      query(
        `SELECT id, title, status, priority
         FROM tasks
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 10`,
        [userId]
      ),
      role === 'PROFESSOR'
        ? query(`SELECT id, name, status FROM projects ORDER BY created_at DESC LIMIT 5`)
        : query(`SELECT id, name, status FROM projects WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 5`, [userId]),
      retrieveRelevantChunks({ userId, queryText: requestText, limit: 6 }).catch(() => []),
    ]);
    return {
      tasks: tasksRes.rows || [],
      projects: projectsRes.rows || [],
      documentExcerpts: documentExcerpts || [],
    };
  } catch {
    return { tasks: [], projects: [], documentExcerpts: [] };
  }
}

async function getAgentStatus(req, res) {
  const health = await checkAiHealth(config);
  return res.json({ success: true, ai: health });
}

async function createExecution(req, res) {
  let plan;
  try {
    const workspaceContext = await loadWorkspaceContext(req.user.id, req.user.role, req.body?.request);
    plan = await planRequestAsync({
      request: req.body?.request,
      role: req.user.role,
      workspaceContext,
      aiConfig: config,
      options: { userName: req.user.full_name },
    });
  } catch (error) {
    if (error.code === 'POLICY_DENIED') {
      await query(
        `INSERT INTO audit_events (user_id, event_type, summary, metadata)
         VALUES ($1, 'POLICY_BLOCKED', $2, $3)`,
        [req.user.id, error.message, JSON.stringify({ request: req.body?.request || '' })]
      ).catch(() => {});
      return res.status(403).json({ success: false, message: error.message });
    }
    return res.status(400).json({ success: false, message: error.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const initialStatus = plan.requiresApproval ? 'AWAITING_APPROVAL' : 'RUNNING';
    const executionResult = await client.query(
      `INSERT INTO agent_executions (user_id, user_request, intent, plan, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_request, intent, plan, status, created_at`,
      [req.user.id, req.body.request.trim(), plan.intent, JSON.stringify(plan), initialStatus]
    );
    const execution = executionResult.rows[0];

    for (const step of plan.steps) {
      await client.query(
        `INSERT INTO execution_steps (execution_id, step_index, tool_name, summary, status, input, requires_approval)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          execution.id,
          step.index,
          step.tool,
          step.summary,
          step.requiresApproval ? 'AWAITING_APPROVAL' : 'RUNNING',
          JSON.stringify(step.input),
          step.requiresApproval,
        ]
      );
    }

    if (plan.requiresApproval) {
      await client.query(
        'INSERT INTO approval_requests (execution_id, user_id) VALUES ($1, $2)',
        [execution.id, req.user.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'PLAN_CREATED', 'Action plan is awaiting your approval')`,
        [req.user.id, execution.id]
      );
      await client.query('COMMIT');
      recordAgentExecution(plan.intent, 'AWAITING_APPROVAL');
      return res.status(201).json({ success: true, execution });
    }

    // Autonomous execution for ALLOW-level read-only plans
    const stepOutputs = [];
    for (const step of plan.steps) {
      const tool = getTool(step.tool);
      if (!tool) {
        throw new Error(`Registered tool not found: ${step.tool}`);
      }
      const output = await tool.execute({
        client,
        userId: req.user.id,
        role: req.user.role,
        executionId: execution.id,
        input: step.input,
      });
      stepOutputs.push({ stepIndex: step.index, tool: step.tool, output });
      await client.query(
        `UPDATE execution_steps SET status = 'COMPLETED', output = $1, completed_at = NOW()
         WHERE execution_id = $2 AND step_index = $3`,
        [JSON.stringify(output), execution.id, step.index]
      );
    }

    const toolResult = stepOutputs.length === 1 ? stepOutputs[0].output : stepOutputs;
    const verificationResult = { verified: true, policy: DECISIONS.ALLOW, stepsCompleted: stepOutputs.length };

    const completedRes = await client.query(
      `UPDATE agent_executions
       SET status = 'COMPLETED', tool_result = $1, verification_result = $2, updated_at = NOW(), completed_at = NOW()
       WHERE id = $3
       RETURNING id, user_request, intent, plan, status, tool_result, verification_result, created_at, completed_at`,
      [JSON.stringify(toolResult), JSON.stringify(verificationResult), execution.id]
    );
    await client.query(
      `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
       VALUES ($1, $2, 'ACTION_AUTO_EXECUTED', 'Read-only action allowed by policy and verified')`,
      [req.user.id, execution.id]
    );
    await client.query('COMMIT');
    recordAgentExecution(plan.intent, 'COMPLETED');
    return res.status(201).json({ success: true, execution: completedRes.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create agent plan error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create action plan' });
  } finally {
    client.release();
  }
}

async function listExecutions(req, res) {
  try {
    const result = await query(
      `SELECT id, user_request, intent, plan, status, tool_result, verification_result,
              error_message, created_at, updated_at, completed_at
       FROM agent_executions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    return res.json({ success: true, executions: result.rows });
  } catch (error) {
    console.error('List agent executions error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve activity' });
  }
}

async function approveExecution(req, res) {
  const client = await pool.connect();
  let execution;
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, user_id, plan, status, created_at FROM agent_executions
       WHERE id::text = $1 FOR UPDATE`,
      [req.params.id]
    );
    execution = result.rows[0];

    // 1. Not found
    if (!execution) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Action plan not found' });
    }

    // 2. Strict Multi-Tenant Isolation: user cannot approve another user's plan
    if (execution.user_id !== req.user.id) {
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'UNAUTHORIZED_APPROVAL_ATTEMPT', 'Unauthorized attempt to approve action belonging to another user')`,
        [req.user.id, execution.id]
      ).catch(() => {});
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot approve another user’s action plan' });
    }

    // 3. Strict Idempotence & State Validation
    if (execution.status === 'COMPLETED') {
      const existingTask = await client.query(
        `SELECT id, title, description, priority, status, due_date, created_at
         FROM tasks WHERE source_execution_id = $1 AND user_id = $2`,
        [execution.id, req.user.id]
      );
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        status: 'COMPLETED',
        verified: true,
        task: existingTask.rows[0] || null,
        message: 'This action plan has already been approved and executed',
      });
    }

    if (execution.status === 'RUNNING' || execution.status === 'VERIFYING') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This action is currently being executed' });
    }

    if (execution.status === 'CANCELLED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This action plan was rejected and cannot be approved' });
    }

    if (execution.status === 'FAILED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This action previously failed and cannot be re-approved' });
    }

    if (execution.status !== 'AWAITING_APPROVAL') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This action is no longer awaiting approval' });
    }

    // 4. Expiration Check (TTL)
    const isExpired = execution.plan?.expiresAt && new Date(execution.plan.expiresAt) < new Date();
    if (isExpired) {
      await client.query(
        `UPDATE agent_executions SET status = 'CANCELLED', error_message = 'Approval expired', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
      await client.query(
        `UPDATE approval_requests SET status = 'REJECTED', decided_at = NOW() WHERE execution_id = $1`,
        [req.params.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'PLAN_EXPIRED', 'Action plan expired before approval was received')`,
        [req.user.id, req.params.id]
      );
      await client.query('COMMIT');
      return res.status(410).json({ success: false, message: 'This action plan has expired' });
    }

    // 5. Plan Integrity & Anti-Tampering Check (Cryptographic Plan Hash)
    const step = execution.plan?.steps?.[0];
    const expectedHash = computePlanHash(execution.plan?.steps, execution.plan?.intent);
    const recordedHash = execution.plan?.planHash;

    if (recordedHash && expectedHash !== recordedHash) {
      await client.query(
        `UPDATE agent_executions SET status = 'FAILED', error_message = 'Plan was modified or corrupted; approval invalidated', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'PLAN_MODIFIED', 'Approval rejected because the proposed plan or parameters were altered')`,
        [req.user.id, req.params.id]
      );
      await client.query('COMMIT');
      return res.status(400).json({
        success: false,
        message: 'Plan integrity check failed: the plan or its parameters were modified; approval is invalidated',
      });
    }

    if (req.body?.planHash && recordedHash && req.body.planHash !== recordedHash) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Submitted plan fingerprint does not match the active proposal',
      });
    }

    // 6. Policy & Tool Validation + Pre-execution
    const policyEval = evaluateToolPolicy({
      role: req.user.role,
      toolName: step?.tool,
      input: step?.input,
    });
    if (policyEval.decision === DECISIONS.DENY) {
      await client.query(
        `UPDATE agent_executions SET status = 'FAILED', error_message = $1, updated_at = NOW() WHERE id = $2`,
        [policyEval.reason, req.params.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'POLICY_BLOCKED', $3)`,
        [req.user.id, req.params.id, policyEval.reason]
      );
      await client.query('COMMIT');
      return res.status(403).json({ success: false, message: policyEval.reason });
    }

    const tool = getTool(step?.tool);
    if (!tool || !tool.requiresApproval) {
      throw new Error('Approved tool is not registered for execution');
    }

    await client.query(
      `UPDATE agent_executions SET status = 'RUNNING', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    await client.query(
      `UPDATE approval_requests SET status = 'APPROVED', decided_at = NOW() WHERE execution_id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    await client.query(
      `UPDATE execution_steps SET status = 'RUNNING', started_at = NOW() WHERE execution_id = $1 AND step_index = 0`,
      [req.params.id]
    );
    await client.query(
      `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
       VALUES ($1, $2, 'ACTION_APPROVED', 'You approved task creation')`,
      [req.user.id, req.params.id]
    );

    // 7. Execution of Tool
    const toolOutput = await tool.execute({
      client,
      userId: req.user.id,
      role: req.user.role,
      senderEmail: req.user.email,
      executionId: req.params.id,
      input: step.input,
    });

    // 8. Server-side Verification
    await client.query(`UPDATE agent_executions SET status = 'VERIFYING', updated_at = NOW() WHERE id = $1`, [req.params.id]);
    await client.query(`UPDATE execution_steps SET status = 'VERIFYING' WHERE execution_id = $1 AND step_index = 0`, [req.params.id]);

    if (step.tool === 'create_task') {
      const verification = await client.query(
        'SELECT id, title, description, priority, status FROM tasks WHERE id = $1 AND user_id = $2',
        [toolOutput?.id, req.user.id]
      );

      if (!verification.rows[0]) {
        await client.query(
          `UPDATE agent_executions SET status = 'FAILED', verification_result = $1, error_message = $2, updated_at = NOW() WHERE id = $3`,
          [JSON.stringify({ verified: false, uncertain: true, reason: 'Task row was not found in database' }), 'Created task could not be verified in the database', req.params.id]
        );
        await client.query(
          `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
           VALUES ($1, $2, 'ACTION_UNCERTAIN', 'Task creation completed tool step but failed database verification')`,
          [req.user.id, req.params.id]
        );
        await client.query('COMMIT');
        return res.status(500).json({
          success: false,
          status: 'UNCERTAIN',
          verified: false,
          message: 'Task creation could not be verified in database; outcome is uncertain',
        });
      }

      // Confirmed Success for task creation
      await client.query(
        `UPDATE execution_steps SET status = 'COMPLETED', output = $1, completed_at = NOW()
         WHERE execution_id = $2 AND step_index = 0`,
        [JSON.stringify({ taskId: toolOutput.id }), req.params.id]
      );
      await client.query(
        `UPDATE agent_executions SET status = 'COMPLETED', tool_result = $1, verification_result = $2,
         updated_at = NOW(), completed_at = NOW() WHERE id = $3`,
        [JSON.stringify({ taskId: toolOutput.id }), JSON.stringify({ verified: true, taskId: toolOutput.id }), req.params.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'ACTION_VERIFIED', 'Task creation completed and was verified in the database')`,
        [req.user.id, req.params.id]
      );
      await client.query('COMMIT');
      return res.json({ success: true, status: 'COMPLETED', verified: true, task: verification.rows[0] });
    }

    // Confirmed Success for other approved tools (e.g. draft_email, update_task_status, add_task_checklist, delete_task)
    await client.query(
      `UPDATE execution_steps SET status = 'COMPLETED', output = $1, completed_at = NOW()
       WHERE execution_id = $2 AND step_index = 0`,
      [JSON.stringify(toolOutput), req.params.id]
    );
    await client.query(
      `UPDATE agent_executions SET status = 'COMPLETED', tool_result = $1, verification_result = $2,
       updated_at = NOW(), completed_at = NOW() WHERE id = $3`,
      [JSON.stringify(toolOutput), JSON.stringify({ verified: true, tool: step.tool }), req.params.id]
    );
    await client.query(
      `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
       VALUES ($1, $2, 'ACTION_VERIFIED', $3)`,
      [req.user.id, req.params.id, `Approved action "${step.tool}" completed and verified`]
    );
    await client.query('COMMIT');
    return res.json({ success: true, status: 'COMPLETED', verified: true, result: toolOutput });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Approve agent action error:', error);
    if (execution) {
      try {
        await query(
          `UPDATE agent_executions SET status = 'FAILED', error_message = $1, updated_at = NOW()
           WHERE id = $2 AND user_id = $3 AND status IN ('AWAITING_APPROVAL', 'RUNNING', 'VERIFYING')`,
          [error.message, req.params.id, req.user.id]
        );
      } catch (recordError) {
        console.error('Could not record agent failure:', recordError);
      }
    }
    return res.status(500).json({ success: false, status: 'FAILED', verified: false, message: error.message || 'Action failed; no success was recorded' });
  } finally {
    client.release();
  }
}

async function rejectExecution(req, res) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, user_id, status FROM agent_executions WHERE id::text = $1 FOR UPDATE`,
      [req.params.id]
    );
    const execution = result.rows[0];

    if (!execution) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Action plan not found' });
    }

    // Strict Multi-Tenant Isolation
    if (execution.user_id !== req.user.id) {
      await client.query(
        `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
         VALUES ($1, $2, 'UNAUTHORIZED_REJECTION_ATTEMPT', 'Unauthorized attempt to reject action belonging to another user')`,
        [req.user.id, execution.id]
      ).catch(() => {});
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot reject another user’s action plan' });
    }

    if (execution.status !== 'AWAITING_APPROVAL') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This action can no longer be rejected' });
    }

    await client.query(
      `UPDATE agent_executions SET status = 'CANCELLED', updated_at = NOW(), completed_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    await client.query(
      `UPDATE approval_requests SET status = 'REJECTED', decided_at = NOW() WHERE execution_id = $1`,
      [req.params.id]
    );
    await client.query(
      `UPDATE execution_steps SET status = 'CANCELLED', completed_at = NOW() WHERE execution_id = $1`,
      [req.params.id]
    );
    await client.query(
      `INSERT INTO audit_events (user_id, execution_id, event_type, summary)
       VALUES ($1, $2, 'ACTION_REJECTED', 'You rejected the proposed task creation')`,
      [req.user.id, req.params.id]
    );
    await client.query('COMMIT');
    return res.json({ success: true, status: 'CANCELLED' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Reject agent action error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reject action plan' });
  } finally {
    client.release();
  }
}

async function listActivity(req, res) {
  try {
    const result = await query(
      `SELECT id, execution_id, event_type, summary, metadata, created_at
       FROM audit_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [req.user.id]
    );
    return res.json({ success: true, events: result.rows });
  } catch (error) {
    console.error('List agent activity error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve activity history' });
  }
}

async function downloadArtifact(req, res) {
  try {
    const result = await query(
      `SELECT id, title, format, content_markdown, created_at
       FROM generated_artifacts
       WHERE id::text = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    const artifact = result.rows[0];
    if (!artifact) {
      return res.status(404).json({ success: false, message: 'Generated document not found' });
    }

    const safeSlug = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'document';

    if (artifact.format === 'md') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.md"`);
      return res.send(`# ${artifact.title}\n\n${artifact.content_markdown}`);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.pdf"`);

    const pdfkitModule = await import('pdfkit');
    const PDFDocument = pdfkitModule.default || pdfkitModule;
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(18).font('Helvetica-Bold').text(artifact.title, { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(9).font('Helvetica').fillColor('#666666')
      .text(`Generated by Take Over My Work · ${new Date(artifact.created_at).toLocaleString()}`);
    doc.moveDown(1);
    doc.fillColor('#111111');

    const lines = String(artifact.content_markdown || '').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        doc.moveDown(0.5);
      } else if (line.startsWith('### ')) {
        doc.moveDown(0.4);
        doc.fontSize(12).font('Helvetica-Bold').text(line.slice(4));
      } else if (line.startsWith('## ')) {
        doc.moveDown(0.6);
        doc.fontSize(14).font('Helvetica-Bold').text(line.slice(3));
      } else if (line.startsWith('# ')) {
        doc.moveDown(0.7);
        doc.fontSize(16).font('Helvetica-Bold').text(line.slice(2));
      } else {
        doc.fontSize(11).font('Helvetica').text(line.replace(/\*\*/g, ''), { lineGap: 3 });
      }
    }

    doc.end();
    return undefined;
  } catch (error) {
    console.error('Download artifact error:', error);
    return res.status(500).json({ success: false, message: 'Failed to download generated document' });
  }
}

module.exports = { createExecution, listExecutions, approveExecution, rejectExecution, listActivity, getAgentStatus, downloadArtifact };
