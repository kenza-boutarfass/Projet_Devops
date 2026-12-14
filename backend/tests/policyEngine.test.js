const test = require('node:test');
const assert = require('node:assert/strict');
const { DECISIONS, evaluateToolPolicy, evaluatePlanPolicy } = require('../src/services/policyEngine');
const { planTaskRequest, buildValidatedPlan } = require('../src/services/agentPlanner');
const { getTool, listRegisteredTools } = require('../src/services/toolRegistry');

test('policy engine allows read-only tools without approval', () => {
  const res = evaluateToolPolicy({ role: 'STUDENT', toolName: 'list_tasks' });
  assert.equal(res.decision, DECISIONS.ALLOW);
  assert.equal(res.requiresApproval, false);

  const projRes = evaluateToolPolicy({ role: 'PROFESSOR', toolName: 'read_project_summary' });
  assert.equal(projRes.decision, DECISIONS.ALLOW);
  assert.equal(projRes.requiresApproval, false);
});

test('policy engine requires human approval for task mutations and email drafts', () => {
  for (const toolName of ['create_task', 'update_task_status', 'add_task_checklist', 'draft_email']) {
    const res = evaluateToolPolicy({ role: 'PROFESSIONAL', toolName });
    assert.equal(res.decision, DECISIONS.APPROVAL_REQUIRED);
    assert.equal(res.requiresApproval, true);
  }
});

test('policy engine denies unregistered tools, destructive tools, and unauthorized roles', () => {
  const unknown = evaluateToolPolicy({ role: 'STUDENT', toolName: 'hack_server' });
  assert.equal(unknown.decision, DECISIONS.DENY);

  const destructive = evaluateToolPolicy({ role: 'PROFESSIONAL', toolName: 'delete_all_data' });
  assert.equal(destructive.decision, DECISIONS.DENY);

  const profDelete = evaluateToolPolicy({
    role: 'PROFESSOR',
    toolName: 'delete_task',
    input: { taskId: '123' },
  });
  assert.equal(profDelete.decision, DECISIONS.DENY);
});

test('plan policy blocks any plan containing a denied step and requires approval if any step needs it', () => {
  const blocked = evaluatePlanPolicy('STUDENT', [
    { index: 0, tool: 'list_tasks', input: {} },
    { index: 1, tool: 'execute_shell', input: { cmd: 'rm -rf /' } },
  ]);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.deniedStep.tool, 'execute_shell');

  const mixed = evaluatePlanPolicy('STUDENT', [
    { index: 0, tool: 'list_tasks', input: {} },
    { index: 1, tool: 'create_task', input: { title: 'Test' } },
  ]);
  assert.equal(mixed.allowed, true);
  assert.equal(mixed.requiresApproval, true);
});

test('planner supports ALLOW read-only plans and APPROVAL_REQUIRED email drafts', () => {
  const listPlan = planTaskRequest('List my tasks', 'STUDENT');
  assert.equal(listPlan.intent, 'LIST_TASKS');
  assert.equal(listPlan.requiresApproval, false);
  assert.equal(listPlan.steps[0].policyDecision, DECISIONS.ALLOW);

  const emailPlan = planTaskRequest('Draft an email to prof@uni.edu about DevOps TP', 'STUDENT');
  assert.equal(emailPlan.intent, 'DRAFT_EMAIL');
  assert.equal(emailPlan.requiresApproval, true);
  assert.equal(emailPlan.steps[0].tool, 'draft_email');
  assert.equal(emailPlan.steps[0].input.to, 'prof@uni.edu');
});

test('buildValidatedPlan rejects policy-denied steps before execution', () => {
  assert.throws(
    () => buildValidatedPlan({
      intent: 'DANGEROUS',
      interpretation: 'Should be blocked',
      role: 'STUDENT',
      steps: [{ index: 0, tool: 'delete_all_data', input: {} }],
    }),
    (err) => err.code === 'POLICY_DENIED'
  );
});

test('tool registry exposes all allowlisted tools', () => {
  const names = listRegisteredTools().map((t) => t.name);
  for (const expected of ['list_tasks', 'read_project_summary', 'create_task', 'update_task_status', 'add_task_checklist', 'draft_email', 'delete_task']) {
    assert.ok(names.includes(expected), `Missing tool: ${expected}`);
    assert.ok(getTool(expected));
  }
});
