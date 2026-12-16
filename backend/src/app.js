const cors = require('cors');
const express = require('express');
const { config } = require('./config');
const { checkDbConnection, query } = require('./db');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const datasetRoutes = require('./routes/datasets');
const ruleRoutes = require('./routes/rules');
const contractRoutes = require('./routes/contracts');
const validationRoutes = require('./routes/validations');
const reportRoutes = require('./routes/reports');
const agentRoutes = require('./routes/agent');
const taskRoutes = require('./routes/tasks');
const documentRoutes = require('./routes/documents');
const emailRoutes = require('./routes/emails');
const { authenticate, requireRoles } = require('./middleware/auth');
const { metricsAndLoggingMiddleware, metricsHandler } = require('./middleware/observability');

const app = express();

app.use(cors({ origin: config.corsOrigins }));
app.use(express.json());
app.use(metricsAndLoggingMiddleware);

// Prometheus scrape target (Chapitre 7 Monitoring)
app.get('/metrics', metricsHandler);

// Routes d'authentification, projets, datasets, règles de qualité, contrats, validation et rapports
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects', datasetRoutes);
app.use('/api/projects', ruleRoutes);
app.use('/api/projects', contractRoutes);
app.use('/api/projects', validationRoutes);
app.use('/api/projects', reportRoutes);
app.use('/api/agent', agentRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/emails', emailRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  const dbHealth = await checkDbConnection();

  const isHealthy = dbHealth.connected;
  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    status: isHealthy ? 'healthy' : 'degraded',
    message: isHealthy
      ? 'Data Quality API and PostgreSQL are running'
      : 'API is running but database is unreachable',
    timestamp: new Date().toISOString(),
    database: dbHealth,
    availableRoles: ['STUDENT', 'PROFESSOR', 'PROFESSIONAL'],
  });
});

app.get('/api/users/roles-summary', async (req, res) => {
  try {
    const result = await query(
      'SELECT role, COUNT(*)::int AS count FROM users GROUP BY role ORDER BY role ASC'
    );
    res.json({
      success: true,
      roles: result.rows,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Routes de test RBAC (Role-Based Access Control)
app.get('/api/rbac/student-space', authenticate, requireRoles('STUDENT'), (req, res) => {
  res.json({ success: true, message: `Access granted to STUDENT area for ${req.user.full_name}` });
});

app.get('/api/rbac/professor-space', authenticate, requireRoles('PROFESSOR'), (req, res) => {
  res.json({ success: true, message: `Access granted to PROFESSOR supervision area for ${req.user.full_name}` });
});

app.get('/api/rbac/professional-space', authenticate, requireRoles('PROFESSIONAL'), (req, res) => {
  res.json({ success: true, message: `Access granted to PROFESSIONAL workspace for ${req.user.full_name}` });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Request body contains invalid JSON' });
  }
  if (error.type === 'entity.too.large' || error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ success: false, message: 'Request payload exceeds the allowed size' });
  }
  if (error.name === 'MulterError') {
    return res.status(400).json({ success: false, message: 'Invalid file upload', error: error.message });
  }
  return next(error);
});

module.exports = app;