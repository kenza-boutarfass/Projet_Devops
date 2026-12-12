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

  return {
    port,
    databaseUrl: env.DATABASE_URL.trim(),
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN?.trim() || '7d',
    aiApiKey: env.AI_API_KEY?.trim() || '',
  };
}

const config = loadConfig();

module.exports = { config, loadConfig };
