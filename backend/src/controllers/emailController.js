const db = require('../db');
const { config } = require('../config');
const { planRequestAsync } = require('../services/agentPlanner');
const {
  ROLE_EMAIL_TEMPLATES,
  buildRoleEmailDraft,
  deliverEmail,
} = require('../services/emailService');
const gmailOAuth = require('../services/gmailOAuthService');
const documentService = require('../services/documentService');

async function loadEmailWorkspaceContext(userId, role, requestText = '') {
  try {
    const [tasksRes, projectsRes, documentExcerpts] = await Promise.all([
      db.query(
        `SELECT id, title, status, priority
         FROM tasks
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 8`,
        [userId]
      ),
      role === 'PROFESSOR'
        ? db.query(`SELECT id, name, status, quality_score FROM projects ORDER BY created_at DESC LIMIT 5`)
        : db.query(
            `SELECT id, name, status, quality_score FROM projects WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 5`,
            [userId]
          ),
      documentService.retrieveRelevantChunks({ userId, queryText: requestText, limit: 4 }).catch(() => []),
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

async function listEmails(req, res) {
  try {
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : null;
    const params = [req.user.id];
    let whereClause = 'WHERE user_id = $1';
    if (statusFilter && statusFilter !== 'ALL') {
      params.push(statusFilter);
      whereClause += ` AND status = $${params.length}`;
    }

    const result = await db.query(
      `SELECT id, source_execution_id, role, category, recipient_email, recipient_name,
              subject, body, context_summary, status, delivery_mode, provider_message_id,
              error_message, approved_at, sent_at, created_at, updated_at
       FROM email_drafts
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT 50`,
      params
    );

    const connRes = await db.query(
      `SELECT email_address, updated_at
       FROM user_email_connections
       WHERE user_id = $1 AND provider = 'GMAIL'`,
      [req.user.id]
    ).catch(() => ({ rows: [] }));
    const conn = connRes.rows?.[0] || null;

    return res.json({
      success: true,
      role: req.user.role,
      deliveryMode: conn ? 'GMAIL_OAUTH' : config.emailDeliveryMode.toUpperCase(),
      gmailConnection: {
        configured: gmailOAuth.isGoogleOAuthConfigured(config),
        connected: Boolean(conn),
        emailAddress: conn?.email_address || null,
      },
      templates: ROLE_EMAIL_TEMPLATES[req.user.role] || ROLE_EMAIL_TEMPLATES.STUDENT,
      emails: result.rows,
    });
  } catch (error) {
    console.error('List emails error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve email drafts' });
  }
}

async function createDraft(req, res) {
  try {
    const recipientEmail = (req.body.recipientEmail || '').trim();
    const recipientName = (req.body.recipientName || '').trim();
    const prompt = (req.body.prompt || '').trim();
    const subjectInput = (req.body.subject || '').trim();
    const bodyInput = (req.body.body || '').trim();
    const categoryInput = (req.body.category || '').trim();

    const workspaceContext = await loadEmailWorkspaceContext(
      req.user.id,
      req.user.role,
      `${prompt} ${subjectInput}`.trim()
    );

    let aiDraft = null;
    if (prompt && (!bodyInput || !subjectInput)) {
      try {
        const aiRequest = `Draft an email to ${recipientEmail} about ${prompt}`;
        const plan = await planRequestAsync({
          request: aiRequest,
          role: req.user.role,
          workspaceContext,
          aiConfig: config,
          options: { userName: req.user.full_name },
        });
        const step = plan?.steps?.find((s) => s.tool === 'draft_email' || s.tool === 'send_email');
        if (step?.input) {
          aiDraft = step.input;
        }
      } catch {
        // Fall back cleanly to deterministic role-aware builder below
      }
    }

    const draft = buildRoleEmailDraft({
      role: req.user.role,
      requestText: prompt || subjectInput,
      userName: req.user.full_name,
      workspaceContext,
      to: recipientEmail || aiDraft?.to || '',
      subject: subjectInput || aiDraft?.subject || '',
      body: bodyInput || aiDraft?.body || '',
      category: categoryInput || aiDraft?.category || '',
    });

    const result = await db.query(
      `INSERT INTO email_drafts (
         user_id, role, category, recipient_email, recipient_name,
         subject, body, context_summary, status, delivery_mode
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'DRAFT', $9)
       RETURNING id, source_execution_id, role, category, recipient_email, recipient_name,
                 subject, body, context_summary, status, delivery_mode, created_at, updated_at`,
      [
        req.user.id,
        draft.role,
        draft.category,
        draft.recipientEmail,
        recipientName.slice(0, 150),
        draft.subject,
        draft.body,
        JSON.stringify(draft.contextSummary),
        config.emailDeliveryMode.toUpperCase(),
      ]
    );

    const created = result.rows[0];
    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'EMAIL_DRAFT_CREATED', $2, $3)`,
      [
        req.user.id,
        `Prepared email draft to ${created.recipient_email}: ${created.subject}`,
        JSON.stringify({ draftId: created.id, category: created.category }),
      ]
    ).catch(() => {});

    return res.status(201).json({ success: true, email: created });
  } catch (error) {
    console.error('Create email draft error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create email draft' });
  }
}

async function updateDraft(req, res) {
  try {
    const existingRes = await db.query(
      `SELECT id, user_id, status FROM email_drafts WHERE id::text = $1`,
      [req.params.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Email draft not found' });
    }
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot modify another user’s draft' });
    }
    if (existing.status === 'SENT') {
      return res.status(409).json({ success: false, message: 'Sent emails cannot be modified' });
    }

    const updates = [];
    const params = [];

    if (req.body.recipientEmail !== undefined) {
      params.push(req.body.recipientEmail.trim());
      updates.push(`recipient_email = $${params.length}`);
    }
    if (req.body.recipientName !== undefined) {
      params.push(req.body.recipientName.trim());
      updates.push(`recipient_name = $${params.length}`);
    }
    if (req.body.subject !== undefined) {
      params.push(req.body.subject.trim());
      updates.push(`subject = $${params.length}`);
    }
    if (req.body.body !== undefined) {
      params.push(req.body.body.trim());
      updates.push(`body = $${params.length}`);
    }
    if (req.body.category !== undefined) {
      params.push(req.body.category.trim().toUpperCase());
      updates.push(`category = $${params.length}`);
    }

    // Editing a rejected/failed draft brings it back to DRAFT for review
    updates.push(`status = 'DRAFT'`);
    updates.push(`error_message = NULL`);
    updates.push(`updated_at = NOW()`);

    params.push(existing.id, req.user.id);
    const updatedRes = await db.query(
      `UPDATE email_drafts
       SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING id, source_execution_id, role, category, recipient_email, recipient_name,
                 subject, body, context_summary, status, delivery_mode, created_at, updated_at`,
      params
    );

    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'EMAIL_DRAFT_UPDATED', $2, $3)`,
      [
        req.user.id,
        `Updated email draft: ${updatedRes.rows[0].subject}`,
        JSON.stringify({ draftId: existing.id }),
      ]
    ).catch(() => {});

    return res.json({ success: true, email: updatedRes.rows[0] });
  } catch (error) {
    console.error('Update email draft error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update email draft' });
  }
}

async function approveAndSendEmail(req, res) {
  if (req.body?.approved !== true) {
    return res.status(400).json({
      success: false,
      message: 'Explicit human approval (approved: true) is required before sending an email',
    });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const draftRes = await client.query(
      `SELECT id, user_id, recipient_email, recipient_name, subject, body, category, status
       FROM email_drafts
       WHERE id::text = $1
       FOR UPDATE`,
      [req.params.id]
    );
    const draft = draftRes.rows[0];
    if (!draft) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Email draft not found' });
    }
    if (draft.user_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot send another user’s email' });
    }
    if (draft.status === 'SENT') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This email has already been sent' });
    }
    if (draft.status === 'REJECTED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'Rejected drafts must be edited before sending' });
    }
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(draft.recipient_email || '').trim()) ||
      !String(draft.subject || '').trim() ||
      !String(draft.body || '').trim()
    ) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Valid recipient email, subject, and body are required before sending',
      });
    }

    let deliveryResult;
    try {
      deliveryResult = await deliverEmail({
        draft,
        sender: req.user,
        userId: req.user.id,
        dbClient: client,
        emailConfig: config,
      });
    } catch (deliveryError) {
      await client.query(
        `UPDATE email_drafts
         SET status = 'FAILED', error_message = $1, updated_at = NOW()
         WHERE id = $2`,
        [deliveryError.message, draft.id]
      );
      await client.query(
        `INSERT INTO audit_events (user_id, event_type, summary, metadata)
         VALUES ($1, 'EMAIL_SEND_FAILED', $2, $3)`,
        [
          req.user.id,
          `Failed to send approved email to ${draft.recipient_email}`,
          JSON.stringify({ draftId: draft.id, error: deliveryError.message }),
        ]
      );
      await client.query('COMMIT');
      return res.status(502).json({ success: false, message: `Email delivery failed: ${deliveryError.message}` });
    }

    const updatedRes = await client.query(
      `UPDATE email_drafts
       SET status = 'SENT',
           delivery_mode = $1,
           provider_message_id = $2,
           error_message = NULL,
           approved_at = NOW(),
           sent_at = $3,
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, source_execution_id, role, category, recipient_email, recipient_name,
                 subject, body, context_summary, status, delivery_mode, provider_message_id,
                 approved_at, sent_at, created_at, updated_at`,
      [deliveryResult.deliveryMode, deliveryResult.providerMessageId, deliveryResult.sentAt, draft.id]
    );

    await client.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'EMAIL_SENT', $2, $3)`,
      [
        req.user.id,
        `Approved and sent email to ${draft.recipient_email}: ${draft.subject}`,
        JSON.stringify({
          draftId: draft.id,
          deliveryMode: deliveryResult.deliveryMode,
          providerMessageId: deliveryResult.providerMessageId,
        }),
      ]
    );

    await client.query('COMMIT');
    return res.json({ success: true, email: updatedRes.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Approve and send email error:', error);
    return res.status(500).json({ success: false, message: 'Failed to send email' });
  } finally {
    client.release();
  }
}

async function rejectDraft(req, res) {
  try {
    const existingRes = await db.query(
      `SELECT id, user_id, subject, status FROM email_drafts WHERE id::text = $1`,
      [req.params.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Email draft not found' });
    }
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot reject another user’s draft' });
    }
    if (existing.status === 'SENT') {
      return res.status(409).json({ success: false, message: 'Sent emails cannot be rejected' });
    }

    const updatedRes = await db.query(
      `UPDATE email_drafts
       SET status = 'REJECTED', updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, source_execution_id, role, category, recipient_email, recipient_name,
                 subject, body, context_summary, status, delivery_mode, created_at, updated_at`,
      [existing.id, req.user.id]
    );

    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'EMAIL_DRAFT_REJECTED', $2, $3)`,
      [
        req.user.id,
        `Rejected email draft: ${existing.subject}`,
        JSON.stringify({ draftId: existing.id }),
      ]
    ).catch(() => {});

    return res.json({ success: true, email: updatedRes.rows[0] });
  } catch (error) {
    console.error('Reject email draft error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reject email draft' });
  }
}

async function deleteDraft(req, res) {
  try {
    const existingRes = await db.query(
      `SELECT id, user_id, subject, status FROM email_drafts WHERE id::text = $1`,
      [req.params.id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Email draft not found' });
    }
    if (existing.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot delete another user’s draft' });
    }
    if (existing.status === 'SENT') {
      return res.status(409).json({ success: false, message: 'Sent emails cannot be deleted' });
    }

    await db.query(
      `DELETE FROM email_drafts WHERE id = $1 AND user_id = $2`,
      [existing.id, req.user.id]
    );

    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'EMAIL_DRAFT_DELETED', $2, $3)`,
      [
        req.user.id,
        `Deleted email draft: ${existing.subject}`,
        JSON.stringify({ draftId: existing.id }),
      ]
    ).catch(() => {});

    return res.json({ success: true, deletedId: existing.id });
  } catch (error) {
    console.error('Delete email draft error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete email draft' });
  }
}

async function getGmailStatus(req, res) {
  try {
    const connRes = await db.query(
      `SELECT email_address, updated_at
       FROM user_email_connections
       WHERE user_id = $1 AND provider = 'GMAIL'`,
      [req.user.id]
    );
    const conn = connRes.rows?.[0] || null;
    return res.json({
      success: true,
      configured: gmailOAuth.isGoogleOAuthConfigured(config),
      connected: Boolean(conn),
      emailAddress: conn?.email_address || null,
    });
  } catch (error) {
    console.error('Get Gmail status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to check Gmail connection' });
  }
}

async function connectGmail(req, res) {
  if (!gmailOAuth.isGoogleOAuthConfigured(config)) {
    return res.status(503).json({
      success: false,
      message: 'Google OAuth is not configured on the server (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)',
    });
  }
  const authUrl = gmailOAuth.getGoogleAuthUrl({ config, userId: req.user.id });
  return res.json({ success: true, authUrl });
}

async function gmailCallback(req, res) {
  const redirectBase = `${config.frontendUrl.replace(/\/$/, '')}/emails`;
  const { code, state, error: oauthError } = req.query || {};

  if (oauthError) {
    return res.redirect(`${redirectBase}?gmail=error&reason=${encodeURIComponent(String(oauthError))}`);
  }
  if (!code || !state) {
    return res.redirect(`${redirectBase}?gmail=error&reason=missing_code_or_state`);
  }

  try {
    const userId = gmailOAuth.verifySignedOAuthState(String(state), config.jwtSecret);
    const tokens = await gmailOAuth.exchangeCodeForTokens({ code: String(code), config });
    const encryptedAccess = gmailOAuth.encryptToken(tokens.accessToken, config.jwtSecret);
    const encryptedRefresh = tokens.refreshToken
      ? gmailOAuth.encryptToken(tokens.refreshToken, config.jwtSecret)
      : '';

    await db.query(
      `INSERT INTO user_email_connections (
         user_id, provider, email_address, access_token, refresh_token, token_expires_at, scope
       )
       VALUES ($1, 'GMAIL', $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, provider)
       DO UPDATE SET
         email_address = EXCLUDED.email_address,
         access_token = EXCLUDED.access_token,
         refresh_token = CASE WHEN EXCLUDED.refresh_token <> '' THEN EXCLUDED.refresh_token ELSE user_email_connections.refresh_token END,
         token_expires_at = EXCLUDED.token_expires_at,
         scope = EXCLUDED.scope,
         updated_at = NOW()`,
      [userId, tokens.emailAddress, encryptedAccess, encryptedRefresh, tokens.expiresAt, tokens.scope]
    );

    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary, metadata)
       VALUES ($1, 'GMAIL_CONNECTED', $2, $3)`,
      [
        userId,
        `Linked Google Gmail account (${tokens.emailAddress})`,
        JSON.stringify({ emailAddress: tokens.emailAddress }),
      ]
    ).catch(() => {});

    return res.redirect(`${redirectBase}?gmail=connected`);
  } catch (error) {
    console.error('Gmail OAuth callback error:', error);
    return res.redirect(`${redirectBase}?gmail=error&reason=${encodeURIComponent(error.message)}`);
  }
}

async function disconnectGmail(req, res) {
  try {
    await db.query(
      `DELETE FROM user_email_connections WHERE user_id = $1 AND provider = 'GMAIL'`,
      [req.user.id]
    );
    await db.query(
      `INSERT INTO audit_events (user_id, event_type, summary)
       VALUES ($1, 'GMAIL_DISCONNECTED', 'Unlinked Google Gmail account')`,
      [req.user.id]
    ).catch(() => {});
    return res.json({ success: true, connected: false });
  } catch (error) {
    console.error('Disconnect Gmail error:', error);
    return res.status(500).json({ success: false, message: 'Failed to disconnect Gmail' });
  }
}

module.exports = {
  listEmails,
  createDraft,
  updateDraft,
  approveAndSendEmail,
  rejectDraft,
  deleteDraft,
  getGmailStatus,
  connectGmail,
  gmailCallback,
  disconnectGmail,
};

