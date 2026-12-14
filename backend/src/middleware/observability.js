const client = require('prom-client');

const register = new client.Registry();

client.collectDefaultMetrics({
  register,
  labels: { service: 'take-over-backend' },
});

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests processed by the backend API',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2.5, 5],
  registers: [register],
});

const agentExecutionsTotal = new client.Counter({
  name: 'agent_executions_total',
  help: 'Total number of AI agent execution events by intent and status',
  labelNames: ['intent', 'status'],
  registers: [register],
});

const agentPolicyDecisionsTotal = new client.Counter({
  name: 'agent_policy_decisions_total',
  help: 'Total number of Policy Engine evaluations by decision (ALLOW, APPROVAL_REQUIRED, DENY)',
  labelNames: ['decision'],
  registers: [register],
});

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function normalizeRoute(req) {
  if (req.route && req.route.path) {
    const base = req.baseUrl || '';
    const routePath = typeof req.route.path === 'string' ? req.route.path : '';
    return `${base}${routePath === '/' ? '' : routePath}` || '/';
  }
  const rawPath = (req.originalUrl || req.url || '/').split('?')[0];
  return rawPath.replace(UUID_REGEX, ':id').replace(/\/\d+/g, '/:id');
}

function isTestRunnerActive() {
  return Boolean(
    process.env.NODE_ENV === 'test' ||
    process.env.NODE_TEST_CONTEXT ||
    process.execArgv.includes('--test') ||
    process.argv.includes('--test')
  );
}

function metricsAndLoggingMiddleware(req, res, next) {
  const startHrTime = process.hrtime.bigint();

  res.on('finish', () => {
    const durationNs = Number(process.hrtime.bigint() - startHrTime);
    const durationSeconds = durationNs / 1e9;
    const durationMs = Math.round((durationNs / 1e6) * 100) / 100;
    const route = normalizeRoute(req);
    const status = String(res.statusCode);
    const method = req.method;

    if (route !== '/metrics') {
      httpRequestsTotal.inc({ method, route, status });
      httpRequestDurationSeconds.observe({ method, route, status }, durationSeconds);
    }

    if (!isTestRunnerActive() && route !== '/metrics') {
      const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        service: 'take-over-backend',
        method,
        path: (req.originalUrl || req.url || '/').split('?')[0],
        route,
        status: res.statusCode,
        durationMs,
      }));
    }
  });

  next();
}

async function metricsHandler(req, res) {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to collect Prometheus metrics', error: error.message });
  }
}

function recordAgentExecution(intent, status) {
  agentExecutionsTotal.inc({
    intent: String(intent || 'UNKNOWN').slice(0, 60),
    status: String(status || 'UNKNOWN').slice(0, 30),
  });
}

function recordPolicyDecision(decision) {
  agentPolicyDecisionsTotal.inc({
    decision: String(decision || 'UNKNOWN'),
  });
}

module.exports = {
  register,
  metricsAndLoggingMiddleware,
  metricsHandler,
  recordAgentExecution,
  recordPolicyDecision,
};
