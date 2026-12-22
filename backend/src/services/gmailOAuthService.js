const crypto = require('crypto');

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GMAIL_SEND_ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');
const STATE_TTL_MS = 10 * 60 * 1000;

function isGoogleOAuthConfigured(cfg = {}) {
  return Boolean(cfg.googleClientId && cfg.googleClientSecret && cfg.googleRedirectUri);
}

function deriveKey(secret) {
  return crypto.createHash('sha256').update(String(secret || '')).digest();
}

function encryptToken(plainText, secret) {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret), iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptToken(payload, secret) {
  if (!payload) return '';
  const parts = String(payload).split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token format');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const tag = Buffer.from(tagB64, 'base64url');
  if (tag.length !== 16) {
    throw new Error('Invalid authentication tag length');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveKey(secret),
    Buffer.from(ivB64, 'base64url'),
    { authTagLength: 16 }
  );
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function buildSignedOAuthState({ userId, secret, now = Date.now() }) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: now + STATE_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', String(secret)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedOAuthState(state, secret, now = Date.now()) {
  if (typeof state !== 'string' || !state.includes('.')) {
    throw new Error('Invalid OAuth state parameter');
  }
  const [payload, sig] = state.split('.');
  const expectedSig = crypto.createHmac('sha256', String(secret)).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new Error('OAuth state signature verification failed');
  }
  const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!parsed?.userId || !parsed?.exp || parsed.exp < now) {
    throw new Error('OAuth state has expired');
  }
  return parsed.userId;
}

function getGoogleAuthUrl({ config, userId }) {
  if (!isGoogleOAuthConfigured(config)) {
    throw new Error('Google OAuth is not configured on the server');
  }
  const state = buildSignedOAuthState({ userId, secret: config.jwtSecret });
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: 'code',
    scope: OAUTH_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

async function exchangeCodeForTokens({ code, config, fetchImpl = fetch }) {
  const tokenRes = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: config.googleRedirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'Failed to exchange Google authorization code');
  }

  const profileRes = await fetchImpl(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = await profileRes.json().catch(() => ({}));
  if (!profileRes.ok || !profile.email) {
    throw new Error('Failed to retrieve Google account email address');
  }

  const expiresInSec = Number(tokenData.expires_in) || 3600;
  return {
    emailAddress: profile.email,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || '',
    expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
    scope: tokenData.scope || OAUTH_SCOPES,
  };
}

async function refreshAccessToken({ refreshToken, config, fetchImpl = fetch }) {
  const res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Failed to refresh Gmail access token');
  }
  const expiresInSec = Number(data.expires_in) || 3600;
  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  };
}

function encodeRawMimeEmail({ fromEmail, to, subject, body }) {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(String(subject), 'utf8').toString('base64')}?=`;
  const lines = [
    `From: ${fromEmail}`,
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    String(body),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

async function sendViaGmailApi({ accessToken, fromEmail, to, subject, body, fetchImpl = fetch }) {
  const raw = encodeRawMimeEmail({ fromEmail, to, subject, body });
  const res = await fetchImpl(GMAIL_SEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Gmail API returned HTTP ${res.status}`);
  }
  return {
    deliveryMode: 'GMAIL_OAUTH',
    providerMessageId: String(data.id || `gmail-oauth-${crypto.randomUUID()}`).slice(0, 255),
    sentAt: new Date().toISOString(),
  };
}

module.exports = {
  isGoogleOAuthConfigured,
  encryptToken,
  decryptToken,
  buildSignedOAuthState,
  verifySignedOAuthState,
  getGoogleAuthUrl,
  exchangeCodeForTokens,
  refreshAccessToken,
  encodeRawMimeEmail,
  sendViaGmailApi,
};

