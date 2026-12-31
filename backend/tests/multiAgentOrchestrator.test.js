const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateToolPolicy, DECISIONS } = require('../src/services/policyEngine');
const { getTool } = require('../src/services/toolRegistry');
const { SUB_AGENT_REGISTRY, executeMultiAgentMission } = require('../src/services/multiAgentOrchestrator');
const { planTaskRequest, computePlanHash } = require('../src/services/agentPlanner');

test('policyEngine requires human approval for run_multi_agent_mission across all roles', () => {
  for (const role of ['STUDENT', 'PROFESSOR', 'PROFESSIONAL']) {
    const res = evaluateToolPolicy({ role, toolName: 'run_multi_agent_mission' });
    assert.equal(res.decision, DECISIONS.APPROVAL_REQUIRED);
    assert.equal(res.requiresApproval, true);
  }
  assert.equal(SUB_AGENT_REGISTRY.length, 4);
});

test('run_multi_agent_mission executes all 4 sub-agents and returns full trace and deliverables', async () => {
  const tool = getTool('run_multi_agent_mission');
  assert.ok(tool);
  assert.equal(tool.requiresApproval, true);

  const queries = [];
  const fakeClient = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (/INSERT INTO tasks/i.test(sql)) {
        return {
          rows: [{
            id: `task-${queries.length}`,
            title: params[2],
            priority: params[4],
            status: 'PENDING',
            checklist: JSON.parse(params[5]),
          }],
        };
      }
      if (/INSERT INTO generated_artifacts/i.test(sql)) {
        return {
          rows: [{
            id: 'art-1',
            title: params[2],
            format: params[3],
            created_at: new Date().toISOString(),
          }],
        };
      }
      if (/INSERT INTO email_drafts/i.test(sql)) {
        return {
          rows: [{
            id: 'draft-1',
            category: params[3],
            recipient_email: params[4],
            subject: params[5],
            body: params[6],
          }],
        };
      }
      return { rows: [] };
    },
  };

  const result = await tool.execute({
    client: fakeClient,
    userId: 'user-1',
    role: 'STUDENT',
    executionId: 'exec-1',
    input: {
      missionTitle: 'DevOps Defense Prep',
      executiveSummary: 'Full defense preparation plan orchestrated by 4 sub-agents.',
      sources: ['DevOps_Course.pdf'],
      tasks: [
        { title: 'Review Terraform IaC', description: 'Check modules', priority: 'HIGH', checklist: ['Init', 'Validate'] },
        { title: 'Practice live demo', description: 'Run smoke tests', priority: 'INVALID', checklist: [{ text: 'Check Gmail' }] },
      ],
      document: {
        title: 'DevOps Defense Study Guide',
        format: 'pdf',
        content: '# Defense Guide\nAll key points covered.',
      },
      diagram: {
        title: 'CI/CD Pipeline',
        mermaidCode: '```mermaid\nflowchart TD\n  A[Commit] --> B[Deploy]\n```',
        explanation: 'Automated pipeline.',
      },
      email: {
        to: 'prof@uni.edu',
        subject: 'Defense readiness update',
        body: 'Hello Professor, our DevSecOps platform is ready.',
      },
    },
  });

  assert.equal(result.multiAgent, true);
  assert.equal(result.missionTitle, 'DevOps Defense Prep');
  assert.equal(result.subAgents.length, 4);
  assert.ok(result.subAgents.every((a) => a.status === 'COMPLETED'));
  assert.equal(result.tasks.length, 2);
  assert.equal(result.tasks[0].priority, 'HIGH');
  assert.equal(result.tasks[1].priority, 'MEDIUM');
  assert.equal(result.artifact.artifactId, 'art-1');
  assert.equal(result.diagram.title, 'CI/CD Pipeline');
  assert.ok(result.diagram.mermaidCode.startsWith('flowchart TD'));
  assert.equal(result.emailDraft.draftId, 'draft-1');
  assert.equal(result.emailDraft.to, 'prof@uni.edu');
});

test('executeMultiAgentMission handles skipped sub-agents and preview mode without DB client', async () => {
  const result = await executeMultiAgentMission({
    input: {
      tasks: [{ title: '' }, { title: 'Preview task', priority: 'LOW', checklist: ['Step 1'] }],
      document: { title: 'Preview MD', format: 'md', content: 'Hello' },
    },
  });

  assert.equal(result.multiAgent, true);
  assert.equal(result.tasks.length, 1);
  assert.equal(result.artifact.format, 'md');
  assert.equal(result.diagram, null);
  assert.equal(result.emailDraft, null);
  assert.equal(result.subAgents.find((a) => a.id === 'communicator').status, 'SKIPPED');

  const emptyResult = await executeMultiAgentMission({ input: {} });
  assert.equal(emptyResult.subAgents.find((a) => a.id === 'planner').status, 'SKIPPED');
  assert.equal(emptyResult.subAgents.find((a) => a.id === 'architect').status, 'SKIPPED');
});

test('planTaskRequest builds a signed run_multi_agent_mission plan for complex take-over prompts', () => {
  const plan = planTaskRequest(
    'Take over my DevOps defense prep: create tasks, report, diagram, and draft email to prof@uni.edu',
    'STUDENT',
    { workspaceContext: { documentExcerpts: [{ document_title: 'DevOps.pdf', content: 'CI/CD and Terraform' }] } }
  );

  assert.equal(plan.intent, 'RUN_MULTI_AGENT_MISSION');
  assert.equal(plan.requiresApproval, true);
  assert.match(plan.planHash, /^[a-f0-9]{64}$/);
  assert.equal(plan.steps[0].tool, 'run_multi_agent_mission');
  assert.equal(plan.steps[0].input.tasks.length, 2);
  assert.equal(plan.steps[0].input.email.to, 'prof@uni.edu');

  // Simulate PostgreSQL JSONB reordering object keys inside arrays
  const reorderedSteps = JSON.parse(JSON.stringify(plan.steps));
  reorderedSteps[0].input.tasks = reorderedSteps[0].input.tasks.map((t) => ({
    priority: t.priority,
    checklist: t.checklist,
    title: t.title,
    description: t.description,
  }));
  assert.equal(computePlanHash(reorderedSteps, plan.intent), plan.planHash);
});
