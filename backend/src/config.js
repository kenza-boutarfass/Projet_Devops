const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

function loadConfig(env = process.env) {
  const requiredNames = ['DATABASE_URL', 'JWT_SECRET'];
  const missingNames = requiredNames.filter((name) => !env[name]?.trim());

  if (missingNames.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missingNames.join(', ')}. ` +
      'Copy backend/.env.example to backend/.env and set the required values.'
    );
  }

  let databaseUrl;
  try {
    databaseUrl = new URL(env.DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol) || !databaseUrl.hostname) {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  const jwtSecret = env.JWT_SECRET.trim();
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long.');
  }

  const portValue = env.PORT?.trim() || '5000';
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const aiApiUrl = env.AI_API_URL?.trim() || '';
  if (aiApiUrl) {
    let parsedAiUrl;
    try {
      parsedAiUrl = new URL(aiApiUrl);
    } catch {
      throw new Error('AI_API_URL must be a valid http or https URL.');
    }
    if (!['http:', 'https:'].includes(parsedAiUrl.protocol) || !parsedAiUrl.hostname) {
      throw new Error('AI_API_URL must be a valid http or https URL.');
    }
  }

  const aiTimeoutValue = env.AI_TIMEOUT_MS?.trim() || '45000';
  const aiTimeoutMs = Number(aiTimeoutValue);
  if (!Number.isInteger(aiTimeoutMs) || aiTimeoutMs < 1000 || aiTimeoutMs > 120000) {
    throw new Error('AI_TIMEOUT_MS must be an integer between 1000 and 120000.');
  }

  const defaultCorsOrigins = [
    'http://localhost:5173',
    'http://localhost:8080',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
  ];
  const rawCorsOrigins = env.CORS_ORIGINS?.trim();
  const corsOrigins = rawCorsOrigins
    ? rawCorsOrigins.split(',').map((o) => o.trim()).filter(Boolean)
    : defaultCorsOrigins;

  const emailDeliveryMode = (env.EMAIL_DELIVERY_MODE?.trim() || 'sandbox').toLowerCase();
  if (!['sandbox', 'webhook', 'gmail', 'smtp'].includes(emailDeliveryMode)) {
    throw new Error('EMAIL_DELIVERY_MODE must be one of "sandbox", "webhook", "gmail", or "smtp".');
  }

  const emailWebhookUrl = env.EMAIL_WEBHOOK_URL?.trim() || '';
  if (emailWebhookUrl) {
    let parsedWebhookUrl;
    try {
      parsedWebhookUrl = new URL(emailWebhookUrl);
    } catch {
      throw new Error('EMAIL_WEBHOOK_URL must be a valid http or https URL.');
    }
    if (!['http:', 'https:'].includes(parsedWebhookUrl.protocol) || !parsedWebhookUrl.hostname) {
      throw new Error('EMAIL_WEBHOOK_URL must be a valid http or https URL.');
    }
  }

  if (emailDeliveryMode === 'webhook' && !emailWebhookUrl) {
    throw new Error('EMAIL_WEBHOOK_URL is required when EMAIL_DELIVERY_MODE is "webhook".');
  }

  const gmailUser = env.GMAIL_USER?.trim() || '';
  const gmailAppPassword = env.GMAIL_APP_PASSWORD?.trim() || '';
  if (emailDeliveryMode === 'gmail' && (!gmailUser || !gmailAppPassword)) {
    throw new Error('GMAIL_USER and GMAIL_APP_PASSWORD are required when EMAIL_DELIVERY_MODE is "gmail".');
  }

  const smtpHost = env.SMTP_HOST?.trim() || '';
  const smtpPortValue = env.SMTP_PORT?.trim() || '587';
  const smtpPort = Number(smtpPortValue);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535.');
  }
  const smtpUser = env.SMTP_USER?.trim() || '';
  const smtpPass = env.SMTP_PASS?.trim() || '';
  if (emailDeliveryMode === 'smtp' && (!smtpHost || !smtpUser || !smtpPass)) {
    throw new Error('SMTP_HOST, SMTP_USER, and SMTP_PASS are required when EMAIL_DELIVERY_MODE is "smtp".');
  }

  return {
    port,
    databaseUrl: env.DATABASE_URL.trim(),
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN?.trim() || '7d',
    aiApiKey: env.AI_API_KEY?.trim() || '',
    aiApiUrl,
    aiModel: env.AI_MODEL?.trim() || 'qwen2.5:3b',
    aiTimeoutMs,
    nvidiaApiKey: env.NVIDIA_API_KEY?.trim() || env.AI_API_KEY?.trim() || '',
    nvidiaImageApiUrl:
      env.NVIDIA_IMAGE_API_URL?.trim() ||
      'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell',
    corsOrigins,
    emailDeliveryMode,
    emailWebhookUrl,
    emailWebhookAuthToken: env.EMAIL_WEBHOOK_AUTH_TOKEN?.trim() || '',
    emailFrom: env.EMAIL_FROM?.trim() || gmailUser || smtpUser || 'noreply@takeovermywork.local',
    gmailUser,
    gmailAppPassword,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET?.trim() || '',
    googleRedirectUri: env.GOOGLE_REDIRECT_URI?.trim() || 'http://localhost:5000/api/emails/gmail/callback',
    frontendUrl: env.FRONTEND_URL?.trim() || 'http://localhost:8080',
  };
}

const config = loadConfig();

module.exports = { config, loadConfig };
