const test = require('node:test');
const assert = require('node:assert/strict');
const { planWithAi, checkAiHealth } = require('../src/services/aiPlannerAdapter');
const { planRequestAsync } = require('../src/services/agentPlanner');
const { DECISIONS } = require('../src/services/policyEngine');

function createMockFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

test('Ollama AI request omits Authorization header, validates via Policy Engine, and signs planHash', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'CREATE_TASK',
            interpretation: 'Create a DevOps task for the student.',
            steps: [{
              tool: 'create_task',
              summary: 'Create task: Study Docker Compose',
              input: { title: 'Study Docker Compose', description: 'Prepare TP', priority: 'HIGH' },
            }],
          }),
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'Add a high priority task to study Docker Compose',
    role: 'STUDENT',
    workspaceContext: { tasks: [], projects: [] },
    aiConfig: {
      aiApiUrl: 'http://localhost:11434/v1/chat/completions',
      aiModel: 'qwen2.5:3b',
      aiApiKey: '',
      aiTimeoutMs: 5000,
    },
    fetchImpl: mockFetch,
  });

  assert.equal(mockFetch.calls.length, 1);
  assert.equal(mockFetch.calls[0].init.headers.Authorization, undefined);
  assert.equal(plan.plannerSource, 'ai');
  assert.equal(plan.plannerModel, 'qwen2.5:3b');
  assert.equal(plan.requiresApproval, true);
  assert.equal(plan.steps[0].policyDecision, DECISIONS.APPROVAL_REQUIRED);
  assert.match(plan.planHash, /^[a-f0-9]{64}$/);
});

test('Cloud API request sends Bearer Authorization header when aiApiKey is set', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'LIST_TASKS',
            interpretation: 'List user tasks.',
            steps: [{ tool: 'list_tasks', summary: 'List tasks', input: { limit: 5 } }],
          }),
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'What tasks do I have?',
    role: 'PROFESSIONAL',
    aiConfig: {
      aiApiUrl: 'https://api.groq.com/openai/v1/chat/completions',
      aiModel: 'llama-3.1-8b-instant',
      aiApiKey: 'test-cloud-provider-token',
      aiTimeoutMs: 5000,
    },
    fetchImpl: mockFetch,
  });

  assert.equal(mockFetch.calls[0].init.headers.Authorization, 'Bearer test-cloud-provider-token');
  assert.equal(plan.requiresApproval, false);
  assert.equal(plan.steps[0].policyDecision, DECISIONS.ALLOW);
});

test('Parses markdown-fenced JSON response cleanly', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: '```json\n{"supported":true,"intent":"READ_PROJECTS","interpretation":"Read projects","steps":[{"tool":"read_project_summary","summary":"Read projects","input":{"limit":5}}]}\n```',
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'Show my projects',
    role: 'PROFESSOR',
    aiConfig: { aiApiUrl: 'http://localhost:11434/v1/chat/completions', aiModel: 'qwen2.5:3b' },
    fetchImpl: mockFetch,
  });

  assert.equal(plan.intent, 'READ_PROJECTS');
  assert.equal(plan.steps[0].tool, 'read_project_summary');
});

test('Policy Engine blocks forbidden tools proposed by AI and planRequestAsync does NOT fall back', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'RUN_SHELL',
            interpretation: 'Run shell command',
            steps: [{ tool: 'execute_shell', summary: 'Run rm -rf', input: { cmd: 'rm -rf /' } }],
          }),
        },
      }],
    }),
  }));

  await assert.rejects(
    () => planRequestAsync({
      request: 'Create a task to clean everything with shell',
      role: 'STUDENT',
      aiConfig: { aiApiUrl: 'http://localhost:11434/v1/chat/completions', aiModel: 'qwen2.5:3b' },
      fetchImpl: mockFetch,
    }),
    (err) => err.code === 'POLICY_DENIED'
  );
});

test('AI-returned supported=false throws UNSUPPORTED_AI_REQUEST and does NOT fall back', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: false,
            reason: 'Cannot transfer bank funds with workspace tools.',
          }),
        },
      }],
    }),
  }));

  await assert.rejects(
    () => planRequestAsync({
      request: 'Create a task to transfer money',
      role: 'PROFESSIONAL',
      aiConfig: { aiApiUrl: 'http://localhost:11434/v1/chat/completions', aiModel: 'qwen2.5:3b' },
      fetchImpl: mockFetch,
    }),
    (err) => err.code === 'UNSUPPORTED_AI_REQUEST'
  );
});

test('Unreachable AI endpoint falls back cleanly to deterministic planner', async () => {
  const failingFetch = createMockFetch(async () => {
    throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
  });

  const plan = await planRequestAsync({
    request: 'Create a task to review DevOps pipeline',
    role: 'STUDENT',
    aiConfig: { aiApiUrl: 'http://localhost:11434/v1/chat/completions', aiModel: 'qwen2.5:3b' },
    fetchImpl: failingFetch,
    options: { maxRetries: 1, retryDelayMs: 0 },
  });

  assert.equal(plan.plannerSource, 'deterministic_fallback');
  assert.equal(plan.intent, 'CREATE_TASK');
  assert.equal(plan.steps[0].tool, 'create_task');
  assert.equal(plan.steps[0].input.title, 'review DevOps pipeline');
});

test('checkAiHealth reports Ollama tags status when reachable', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({ models: [{ name: 'qwen2.5:3b' }] }),
  }));

  const health = await checkAiHealth(
    { aiApiUrl: 'http://localhost:11434/v1/chat/completions', aiModel: 'qwen2.5:3b' },
    mockFetch
  );
  assert.equal(health.configured, true);
  assert.equal(health.provider, 'ollama');
  assert.equal(health.reachable, true);
  assert.equal(health.modelInstalled, true);
});

test('create_task tool preserves auto-generated checklist items in plan', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'CREATE_TASK',
            interpretation: 'Create a POO Java revision plan with checklist.',
            steps: [{
              tool: 'create_task',
              summary: 'Create POO Java revision plan',
              input: {
                title: 'Revise POO Java',
                description: 'Study classes, objects, and constructors',
                priority: 'HIGH',
                checklist: ['Review Classes and Objects', 'Practice Constructors', 'Solve TP exercises'],
              },
            }],
          }),
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'Create a revision plan for POO Java',
    role: 'STUDENT',
    aiConfig: {
      aiApiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      aiModel: 'gemini-2.5-flash',
      aiApiKey: 'test-key',
    },
    fetchImpl: mockFetch,
  });

  assert.deepEqual(plan.steps[0].input.checklist, [
    'Review Classes and Objects',
    'Practice Constructors',
    'Solve TP exercises',
  ]);
});

test('generate_document tool plans PDF generation with APPROVAL_REQUIRED', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'GENERATE_DOCUMENT',
            interpretation: 'Generate a PDF of TD1 with answer key.',
            steps: [{
              tool: 'generate_document',
              summary: 'Generate TD1 POO Java PDF',
              input: {
                title: 'TD1 POO Java + Corrigé',
                format: 'pdf',
                content: '## Exercice 1\nCréer une classe Etudiant...',
              },
            }],
          }),
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'Create a PDF for TD1 POO Java with answer key',
    role: 'PROFESSOR',
    aiConfig: {
      aiApiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      aiModel: 'gemini-2.5-flash',
      aiApiKey: 'test-key',
    },
    fetchImpl: mockFetch,
  });

  assert.equal(plan.intent, 'GENERATE_DOCUMENT');
  assert.equal(plan.requiresApproval, true);
  assert.equal(plan.steps[0].tool, 'generate_document');
  assert.equal(plan.steps[0].policyDecision, DECISIONS.APPROVAL_REQUIRED);
  assert.equal(plan.steps[0].input.format, 'pdf');
});

test('extractJsonObject preserves JSON when generated document content contains markdown code fences', async () => {
  const mockFetch = createMockFetch(async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            supported: true,
            intent: 'GENERATE_DOCUMENT',
            interpretation: 'Generate Java TD PDF',
            steps: [{
              tool: 'generate_document',
              summary: 'Generate Java TD PDF',
              input: {
                title: 'TD1 Java',
                format: 'pdf',
                content: '## Exercice 1\n```java\npublic class Etudiant {\n  private String nom;\n}\n```',
              },
            }],
          }),
        },
      }],
    }),
  }));

  const plan = await planWithAi({
    request: 'Prepare a TD exercise with Java code',
    role: 'PROFESSOR',
    aiConfig: {
      aiApiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      aiModel: 'gemini-2.5-flash',
      aiApiKey: 'test-key',
    },
    fetchImpl: mockFetch,
  });

  assert.equal(plan.steps[0].tool, 'generate_document');
  assert.match(plan.steps[0].input.content, /public class Etudiant/);
});

test('planWithAi retries transient HTTP 503 responses and succeeds on retry', async () => {
  let attempt = 0;
  const flakyFetch = createMockFetch(async () => {
    attempt += 1;
    if (attempt < 2) {
      return { ok: false, status: 503 };
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              supported: true,
              intent: 'LIST_TASKS',
              interpretation: 'List tasks',
              steps: [{ tool: 'list_tasks', summary: 'List tasks', input: { limit: 5 } }],
            }),
          },
        }],
      }),
    };
  });

  const plan = await planWithAi({
    request: 'List my tasks',
    role: 'PROFESSOR',
    aiConfig: {
      aiApiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      aiModel: 'gemini-2.5-flash',
      aiApiKey: 'test-key',
    },
    fetchImpl: flakyFetch,
    options: { maxRetries: 3, retryDelayMs: 1 },
  });

  assert.equal(attempt, 2);
  assert.equal(plan.intent, 'LIST_TASKS');
});
