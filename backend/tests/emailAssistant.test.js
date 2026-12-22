const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db');
const documentService = require('../src/services/documentService');
const emailController = require('../src/controllers/emailController');
const { getTool } = require('../src/services/toolRegistry');
const { loadConfig } = require('../src/config');
const {
  buildRoleEmailDraft,
  deliverEmail,
  detectEmailCategory,
  resolveRecipientFromText,
} = require('../src/services/emailService');
const gmailOAuth = require('../src/services/gmailOAuthService');
const { planTaskRequest } = require('../src/services/agentPlanner');

const baseWorkspaceContext = {
  tasks: [
    { id: 't1', title: 'Finish DevOps TP3', status: 'IN_PROGRESS', priority: 'HIGH' },
  ],
  projects: [
    { id: 'p1', name: 'Take Over DevOps', status: 'Healthy', quality_score: 94 },
  ],
  documentExcerpts: [
    { document_title: 'devops_syllabus.pdf', content: 'CI/CD and container security guidelines' },
  ],
};

test('detectEmailCategory maps role-specific intents accurately', () => {
  assert.equal(detectEmailCategory('STUDENT', 'Ask professor about TP deadline'), 'PROFESSOR_INQUIRY');
  assert.equal(detectEmailCategory('STUDENT', 'Follow up with teammate on deliverable'), 'TEAMMATE_FOLLOWUP');
  assert.equal(detectEmailCategory('PROFESSOR', 'Exam schedule and room change'), 'CLASS_ANNOUNCEMENT');
  assert.equal(detectEmailCategory('PROFESSOR', 'Project feedback and quality score'), 'PROJECT_FEEDBACK');
  assert.equal(detectEmailCategory('PROFESSIONAL', 'Weekly project status update'), 'STATUS_UPDATE');
  assert.equal(detectEmailCategory('PROFESSIONAL', 'Meeting follow-up with client'), 'STAKEHOLDER_COMM');
});

test('buildRoleEmailDraft embeds workspace context for all 3 roles', () => {
  const studentDraft = buildRoleEmailDraft({
    role: 'STUDENT',
    requestText: 'Ask about TP3 deadline',
    userName: 'Amina El',
    workspaceContext: baseWorkspaceContext,
    to: 'prof@uni.edu',
    subject: 'TP3 Submission Question',
  });
  assert.equal(studentDraft.category, 'PROFESSOR_INQUIRY');
  assert.match(studentDraft.body, /Dear Professor/);
  assert.match(studentDraft.body, /Finish DevOps TP3/);
  assert.match(studentDraft.body, /devops_syllabus\.pdf/);
  assert.equal(studentDraft.contextSummary.tasksReferenced.length, 1);

  const profDraft = buildRoleEmailDraft({
    role: 'PROFESSOR',
    requestText: 'Project evaluation feedback',
    userName: 'Dr. Karim',
    workspaceContext: baseWorkspaceContext,
    to: 'team@uni.edu',
    subject: 'Project Quality Feedback',
  });
  assert.equal(profDraft.category, 'PROJECT_FEEDBACK');
  assert.match(profDraft.body, /Quality Score: 94%/);

  const proDraft = buildRoleEmailDraft({
    role: 'PROFESSIONAL',
    requestText: 'Weekly status update',
    userName: 'Sara B',
    workspaceContext: baseWorkspaceContext,
    to: 'manager@company.com',
    subject: 'Weekly Status Update',
  });
  assert.equal(proDraft.category, 'STATUS_UPDATE');
  assert.match(proDraft.body, /Take Over DevOps/);
});

test('planTaskRequest requires explicit human approval for draft_email', () => {
  const plan = planTaskRequest(
    'Draft an email to prof@uni.edu about DevOps TP submission',
    'STUDENT',
    { workspaceContext: baseWorkspaceContext, userName: 'Student User' }
  );
  assert.equal(plan.intent, 'DRAFT_EMAIL');
  assert.equal(plan.requiresApproval, true);
  assert.equal(plan.steps[0].tool, 'draft_email');
  assert.equal(plan.steps[0].requiresApproval, true);
  assert.equal(plan.steps[0].input.to, 'prof@uni.edu');
  assert.match(plan.steps[0].input.body, /Finish DevOps TP3/);

  const naturalPlan = planTaskRequest(
    'Draft an email to my professor about submitting the DevOps project',
    'STUDENT',
    { workspaceContext: baseWorkspaceContext, userName: 'Student User' }
  );
  assert.equal(naturalPlan.intent, 'DRAFT_EMAIL');
  assert.equal(naturalPlan.steps[0].input.to, 'professor@university.edu');
  assert.equal(naturalPlan.steps[0].input.category, 'PROFESSOR_INQUIRY');

  const sendPlan = planTaskRequest(
    'Send an email to prof@uni.edu about DevOps TP submission',
    'STUDENT',
    { workspaceContext: baseWorkspaceContext, userName: 'Student User' }
  );
  assert.equal(sendPlan.intent, 'SEND_EMAIL');
  assert.equal(sendPlan.requiresApproval, true);
  assert.equal(sendPlan.steps[0].tool, 'send_email');
  assert.equal(sendPlan.steps[0].requiresApproval, true);
  assert.equal(sendPlan.steps[0].input.to, 'prof@uni.edu');
});

test('deliverEmail supports sandbox and webhook modes safely', async () => {
  const sandboxResult = await deliverEmail({
    draft: { id: 'd1', recipient_email: 'a@b.com', subject: 'Hi', body: 'Hello', category: 'GENERAL' },
    sender: { email: 'me@b.com' },
    emailConfig: { emailDeliveryMode: 'sandbox' },
  });
  assert.equal(sandboxResult.deliveryMode, 'SANDBOX');
  assert.match(sandboxResult.providerMessageId, /^sandbox-/);

  let capturedHeaders = null;
  const webhookResult = await deliverEmail({
    draft: { id: 'd1', recipient_email: 'a@b.com', subject: 'Hi', body: 'Hello', category: 'GENERAL' },
    sender: { email: 'me@b.com' },
    emailConfig: {
      emailDeliveryMode: 'webhook',
      emailWebhookUrl: 'https://hooks.example.com/email',
      emailWebhookAuthToken: 'secret-token-123',
    },
    fetchImpl: async (_url, opts) => {
      capturedHeaders = opts.headers;
      return {
        ok: true,
        json: async () => ({ id: 'msg-123' }),
      };
    },
  });
  assert.equal(webhookResult.deliveryMode, 'WEBHOOK');
  assert.equal(webhookResult.providerMessageId, 'msg-123');
  assert.equal(capturedHeaders.Authorization, 'Bearer secret-token-123');

  let sentMailArgs = null;
  const gmailResult = await deliverEmail({
    draft: { id: 'd2', recipient_email: 'prof@uni.edu', subject: 'TP3', body: 'Hello Prof', category: 'GENERAL' },
    sender: { email: 'student@uni.edu' },
    emailConfig: {
      emailDeliveryMode: 'gmail',
      gmailUser: 'student@gmail.com',
      gmailAppPassword: 'app-password-placeholder',
      emailFrom: 'student@gmail.com',
    },
    transporterFactory: (cfg) => {
      assert.equal(cfg.service, 'gmail');
      assert.equal(cfg.auth.user, 'student@gmail.com');
      return {
        async sendMail(mail) {
          sentMailArgs = mail;
          return { messageId: '<gmail-msg-1@gmail.com>' };
        },
      };
    },
  });
  assert.equal(gmailResult.deliveryMode, 'GMAIL');
  assert.equal(gmailResult.providerMessageId, '<gmail-msg-1@gmail.com>');
  assert.equal(sentMailArgs.to, 'prof@uni.edu');
  assert.equal(sentMailArgs.replyTo, 'student@uni.edu');
});

test('loadConfig validates EMAIL_DELIVERY_MODE and EMAIL_WEBHOOK_URL', () => {
  const baseEnv = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/take_over_test',
    JWT_SECRET: 'test-only-placeholder-'.padEnd(32, 'x'),
  };

  const defaultCfg = loadConfig(baseEnv);
  assert.equal(defaultCfg.emailDeliveryMode, 'sandbox');

  assert.throws(
    () => loadConfig({ ...baseEnv, EMAIL_DELIVERY_MODE: 'smtp' }),
    /EMAIL_DELIVERY_MODE/
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, EMAIL_DELIVERY_MODE: 'webhook' }),
    /EMAIL_WEBHOOK_URL is required/
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, EMAIL_DELIVERY_MODE: 'gmail' }),
    /GMAIL_USER and GMAIL_APP_PASSWORD are required/
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, EMAIL_DELIVERY_MODE: 'smtp' }),
    /SMTP_HOST, SMTP_USER, and SMTP_PASS are required/
  );
  const gmailCfg = loadConfig({
    ...baseEnv,
    EMAIL_DELIVERY_MODE: 'gmail',
    GMAIL_USER: 'me@gmail.com',
    GMAIL_APP_PASSWORD: 'test-app-password',
  });
  assert.equal(gmailCfg.emailDeliveryMode, 'gmail');
  assert.equal(gmailCfg.emailFrom, 'me@gmail.com');
});

function createMockRes() {
  return {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      return this;
    },
  };
}

test('emailController enforces multi-tenant isolation and explicit approval gate', async (t) => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const attackerId = '22222222-2222-4222-8222-222222222222';
  const draftId = '33333333-3333-4333-8333-333333333333';

  t.mock.method(db, 'query', async () => ({
    rows: [{ id: draftId, user_id: ownerId, subject: 'Secret', status: 'DRAFT' }],
  }));

  t.mock.method(db.pool, 'connect', async () => ({
    async query(sql) {
      if (String(sql).includes('FROM email_drafts')) {
        return {
          rows: [{
            id: draftId,
            user_id: ownerId,
            recipient_email: 'prof@uni.edu',
            subject: 'Secret',
            body: 'Body',
            category: 'GENERAL',
            status: 'DRAFT',
          }],
        };
      }
      return { rows: [] };
    },
    release() {},
  }));

  const attackerUser = { id: attackerId, role: 'STUDENT', email: 'other@uni.edu' };

  const updateRes = createMockRes();
  await emailController.updateDraft(
    { params: { id: draftId }, user: attackerUser, body: { subject: 'Hacked' } },
    updateRes
  );
  assert.equal(updateRes.statusCode, 403);

  const rejectRes = createMockRes();
  await emailController.rejectDraft(
    { params: { id: draftId }, user: attackerUser },
    rejectRes
  );
  assert.equal(rejectRes.statusCode, 403);

  const deleteRes = createMockRes();
  await emailController.deleteDraft(
    { params: { id: draftId }, user: attackerUser },
    deleteRes
  );
  assert.equal(deleteRes.statusCode, 403);

  const sendCrossTenantRes = createMockRes();
  await emailController.approveAndSendEmail(
    { params: { id: draftId }, user: attackerUser, body: { approved: true } },
    sendCrossTenantRes
  );
  assert.equal(sendCrossTenantRes.statusCode, 403);

  const unapprovedRes = createMockRes();
  await emailController.approveAndSendEmail(
    { params: { id: draftId }, user: { id: ownerId, role: 'STUDENT' }, body: { approved: false } },
    unapprovedRes
  );
  assert.equal(unapprovedRes.statusCode, 400);
});

test('emailController supports list, createDraft, update, approveAndSend, reject, and delete happy paths', async (t) => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const draftId = '33333333-3333-4333-8333-333333333333';
  const ownerUser = { id: ownerId, role: 'STUDENT', full_name: 'Amina', email: 'amina@uni.edu' };

  const sampleRow = {
    id: draftId,
    user_id: ownerId,
    role: 'STUDENT',
    category: 'PROFESSOR_INQUIRY',
    recipient_email: 'prof@uni.edu',
    recipient_name: '',
    subject: 'TP3 Question',
    body: 'Dear Professor, ...',
    context_summary: {},
    status: 'DRAFT',
    delivery_mode: 'SANDBOX',
  };

  t.mock.method(documentService, 'retrieveRelevantChunks', async () => []);

  t.mock.method(db, 'query', async (sql) => {
    const text = String(sql);
    if (text.includes('INSERT INTO email_drafts')) {
      return { rows: [sampleRow] };
    }
    if (text.includes('UPDATE email_drafts')) {
      return { rows: [{ ...sampleRow, subject: 'Updated Subject', status: text.includes('REJECTED') ? 'REJECTED' : 'DRAFT' }] };
    }
    if (text.includes('FROM email_drafts WHERE id::text')) {
      return { rows: [{ id: draftId, user_id: ownerId, subject: 'TP3 Question', status: 'DRAFT' }] };
    }
    if (text.includes('FROM email_drafts')) {
      return { rows: [sampleRow] };
    }
    return { rows: [] };
  });

  t.mock.method(db.pool, 'connect', async () => ({
    async query(sql) {
      const text = String(sql);
      if (text.includes('FROM email_drafts')) {
        return { rows: [sampleRow] };
      }
      if (text.includes('UPDATE email_drafts')) {
        return { rows: [{ ...sampleRow, status: 'SENT', delivery_mode: 'SANDBOX', sent_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    },
    release() {},
  }));

  const listRes = createMockRes();
  await emailController.listEmails({ user: ownerUser, query: { status: 'DRAFT' } }, listRes);
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.payload.emails.length, 1);

  const createRes = createMockRes();
  await emailController.createDraft(
    { user: ownerUser, body: { recipientEmail: 'prof@uni.edu', prompt: 'Ask about TP3 deadline' } },
    createRes
  );
  assert.equal(createRes.statusCode, 201);
  assert.equal(createRes.payload.email.id, draftId);

  const updateRes = createMockRes();
  await emailController.updateDraft(
    { params: { id: draftId }, user: ownerUser, body: { subject: 'Updated Subject', body: 'New body' } },
    updateRes
  );
  assert.equal(updateRes.statusCode, 200);
  assert.equal(updateRes.payload.email.subject, 'Updated Subject');

  const sendRes = createMockRes();
  await emailController.approveAndSendEmail(
    { params: { id: draftId }, user: ownerUser, body: { approved: true } },
    sendRes
  );
  assert.equal(sendRes.statusCode, 200);
  assert.equal(sendRes.payload.email.status, 'SENT');

  const rejectRes = createMockRes();
  await emailController.rejectDraft({ params: { id: draftId }, user: ownerUser }, rejectRes);
  assert.equal(rejectRes.statusCode, 200);
  assert.equal(rejectRes.payload.email.status, 'REJECTED');

  const deleteRes = createMockRes();
  await emailController.deleteDraft({ params: { id: draftId }, user: ownerUser }, deleteRes);
  assert.equal(deleteRes.statusCode, 200);
  assert.equal(deleteRes.payload.deletedId, draftId);

  const draftTool = getTool('draft_email');
  const toolResult = await draftTool.execute({
    client: {
      async query(sql) {
        if (String(sql).includes('INSERT INTO email_drafts')) {
          return { rows: [sampleRow] };
        }
        return { rows: [] };
      },
    },
    userId: ownerId,
    role: 'STUDENT',
    executionId: '44444444-4444-4444-8444-444444444444',
    input: { to: 'prof@uni.edu', subject: 'TP3 Question', body: 'Hello' },
  });
  assert.equal(toolResult.status, 'DRAFT_READY');
  assert.equal(toolResult.draftId, draftId);

  const sendTool = getTool('send_email');
  const sendToolResult = await sendTool.execute({
    client: {
      async query(sql) {
        if (String(sql).includes('INSERT INTO email_drafts')) {
          return { rows: [sampleRow] };
        }
        return { rows: [] };
      },
    },
    userId: ownerId,
    role: 'STUDENT',
    senderEmail: ownerUser.email,
    executionId: '55555555-5555-4555-8555-555555555555',
    input: { to: 'prof@uni.edu', subject: 'TP3 Submission', body: 'Attached my TP3' },
  });
  assert.equal(sendToolResult.status, 'SENT');
  assert.equal(sendToolResult.draftId, draftId);
  assert.equal(sendToolResult.deliveryMode, 'SANDBOX');

  await assert.rejects(() => draftTool.execute({ input: { to: '', subject: '', body: '' } }), /requires recipient/);

  assert.equal(resolveRecipientFromText('to students about exam', 'PROFESSOR'), 'students@university.edu');
  assert.equal(resolveRecipientFromText('to teammate about task', 'STUDENT'), 'teammate@university.edu');
  assert.equal(resolveRecipientFromText('to manager about sprint', 'PROFESSIONAL'), 'manager@company.com');
  assert.equal(resolveRecipientFromText('to client about handoff', 'PROFESSIONAL'), 'stakeholder@company.com');
  assert.equal(resolveRecipientFromText('hello', 'PROFESSOR'), 'students@university.edu');
  assert.equal(resolveRecipientFromText('hello', 'PROFESSIONAL'), 'stakeholder@company.com');

  // Exercise 404 & 409 branches in emailController
  t.mock.method(db, 'query', async () => ({ rows: [] }));
  const notFoundRes = createMockRes();
  await emailController.updateDraft({ params: { id: draftId }, user: ownerUser, body: { subject: 'X' } }, notFoundRes);
  assert.equal(notFoundRes.statusCode, 404);

  const notFoundReject = createMockRes();
  await emailController.rejectDraft({ params: { id: draftId }, user: ownerUser }, notFoundReject);
  assert.equal(notFoundReject.statusCode, 404);

  const notFoundDelete = createMockRes();
  await emailController.deleteDraft({ params: { id: draftId }, user: ownerUser }, notFoundDelete);
  assert.equal(notFoundDelete.statusCode, 404);

  t.mock.method(db, 'query', async () => ({ rows: [{ id: draftId, user_id: ownerId, status: 'SENT', subject: 'S' }] }));
  const sentUpdate = createMockRes();
  await emailController.updateDraft({ params: { id: draftId }, user: ownerUser, body: { subject: 'X' } }, sentUpdate);
  assert.equal(sentUpdate.statusCode, 409);

  const sentReject = createMockRes();
  await emailController.rejectDraft({ params: { id: draftId }, user: ownerUser }, sentReject);
  assert.equal(sentReject.statusCode, 409);

  const sentDelete = createMockRes();
  await emailController.deleteDraft({ params: { id: draftId }, user: ownerUser }, sentDelete);
  assert.equal(sentDelete.statusCode, 409);
});

test('gmailOAuthService encrypts tokens, signs state, and sends per-user Gmail OAuth emails', async (t) => {
  const ownerId = '11111111-1111-4111-8111-111111111111';
  const draftId = '33333333-3333-4333-8333-333333333333';
  const ownerUser = { id: ownerId, role: 'STUDENT', full_name: 'Amina', email: 'amina@uni.edu' };
  const secret = 'test-only-placeholder-'.padEnd(32, 'x');
  const encrypted = gmailOAuth.encryptToken('ya29.test-access-token', secret);
  assert.notEqual(encrypted, 'ya29.test-access-token');
  assert.equal(gmailOAuth.decryptToken(encrypted, secret), 'ya29.test-access-token');

  const state = gmailOAuth.buildSignedOAuthState({ userId: 'user-123', secret });
  assert.equal(gmailOAuth.verifySignedOAuthState(state, secret), 'user-123');
  assert.throws(() => gmailOAuth.verifySignedOAuthState(`${state}tamper`, secret), /signature/);

  const oauthCfg = {
    googleClientId: 'client-id.apps.googleusercontent.com',
    googleClientSecret: 'client-secret-placeholder',
    googleRedirectUri: 'http://localhost:5000/api/emails/gmail/callback',
    jwtSecret: secret,
  };
  const authUrl = gmailOAuth.getGoogleAuthUrl({ config: oauthCfg, userId: 'user-123' });
  assert.match(authUrl, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  assert.match(authUrl, /gmail\.send/);

  let updatedTokenInDb = false;
  const mockDbClient = {
    async query(sql) {
      const text = String(sql);
      if (text.includes('FROM user_email_connections')) {
        return {
          rows: [{
            id: 'conn-1',
            email_address: 'amina@gmail.com',
            access_token: gmailOAuth.encryptToken('expired-token', secret),
            refresh_token: gmailOAuth.encryptToken('refresh-token-123', secret),
            token_expires_at: new Date(Date.now() - 10_000).toISOString(),
          }],
        };
      }
      if (text.includes('UPDATE user_email_connections')) {
        updatedTokenInDb = true;
      }
      return { rows: [] };
    },
  };

  const result = await deliverEmail({
    draft: { id: 'd9', recipient_email: 'prof@uni.edu', subject: 'TP3', body: 'Hello from Amina' },
    sender: { email: 'amina@uni.edu' },
    userId: 'user-123',
    dbClient: mockDbClient,
    emailConfig: { ...oauthCfg, emailDeliveryMode: 'sandbox' },
    fetchImpl: async (url) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return { ok: true, json: async () => ({ access_token: 'fresh-access-token', expires_in: 3600 }) };
      }
      if (String(url).includes('gmail.googleapis.com')) {
        return { ok: true, json: async () => ({ id: 'gmail-msg-999' }) };
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  assert.equal(updatedTokenInDb, true);
  assert.equal(result.deliveryMode, 'GMAIL_OAUTH');
  assert.equal(result.providerMessageId, 'gmail-msg-999');

  // Exercise exchangeCodeForTokens, error branches, and Gmail OAuth controller endpoints
  const tokens = await gmailOAuth.exchangeCodeForTokens({
    code: 'auth-code-1',
    config: oauthCfg,
    fetchImpl: async (url) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return { ok: true, json: async () => ({ access_token: 'acc-1', refresh_token: 'ref-1', expires_in: 3600 }) };
      }
      return { ok: true, json: async () => ({ email: 'amina@gmail.com' }) };
    },
  });
  assert.equal(tokens.emailAddress, 'amina@gmail.com');
  assert.equal(tokens.refreshToken, 'ref-1');

  await assert.rejects(
    () => gmailOAuth.exchangeCodeForTokens({
      code: 'bad',
      config: oauthCfg,
      fetchImpl: async () => ({ ok: false, json: async () => ({ error_description: 'invalid_grant' }) }),
    }),
    /invalid_grant/
  );
  assert.throws(() => gmailOAuth.decryptToken('bad-format', secret), /Invalid encrypted token/);
  assert.throws(() => gmailOAuth.verifySignedOAuthState('bad', secret), /Invalid OAuth state/);

  const statusRes = createMockRes();
  await emailController.getGmailStatus({ user: { id: 'u1' } }, statusRes);
  assert.equal(statusRes.statusCode, 200);

  const connectRes = createMockRes();
  await emailController.connectGmail({ user: { id: 'u1' } }, connectRes);
  assert.equal(connectRes.statusCode, 503);

  const disconnectRes = createMockRes();
  await emailController.disconnectGmail({ user: { id: 'u1' } }, disconnectRes);
  assert.equal(disconnectRes.statusCode, 200);
  assert.equal(disconnectRes.payload.connected, false);

  let redirectedTo = '';
  await emailController.gmailCallback(
    { query: { error: 'access_denied' } },
    { redirect(url) { redirectedTo = url; } }
  );
  assert.match(redirectedTo, /gmail=error/);
  assert.match(redirectedTo, /access_denied/);

  let missingRedirect = '';
  await emailController.gmailCallback(
    { query: {} },
    { redirect(url) { missingRedirect = url; } }
  );
  assert.match(missingRedirect, /missing_code_or_state/);

  // Exercise sendViaGmailApi error, refreshAccessToken error, and SMTP config branches
  await assert.rejects(
    () => gmailOAuth.sendViaGmailApi({
      accessToken: 'tok',
      fromEmail: 'a@gmail.com',
      to: 'b@uni.edu',
      subject: 'Hi',
      body: 'Body',
      fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'insufficientPermissions' } }) }),
    }),
    /insufficientPermissions/
  );
  await assert.rejects(
    () => gmailOAuth.refreshAccessToken({
      refreshToken: 'ref',
      config: oauthCfg,
      fetchImpl: async () => ({ ok: false, json: async () => ({ error_description: 'revoked' }) }),
    }),
    /revoked/
  );

  // Exercise SMTP delivery branch and config SMTP validation
  let smtpSent = false;
  const smtpResult = await deliverEmail({
    draft: { id: 'd10', recipient_email: 'b@uni.edu', subject: 'Hi', body: 'Body' },
    sender: { email: 'a@uni.edu' },
    emailConfig: {
      emailDeliveryMode: 'smtp',
      smtpHost: 'smtp.example.com',
      smtpPort: 465,
      smtpUser: 'user',
      smtpPass: 'pass',
    },
    transporterFactory: (cfg) => {
      assert.equal(cfg.secure, true);
      return {
        async sendMail() {
          smtpSent = true;
          return { messageId: 'smtp-1' };
        },
      };
    },
  });
  assert.equal(smtpSent, true);
  assert.equal(smtpResult.deliveryMode, 'SMTP');

  assert.throws(
    () => loadConfig({
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/take_over_test',
      JWT_SECRET: secret,
      SMTP_PORT: '99999',
    }),
    /SMTP_PORT/
  );
  assert.throws(
    () => loadConfig({
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/take_over_test',
      JWT_SECRET: secret,
      EMAIL_WEBHOOK_URL: 'ftp://invalid-webhook.local',
    }),
    /EMAIL_WEBHOOK_URL/
  );

  // Exercise updateDraft optional fields and approveAndSendEmail edge branches
  t.mock.method(db, 'query', async (sql) => {
    const text = String(sql);
    if (text.includes('FROM email_drafts WHERE id::text')) {
      return { rows: [{ id: draftId, user_id: ownerId, status: 'DRAFT', subject: 'S' }] };
    }
    if (text.includes('UPDATE email_drafts')) {
      return { rows: [{ id: draftId, subject: 'S2', status: 'DRAFT' }] };
    }
    return { rows: [] };
  });
  const fullUpdate = createMockRes();
  await emailController.updateDraft(
    {
      params: { id: draftId },
      user: ownerUser,
      body: {
        recipientEmail: 'new@uni.edu',
        recipientName: 'Prof',
        subject: 'S2',
        body: 'B2',
        category: 'GENERAL',
      },
    },
    fullUpdate
  );
  assert.equal(fullUpdate.statusCode, 200);

  t.mock.method(db.pool, 'connect', async () => ({
    async query(sql) {
      if (String(sql).includes('FROM email_drafts')) {
        return { rows: [{ id: draftId, user_id: ownerId, recipient_email: 'invalid', subject: '', body: '', status: 'DRAFT' }] };
      }
      return { rows: [] };
    },
    release() {},
  }));
  const invalidDraftSend = createMockRes();
  await emailController.approveAndSendEmail(
    { params: { id: draftId }, user: ownerUser, body: { approved: true } },
    invalidDraftSend
  );
  assert.equal(invalidDraftSend.statusCode, 400);

  t.mock.method(db.pool, 'connect', async () => ({
    async query(sql) {
      if (String(sql).includes('FROM email_drafts')) {
        return { rows: [{ id: draftId, user_id: ownerId, recipient_email: 'a@b.com', subject: 'S', body: 'B', status: 'SENT' }] };
      }
      return { rows: [] };
    },
    release() {},
  }));
  const alreadySent = createMockRes();
  await emailController.approveAndSendEmail(
    { params: { id: draftId }, user: ownerUser, body: { approved: true } },
    alreadySent
  );
  assert.equal(alreadySent.statusCode, 409);
});

