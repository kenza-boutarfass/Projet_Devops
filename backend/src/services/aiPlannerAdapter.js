const { listRegisteredTools } = require('./toolRegistry');
const { buildValidatedPlan } = require('./agentPlanner');

const TOOL_INPUT_SCHEMAS = {
  answer_question: '{ "answer": "<clear structured explanation/summary in the user language>", "sources": ["<documentTitle>"] }',
  generate_diagram: '{ "title": "<diagram title>", "mermaidCode": "<valid Mermaid syntax e.g. flowchart TD\\n  A[Start] --> B[End]>", "explanation": "<2-3 sentence explanation in the user language>" }',
  generate_image: '{ "title": "<short image title>", "prompt": "<detailed English visual prompt for FLUX.1 image generation>" }',
  generate_document: '{ "title": "...", "format": "pdf"|"md", "content": "<full well-structured markdown content for the PDF/document>" }',
  run_multi_agent_mission: '{ "missionTitle": "<mission title>", "executiveSummary": "<concise overview in user language>", "researchQuery": "<keywords>", "sources": ["<docTitle>"], "tasks": [{ "title": "...", "description": "...", "priority": "HIGH"|"MEDIUM"|"LOW", "checklist": ["step 1", "step 2"] }], "document": { "title": "...", "format": "pdf", "content": "<full markdown report>" }, "diagram": { "title": "...", "mermaidCode": "<valid Mermaid flowchart/mindmap>", "explanation": "..." }, "email"?: { "to": "email@domain", "subject": "...", "body": "...", "category": "GENERAL" } }',
  search_documents: '{ "query": "<keywords>", "limit": 4 }',
  list_tasks: '{ "limit": 10, "status"?: "PENDING"|"IN_PROGRESS"|"COMPLETED"|"FAILED" }',
  read_project_summary: '{ "limit": 10 }',
  create_task: '{ "title": "...", "description": "...", "priority": "LOW"|"MEDIUM"|"HIGH", "checklist": ["concrete step 1", "concrete step 2", "concrete step 3"] }',
  update_task_status: '{ "taskId": "<uuid from context>", "status": "PENDING"|"IN_PROGRESS"|"COMPLETED"|"FAILED" }',
  add_task_checklist: '{ "taskId": "<uuid from context>", "items": ["step 1", "step 2"] }',
  draft_email: '{ "to": "email@domain", "subject": "...", "body": "...", "category": "PROFESSOR_INQUIRY|TEAMMATE_FOLLOWUP|CLASS_ANNOUNCEMENT|PROJECT_FEEDBACK|STATUS_UPDATE|STAKEHOLDER_COMM|GENERAL" }',
  send_email: '{ "to": "email@domain", "subject": "...", "body": "...", "category": "PROFESSOR_INQUIRY|TEAMMATE_FOLLOWUP|CLASS_ANNOUNCEMENT|PROJECT_FEEDBACK|STATUS_UPDATE|STAKEHOLDER_COMM|GENERAL" }',
  delete_task: '{ "taskId": "<uuid from context>" }',
};

function isAiConfigured(aiConfig) {
  return Boolean(aiConfig && typeof aiConfig.aiApiUrl === 'string' && aiConfig.aiApiUrl.trim().length > 0);
}

function extractJsonObject(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('AI planner returned an empty response');
  }

  let cleaned = rawText.trim();

  // 1. Try direct JSON.parse first so inner code fences (e.g. ```java ... ```) inside strings are never mangled
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct;
    }
  } catch {
    // Fall through to fence/brace extraction
  }

  // 2. Strip ONLY an outer markdown code fence anchored at start and end
  const outerFenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (outerFenceMatch) {
    cleaned = outerFenceMatch[1].trim();
    try {
      const unfenced = JSON.parse(cleaned);
      if (unfenced && typeof unfenced === 'object' && !Array.isArray(unfenced)) {
        return unfenced;
      }
    } catch {
      // Fall through to brace extraction
    }
  }

  // 3. Fallback: extract from first '{' to last '}'
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    throw new Error('AI planner response did not contain a JSON object');
  }

  const jsonSlice = cleaned.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(jsonSlice);
  } catch (err) {
    throw new Error(`AI planner returned invalid JSON: ${err.message}`);
  }
}

const ROLE_INSTRUCTIONS = {
  STUDENT: 'Mode: Take Over My Study (Student). Help the student organize courses, revise uploaded PDFs, plan TP/exam checklists, and draft emails to professors.',
  PROFESSOR: 'Mode: Take Over My Teaching (Professor). You are assisting a university professor—never treat them as a student. Help them design TD/TP exercises, answer keys (corriges), grading rubrics from their uploaded course PDFs (using answer_question or create_task), supervise student projects (read_project_summary), and draft announcements to students.',
  PROFESSIONAL: 'Mode: Take Over My Work (Professional). Help the professional manage procedures, generate weekly project status summaries, plan deliverables, and draft stakeholder emails.',
};

function buildSystemPrompt(role, workspaceContext = {}) {
  const registeredTools = listRegisteredTools();
  const toolsText = registeredTools
    .map((tool) => {
      const schema = TOOL_INPUT_SCHEMAS[tool.name] || '{}';
      return `- ${tool.name}: ${tool.purpose} | input: ${schema}`;
    })
    .join('\n');

  const compactTasks = (workspaceContext.tasks || []).slice(0, 10).map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
  }));
  const compactProjects = (workspaceContext.projects || []).slice(0, 5).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
  }));
  const compactExcerpts = (workspaceContext.documentExcerpts || []).slice(0, 6).map((d) => ({
    document: d.document_title,
    excerpt: String(d.content || '').slice(0, 900),
  }));

  return [
    `You are the planning module for "Take Over My Work", a secure workspace agent.`,
    `Authenticated user role: ${role || 'STUDENT'}.`,
    ROLE_INSTRUCTIONS[role] || ROLE_INSTRUCTIONS.STUDENT,
    `Available allowlisted tools (choose ONLY from these):`,
    toolsText,
    ``,
    `User workspace context:`,
    JSON.stringify({ tasks: compactTasks, projects: compactProjects, documentExcerpts: compactExcerpts }),
    ``,
    `Rules (choose the RIGHT tool—do NOT default everything to create_task):`,
    `- ALWAYS reply in the exact same language as the user’s request (e.g. French if the user writes in French, English if in English, Arabic if in Arabic).`,
    `- If the user asks for a complex multi-step mission, "take over" a project/exam/PDF end-to-end, or asks for MULTIPLE deliverables together (e.g. tasks + PDF report + diagram + email), ALWAYS map it to run_multi_agent_mission and populate all requested sub-agent outputs concisely (2-3 tasks with 2-3 checklist items, a crisp 150-250 word markdown report, a compact 5-6 node Mermaid diagram, and an optional concise email draft) so the response stays fast.`,
    `- If the user asks to generate, create, or draw an image, illustration, poster, cover, or visual (not a technical flowchart/architecture diagram), ALWAYS map it to generate_image with a rich, descriptive English prompt in input.prompt.`,
    `- If the user asks for a diagram, schema, flowchart, architecture diagram, sequence diagram, ER diagram, or mindmap (e.g. "schéma", "diagramme", "architecture", "mindmap", "organigramme"), ALWAYS map it to generate_diagram with clean, valid Mermaid syntax in input.mermaidCode (quote labels containing special characters like parentheses).`,
    `- If the user asks to generate, create, write, or export a PDF, document, TD, TP, exam, answer key (corrigé), study guide, or report, ALWAYS map it to generate_document (set format="pdf" unless they ask for markdown, and write the complete, structured content in input.content—even if documentExcerpts is empty, create high-quality relevant content for the requested topic).`,
    `- If the user asks to explain, summarize, or answer a question without asking for a downloadable file or task, map it to answer_question and write a clear, structured answer in input.answer grounded in documentExcerpts.`,
    `- ONLY use create_task when the user explicitly wants to create/track a task, todo, reminder, or checklist (include 3 to 7 concrete items in input.checklist).`,
    `- If the user asks to SEND an email (e.g. "send an email to...", "envoie un email à..."), map it to send_email and write a natural, polite, complete email body (not a generic template).`,
    `- If the user asks to only draft, write, or prepare an email without sending, map it to draft_email and write a natural, polite, complete, ready-to-send email subject and body tailored to the prompt and workspace context.`,
    `- If the user asks to view/list/check their tasks or projects, map it to list_tasks or read_project_summary.`,
    `- Only use search_documents if the user explicitly asks to search raw matching excerpts.`,
    `- Only return supported=false if the request is completely unrelated to workspace tasks, documents, projects, or emails (e.g. transferring money or running shell commands).`,
    ``,
    `Respond with ONLY a single valid JSON object (no prose outside JSON).`,
    `If supported, return:`,
    `{ "supported": true, "intent": "<UPPER_SNAKE_CASE>", "interpretation": "<1 short sentence>", "steps": [{ "tool": "<tool_name>", "summary": "<short action summary>", "input": {} }] }`,
    `If unsupported, return:`,
    `{ "supported": false, "reason": "<short explanation>" }`,
  ].join('\n');
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_AI_RETRIES = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function planWithAi({ request, role, workspaceContext = {}, aiConfig, fetchImpl = fetch, options = {} }) {
  if (!isAiConfigured(aiConfig)) {
    const err = new Error('AI planner URL is not configured');
    err.code = 'AI_UNAVAILABLE';
    throw err;
  }

  const model = aiConfig.aiModel || 'qwen2.5:3b';
  const timeoutMs = aiConfig.aiTimeoutMs || 45000;
  const maxAttempts = typeof options.maxRetries === 'number' ? Math.max(1, options.maxRetries) : MAX_AI_RETRIES;
  const baseDelayMs = typeof options.retryDelayMs === 'number' ? options.retryDelayMs : 800;

  const headers = { 'Content-Type': 'application/json' };
  if (aiConfig.aiApiKey) {
    headers.Authorization = `Bearer ${aiConfig.aiApiKey}`;
  }

  const basePayload = {
    model,
    temperature: 0.1,
    max_tokens: 1800,
    messages: [
      { role: 'system', content: buildSystemPrompt(role, workspaceContext) },
      { role: 'user', content: request },
    ],
  };

  let useJsonMode = true;
  let response;
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const requestBody = JSON.stringify(
      useJsonMode ? { ...basePayload, response_format: { type: 'json_object' } } : basePayload
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      response = await fetchImpl(aiConfig.aiApiUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: requestBody,
      });
    } catch (error) {
      lastError = new Error(
        error.name === 'AbortError'
          ? `AI planner timed out after ${timeoutMs}ms`
          : `AI planner unreachable: ${error.message}`
      );
      lastError.code = 'AI_UNAVAILABLE';
      clearTimeout(timer);
      if (error.name !== 'AbortError' && attempt < maxAttempts) {
        await sleep(baseDelayMs * attempt);
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }

    if (response.ok) {
      break;
    }

    // Some OpenAI-compatible endpoints (including Gemini variants) reject response_format: json_object with HTTP 400
    if (response.status === 400 && useJsonMode) {
      useJsonMode = false;
      continue;
    }

    let providerDetail = '';
    try {
      const errText = await response.text();
      if (errText) providerDetail = `: ${errText.slice(0, 180)}`;
    } catch {
      // ignore body read error
    }

    lastError = new Error(`AI provider returned HTTP ${response.status}${providerDetail}`);
    lastError.code = 'AI_UNAVAILABLE';
    if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxAttempts) {
      await sleep(baseDelayMs * attempt);
      continue;
    }
    throw lastError;
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    const err = new Error('AI provider returned non-JSON HTTP payload');
    err.code = 'AI_UNAVAILABLE';
    throw err;
  }

  const content = payload?.choices?.[0]?.message?.content;
  const parsed = extractJsonObject(content);

  if (parsed.supported === false) {
    const err = new Error(parsed.reason || 'Request is not supported by available workspace tools');
    err.code = 'UNSUPPORTED_AI_REQUEST';
    throw err;
  }

  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw new Error('AI planner returned no executable steps');
  }

  const firstStep = parsed.steps[0];
  if (!firstStep || typeof firstStep.tool !== 'string' || !firstStep.tool.trim()) {
    throw new Error('AI planner step is missing a valid tool name');
  }

  const normalizedSteps = [{
    index: 0,
    tool: firstStep.tool.trim(),
    summary: typeof firstStep.summary === 'string' && firstStep.summary.trim()
      ? firstStep.summary.trim().slice(0, 300)
      : `Execute ${firstStep.tool.trim()}`,
    input: firstStep.input && typeof firstStep.input === 'object' && !Array.isArray(firstStep.input)
      ? firstStep.input
      : {},
  }];

  const intent = typeof parsed.intent === 'string' && parsed.intent.trim()
    ? parsed.intent.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 80)
    : 'AI_PLANNED_ACTION';

  const interpretation = typeof parsed.interpretation === 'string' && parsed.interpretation.trim()
    ? parsed.interpretation.trim().slice(0, 300)
    : `Execute ${normalizedSteps[0].tool} in your workspace.`;

  const validatedPlan = buildValidatedPlan({
    intent,
    interpretation,
    role,
    steps: normalizedSteps,
    options,
  });

  return {
    ...validatedPlan,
    plannerSource: 'ai',
    plannerModel: model,
  };
}

async function checkAiHealth(aiConfig, fetchImpl = fetch) {
  if (!isAiConfigured(aiConfig)) {
    return {
      configured: false,
      provider: 'deterministic',
      model: null,
      reachable: false,
    };
  }

  const parsedUrl = new URL(aiConfig.aiApiUrl);
  const isOllama = ['localhost', '127.0.0.1'].includes(parsedUrl.hostname) && parsedUrl.port === '11434';
  const provider = isOllama ? 'ollama' : parsedUrl.hostname;
  const model = aiConfig.aiModel || 'qwen2.5:3b';

  if (!isOllama) {
    return {
      configured: true,
      provider,
      model,
      reachable: true,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const tagsUrl = `${parsedUrl.protocol}//${parsedUrl.host}/api/tags`;
    const res = await fetchImpl(tagsUrl, { method: 'GET', signal: controller.signal });
    if (!res.ok) {
      return { configured: true, provider, model, reachable: false, modelInstalled: false };
    }
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models.map((m) => m.name) : [];
    const modelInstalled = models.some((name) => name === model || name.startsWith(`${model}:`));
    return {
      configured: true,
      provider,
      model,
      reachable: true,
      modelInstalled,
    };
  } catch {
    return {
      configured: true,
      provider,
      model,
      reachable: false,
      modelInstalled: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  isAiConfigured,
  extractJsonObject,
  buildSystemPrompt,
  planWithAi,
  checkAiHealth,
};
