export interface Config {
  databaseUrl: string;
  port: number;
  corsOrigins: string[];
  /** Needed to create a company when set. */
  signupCode: string;
  sessionDays: number;
  /** Requests per minute, per address. Sign-in routes get a tenth of this. */
  rateLimit: number;
  logger: boolean;
}

/** The Android app (Capacitor) is served from this origin inside its WebView. */
export const ANDROID_ORIGIN = 'https://localhost';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env['DATABASE_URL']?.trim() ?? '';
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Paste your PostgreSQL connection string into that environment variable.');
  }
  return {
    databaseUrl,
    port: Number(env['PORT']) || 3000,
    corsOrigins: (env['CORS_ORIGINS'] ?? '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    signupCode: env['SIGNUP_CODE']?.trim() ?? '',
    sessionDays: 90,
    rateLimit: Number(env['RATE_LIMIT']) || 300,
    logger: env['LOG'] !== 'off',
  };
}
