const test = require('node:test');
const assert = require('node:assert/strict');
const { getTool } = require('../src/services/toolRegistry');
const { evaluateToolPolicy, DECISIONS } = require('../src/services/policyEngine');
const { planWithAi } = require('../src/services/aiPlannerAdapter');

test('policyEngine allows generate_diagram and generate_image for all roles', () => {
  for (const role of ['STUDENT', 'PROFESSOR', 'PROFESSIONAL']) {
    const diagPolicy = evaluateToolPolicy({ toolName: 'generate_diagram', role });
    assert.equal(diagPolicy.decision, DECISIONS.ALLOW);

    const imgPolicy = evaluateToolPolicy({ toolName: 'generate_image', role });
    assert.equal(imgPolicy.decision, DECISIONS.ALLOW);
  }
});

test('generate_diagram strips mermaid fences, handles defaults, and validates required code', async () => {
  const tool = getTool('generate_diagram');
  assert.ok(tool);

  const res = await tool.execute({
    input: {
      title: 'DevSecOps Flow',
      mermaidCode: '```mermaid\nflowchart TD\n  A[Commit] --> B[CI]\n```',
      explanation: 'Pipeline overview',
    },
  });
  assert.equal(res.title, 'DevSecOps Flow');
  assert.equal(res.mermaidCode, 'flowchart TD\n  A[Commit] --> B[CI]');
  assert.equal(res.explanation, 'Pipeline overview');

  const defaults = await tool.execute({
    input: { mermaidCode: 'graph LR\n  A --> B' },
  });
  assert.equal(defaults.title, 'Workspace Diagram');
  assert.equal(defaults.explanation, '');

  await assert.rejects(
    () => tool.execute({ input: { title: 'Empty' } }),
    /Mermaid diagram code is required/
  );
});

test('generate_image validates prompt and returns resilient fallback image URL', async () => {
  const tool = getTool('generate_image');
  assert.ok(tool);

  await assert.rejects(
    () => tool.execute({ input: { title: 'Missing prompt' } }),
    /Image prompt is required/
  );

  const res = await tool.execute({
    input: {
      title: 'DevSecOps Cover',
      prompt: 'Clean minimal DevSecOps architecture illustration',
    },
  });
  assert.equal(res.title, 'DevSecOps Cover');
  assert.ok(res.imageUrl.startsWith('https://image.pollinations.ai/prompt/'));

  const untitled = await tool.execute({
    input: { prompt: 'Abstract geometric network' },
  });
  assert.equal(untitled.title, 'Generated Image');
});

test('planWithAi retries without response_format when provider returns HTTP 400', async () => {
  let calls = 0;
  const mockFetch = async (_url, init) => {
    calls += 1;
    const parsed = JSON.parse(init.body);
    if (calls === 1) {
      assert.ok(parsed.response_format);
      return { ok: false, status: 400, text: async () => 'response_format unsupported' };
    }
    assert.equal(parsed.response_format, undefined);
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              supported: true,
              intent: 'GENERATE_DIAGRAM',
              interpretation: 'Generate architecture diagram',
              steps: [{
                tool: 'generate_diagram',
                summary: 'Draw DevSecOps pipeline',
                input: { title: 'CI/CD', mermaidCode: 'flowchart TD\nA-->B', explanation: 'Flow' },
              }],
            }),
          },
        }],
      }),
    };
  };

  const plan = await planWithAi({
    request: 'Draw a CI/CD diagram',
    role: 'STUDENT',
    aiConfig: { aiApiUrl: 'https://integrate.api.nvidia.com/v1/chat/completions', aiModel: 'qwen/qwen4-35b-a3b', aiApiKey: 'test-key' },
    fetchImpl: mockFetch,
    options: { maxRetries: 3, retryDelayMs: 1 },
  });

  assert.equal(calls, 2);
  assert.equal(plan.steps[0].tool, 'generate_diagram');
});
