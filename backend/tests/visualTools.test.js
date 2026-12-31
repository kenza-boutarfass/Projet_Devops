const test = require('node:test');
const assert = require('node:assert/strict');
const { getTool } = require('../src/services/toolRegistry');
const { evaluatePolicy, DECISIONS } = require('../src/services/policyEngine');

test('policyEngine allows generate_diagram and generate_image for all roles', () => {
  for (const role of ['STUDENT', 'PROFESSOR', 'PROFESSIONAL']) {
    const diagPolicy = evaluatePolicy({ tool: 'generate_diagram', role });
    assert.equal(diagPolicy.decision, DECISIONS.ALLOW);

    const imgPolicy = evaluatePolicy({ tool: 'generate_image', role });
    assert.equal(imgPolicy.decision, DECISIONS.ALLOW);
  }
});

test('generate_diagram strips mermaid fences and validates required code', async () => {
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
});
