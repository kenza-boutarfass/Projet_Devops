const crypto = require('crypto');
const nodemailer = require('nodemailer');
const gmailOAuth = require('./gmailOAuthService');

const EMAIL_CATEGORIES = Object.freeze([
  'PROFESSOR_INQUIRY',
  'TEAMMATE_FOLLOWUP',
  'CLASS_ANNOUNCEMENT',
  'PROJECT_FEEDBACK',
  'STATUS_UPDATE',
  'STAKEHOLDER_COMM',
  'GENERAL',
]);

const ROLE_EMAIL_TEMPLATES = Object.freeze({
  STUDENT: [
    {
      id: 'student-prof-inquiry',
      category: 'PROFESSOR_INQUIRY',
      label: 'Email Professor (TP / Deadline / Absence)',
      defaultTo: 'professor@university.edu',
      prompt: 'Draft an email to professor@university.edu about TP submission and deadline clarification',
    },
    {
      id: 'student-teammate-followup',
      category: 'TEAMMATE_FOLLOWUP',
      label: 'Teammate Group Project Follow-up',
      defaultTo: 'teammate@university.edu',
      prompt: 'Draft an email to teammate@university.edu about Shared group project deliverable follow-up',
    },
  ],
  PROFESSOR: [
    {
      id: 'prof-class-announcement',
      category: 'CLASS_ANNOUNCEMENT',
      label: 'Class Announcement (Exam / TD / Room)',
      defaultTo: 'students-cohort@university.edu',
      prompt: 'Draft an email to students-cohort@university.edu about Upcoming exam and TD/TP schedule',
    },
    {
      id: 'prof-project-feedback',
      category: 'PROJECT_FEEDBACK',
      label: 'Structured Project Feedback',
      defaultTo: 'student-team@university.edu',
      prompt: 'Draft an email to student-team@university.edu about Project evaluation and quality feedback',
    },
  ],
  PROFESSIONAL: [
    {
      id: 'pro-status-update',
      category: 'STATUS_UPDATE',
      label: 'Weekly Project Status Update',
      defaultTo: 'manager@company.com',
      prompt: 'Draft an email to manager@company.com about Weekly project status update',
    },
    {
      id: 'pro-stakeholder-comm',
      category: 'STAKEHOLDER_COMM',
      label: 'Stakeholder Follow-up / Handoff',
      defaultTo: 'stakeholder@company.com',
      prompt: 'Draft an email to stakeholder@company.com about Deliverable handoff and meeting follow-up',
    },
  ],
});

function detectEmailCategory(role, text = '') {
  const lower = String(text).toLowerCase();
  if (role === 'PROFESSOR') {
    if (/(feedback|review|grade|score|evaluation|quality|comment)/.test(lower)) {
      return 'PROJECT_FEEDBACK';
    }
    return 'CLASS_ANNOUNCEMENT';
  }
  if (role === 'PROFESSIONAL') {
    if (/(weekly|status|progress|update|sprint|report)/.test(lower)) {
      return 'STATUS_UPDATE';
    }
    return 'STAKEHOLDER_COMM';
  }
  if (/(teammate|group|partner|peer|member|follow[\s-]?up)/.test(lower)) {
    return 'TEAMMATE_FOLLOWUP';
  }
  return 'PROFESSOR_INQUIRY';
}

function summarizeWorkspaceContext(workspaceContext = {}) {
  const tasks = Array.isArray(workspaceContext.tasks) ? workspaceContext.tasks.slice(0, 5) : [];
  const projects = Array.isArray(workspaceContext.projects) ? workspaceContext.projects.slice(0, 3) : [];
  const excerpts = Array.isArray(workspaceContext.documentExcerpts)
    ? workspaceContext.documentExcerpts.slice(0, 3)
    : [];

  return {
    tasksReferenced: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority })),
    projectsReferenced: projects.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      qualityScore: typeof p.quality_score === 'number' ? p.quality_score : undefined,
    })),
    documentsReferenced: [...new Set(excerpts.map((d) => d.document_title).filter(Boolean))],
  };
}

function formatContextBullets(contextSummary) {
  const lines = [];
  if (contextSummary.projectsReferenced.length > 0) {
    const proj = contextSummary.projectsReferenced[0];
    const scorePart = typeof proj.qualityScore === 'number' ? `, Quality Score: ${proj.qualityScore}%` : '';
    lines.push(`- Project: ${proj.name} (Status: ${proj.status}${scorePart})`);
  }
  if (contextSummary.tasksReferenced.length > 0) {
    for (const task of contextSummary.tasksReferenced.slice(0, 3)) {
      lines.push(`- Task: ${task.title} [${task.status}]`);
    }
  }
  if (contextSummary.documentsReferenced.length > 0) {
    lines.push(`- Referenced Document(s): ${contextSummary.documentsReferenced.join(', ')}`);
  }
  return lines;
}

function resolveRecipientFromText(text = '', role = 'STUDENT') {
  const emailInText = String(text).match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/);
  if (emailInText) {
    return emailInText[0].trim();
  }
  const lower = String(text).toLowerCase();
  if (/(professor|prof|teacher|instructor)/.test(lower)) return 'professor@university.edu';
  if (/(student|class|cohort)/.test(lower)) return 'students@university.edu';
  if (/(teammate|partner|group|peer)/.test(lower)) return 'teammate@university.edu';
  if (/(manager|lead|supervisor|boss)/.test(lower)) return 'manager@company.com';
  if (/(client|stakeholder)/.test(lower)) return 'stakeholder@company.com';

  if (role === 'PROFESSOR') return 'students@university.edu';
  if (role === 'PROFESSIONAL') return 'stakeholder@company.com';
  return 'professor@university.edu';
}

function buildRoleEmailDraft({
  role = 'STUDENT',
  requestText = '',
  userName = '',
  workspaceContext = {},
  to = '',
  subject = '',
  body = '',
  category = '',
}) {
  const normalizedRole = ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'].includes(role) ? role : 'STUDENT';
  const resolvedCategory = EMAIL_CATEGORIES.includes(category)
    ? category
    : detectEmailCategory(normalizedRole, `${subject} ${requestText}`);

  const contextSummary = summarizeWorkspaceContext(workspaceContext);
  const contextLines = formatContextBullets(contextSummary);
  const signOffName = userName ? `\n${userName}` : '';

  const fallbackSubject =
    subject.trim() ||
    (requestText.trim() ? requestText.trim().slice(0, 120) : 'Workspace Communication');

  const resolvedTo = (to && to.includes('@') ? to.trim() : resolveRecipientFromText(`${to} ${requestText}`, normalizedRole));

  let generatedBody = body.trim();
  if (!generatedBody) {
    const contextBlock =
      contextLines.length > 0
        ? `\n\nRelevant workspace details:\n${contextLines.join('\n')}`
        : '';

    if (normalizedRole === 'STUDENT') {
      if (resolvedCategory === 'TEAMMATE_FOLLOWUP') {
        generatedBody =
          `Hi,\n\nI am following up regarding our shared deliverable: ${fallbackSubject}.${contextBlock}\n\n` +
          `Could you share an update on your part so we stay on track before the deadline?\n\nThanks,${signOffName}`;
      } else {
        generatedBody =
          `Dear Professor,\n\nI am writing regarding ${fallbackSubject}.${contextBlock}\n\n` +
          `Could you please confirm the expectations or next steps at your convenience?\n\nBest regards,${signOffName}`;
      }
    } else if (normalizedRole === 'PROFESSOR') {
      if (resolvedCategory === 'PROJECT_FEEDBACK') {
        generatedBody =
          `Hello,\n\nHere is structured feedback regarding ${fallbackSubject}.${contextBlock}\n\n` +
          `Please review the current status and address any remaining action items before the next milestone.\n\nBest regards,${signOffName}`;
      } else {
        generatedBody =
          `Dear Students,\n\nPlease note the following announcement regarding ${fallbackSubject}.${contextBlock}\n\n` +
          `Let me know if you have any questions before the session.\n\nBest regards,${signOffName}`;
      }
    } else {
      if (resolvedCategory === 'STATUS_UPDATE') {
        generatedBody =
          `Hello,\n\nHere is the latest status update on ${fallbackSubject}.${contextBlock}\n\n` +
          `Please let me know if you would like to review any blockers or priorities.\n\nBest regards,${signOffName}`;
      } else {
        generatedBody =
          `Hello,\n\nFollowing up regarding ${fallbackSubject}.${contextBlock}\n\n` +
          `Please find the key items above and let us know if any clarification is needed.\n\nBest regards,${signOffName}`;
      }
    }
  }

  return {
    role: normalizedRole,
    category: resolvedCategory,
    recipientEmail: resolvedTo.slice(0, 255),
    subject: fallbackSubject.slice(0, 200),
    body: generatedBody.slice(0, 6000),
    contextSummary,
  };
}

async function deliverEmail({
  draft,
  sender,
  userId = null,
  dbClient = null,
  emailConfig = {},
  fetchImpl = fetch,
  transporterFactory = nodemailer.createTransport,
}) {
  // 1. Prefer per-user linked Google Gmail OAuth2 connection if present
  if (dbClient && userId) {
    const connRes = await dbClient.query(
      `SELECT id, email_address, access_token, refresh_token, token_expires_at
       FROM user_email_connections
       WHERE user_id = $1 AND provider = 'GMAIL'`,
      [userId]
    ).catch(() => ({ rows: [] }));

    const conn = connRes.rows?.[0];
    if (conn) {
      let accessToken = gmailOAuth.decryptToken(conn.access_token, emailConfig.jwtSecret);
      const refreshToken = conn.refresh_token
        ? gmailOAuth.decryptToken(conn.refresh_token, emailConfig.jwtSecret)
        : '';
      const expiresAtMs = conn.token_expires_at ? new Date(conn.token_expires_at).getTime() : 0;

      if (expiresAtMs && expiresAtMs - Date.now() < 60_000 && refreshToken && gmailOAuth.isGoogleOAuthConfigured(emailConfig)) {
        const refreshed = await gmailOAuth.refreshAccessToken({
          refreshToken,
          config: emailConfig,
          fetchImpl,
        });
        accessToken = refreshed.accessToken;
        const encryptedAccess = gmailOAuth.encryptToken(accessToken, emailConfig.jwtSecret);
        await dbClient.query(
          `UPDATE user_email_connections
           SET access_token = $1, token_expires_at = $2, updated_at = NOW()
           WHERE id = $3`,
          [encryptedAccess, refreshed.expiresAt, conn.id]
        );
      }

      return gmailOAuth.sendViaGmailApi({
        accessToken,
        fromEmail: conn.email_address,
        to: draft.recipient_email,
        subject: draft.subject,
        body: draft.body,
        fetchImpl,
      });
    }
  }

  const mode = (emailConfig.emailDeliveryMode || 'sandbox').toLowerCase();

  if (mode === 'gmail' || mode === 'smtp') {
    const transportConfig =
      mode === 'gmail'
        ? {
            service: 'gmail',
            auth: {
              user: emailConfig.gmailUser,
              pass: emailConfig.gmailAppPassword,
            },
          }
        : {
            host: emailConfig.smtpHost,
            port: emailConfig.smtpPort || 587,
            secure: Number(emailConfig.smtpPort) === 465,
            auth: {
              user: emailConfig.smtpUser,
              pass: emailConfig.smtpPass,
            },
          };

    if (!transportConfig.auth?.user || !transportConfig.auth?.pass) {
      throw new Error(`Email ${mode.toUpperCase()} credentials are not configured`);
    }

    const transporter = transporterFactory(transportConfig);
    const fromAddress = emailConfig.emailFrom || transportConfig.auth.user;
    const info = await transporter.sendMail({
      from: fromAddress,
      replyTo: sender?.email || undefined,
      to: draft.recipient_email,
      subject: draft.subject,
      text: draft.body,
    });

    return {
      deliveryMode: mode.toUpperCase(),
      providerMessageId: String(info?.messageId || `${mode}-${crypto.randomUUID()}`).slice(0, 255),
      sentAt: new Date().toISOString(),
    };
  }

  if (mode === 'webhook') {
    if (!emailConfig.emailWebhookUrl) {
      throw new Error('EMAIL_WEBHOOK_URL is not configured for webhook delivery');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (emailConfig.emailWebhookAuthToken) {
        headers.Authorization = `Bearer ${emailConfig.emailWebhookAuthToken}`;
      }
      const response = await fetchImpl(emailConfig.emailWebhookUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          from: emailConfig.emailFrom || 'noreply@takeovermywork.local',
          replyTo: sender?.email || undefined,
          to: draft.recipient_email,
          subject: draft.subject,
          body: draft.body,
          category: draft.category,
          draftId: draft.id,
        }),
      });

      if (!response.ok) {
        throw new Error(`Email webhook returned HTTP ${response.status}`);
      }

      const data = await response.json().catch(() => ({}));
      return {
        deliveryMode: 'WEBHOOK',
        providerMessageId: String(data.id || data.messageId || `webhook-${crypto.randomUUID()}`).slice(0, 255),
        sentAt: new Date().toISOString(),
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    deliveryMode: 'SANDBOX',
    providerMessageId: `sandbox-${crypto.randomUUID()}`,
    sentAt: new Date().toISOString(),
  };
}

module.exports = {
  EMAIL_CATEGORIES,
  ROLE_EMAIL_TEMPLATES,
  detectEmailCategory,
  resolveRecipientFromText,
  summarizeWorkspaceContext,
  buildRoleEmailDraft,
  deliverEmail,
};

