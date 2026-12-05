const path = require('path');
const dotenv = require('dotenv');

let envLoaded = false;

function loadEnv() {
  if (!envLoaded) {
    dotenv.config({ path: path.resolve(__dirname, '../../.env') });
    envLoaded = true;
  }
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function getJwtSecret() {
  loadEnv();
  const secret = process.env.JWT_SECRET && process.env.JWT_SECRET.trim();
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required.');
  }
  return secret;
}

function getJwtExpiresIn() {
  loadEnv();
  return (process.env.JWT_EXPIRES_IN && process.env.JWT_EXPIRES_IN.trim()) || '15m';
}

function getRazorpayConfig() {
  loadEnv();
  const key_id = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_ID.trim();
  const key_secret = process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_KEY_SECRET.trim();
  if (!key_id || !key_secret) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables are required.');
  }
  return { key_id, key_secret };
}

function getClientUrls() {
  loadEnv();
  const raw = process.env.CLIENT_URL && process.env.CLIENT_URL.trim();
  if (!raw) {
    if (isProduction()) {
      throw new Error('CLIENT_URL environment variable is required in production.');
    }
    return ['http://localhost:4200'];
  }
  return raw.split(',').map(u => u.trim()).filter(Boolean);
}

function getPrimaryClientUrl() {
  return getClientUrls()[0] || 'http://localhost:4200';
}

function isMockPaymentsEnabled() {
  loadEnv();
  return !isProduction() && process.env.ALLOW_MOCK_PAYMENTS === 'true';
}

function isDigiLockerSandboxEnabled() {
  loadEnv();
  return !isProduction() && process.env.ALLOW_DIGILOCKER_SANDBOX === 'true';
}

function isInMemoryFallbackAllowed() {
  loadEnv();
  return !isProduction() && process.env.ALLOW_IN_MEMORY_FALLBACK !== 'false';
}

function validateEnv({ exitOnError = true } = {}) {
  loadEnv();
  const missing = [];

  if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
    missing.push('JWT_SECRET');
  }
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_ID.trim()) {
    missing.push('RAZORPAY_KEY_ID');
  }
  if (!process.env.RAZORPAY_KEY_SECRET || !process.env.RAZORPAY_KEY_SECRET.trim()) {
    missing.push('RAZORPAY_KEY_SECRET');
  }

  if (isProduction()) {
    if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
      missing.push('MONGODB_URI');
    }
    if (!process.env.CLIENT_URL || !process.env.CLIENT_URL.trim()) {
      missing.push('CLIENT_URL');
    }
    if (!process.env.IMAGEKIT_PUBLIC_KEY || !process.env.IMAGEKIT_PUBLIC_KEY.trim()) {
      missing.push('IMAGEKIT_PUBLIC_KEY');
    }
    if (!process.env.IMAGEKIT_PRIVATE_KEY || !process.env.IMAGEKIT_PRIVATE_KEY.trim()) {
      missing.push('IMAGEKIT_PRIVATE_KEY');
    }
    if (!process.env.IMAGEKIT_URL_ENDPOINT || !process.env.IMAGEKIT_URL_ENDPOINT.trim()) {
      missing.push('IMAGEKIT_URL_ENDPOINT');
    }
  }

  if (missing.length > 0) {
    const message = `[DriveMate Config Error] Missing required environment variable(s): ${missing.join(', ')}. Configure them in server/.env before starting the server.`;
    console.error(message);
    if (exitOnError) {
      process.exit(1);
    }
    throw new Error(message);
  }
}

module.exports = {
  loadEnv,
  isProduction,
  getJwtSecret,
  getJwtExpiresIn,
  getRazorpayConfig,
  getClientUrls,
  getPrimaryClientUrl,
  isMockPaymentsEnabled,
  isDigiLockerSandboxEnabled,
  isInMemoryFallbackAllowed,
  validateEnv
};
