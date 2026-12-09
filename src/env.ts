import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.length < 16) {
    throw new Error(`${name} must be set to at least 16 characters`);
  }
  return value;
}

function intFrom(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 4 || parsed > 15) {
    throw new Error(`${name} must be an integer from 4 to 15`);
  }
  return parsed;
}

const corsRaw =
  process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173";

export const env = {
  port: Number(process.env.PORT ?? 4000),
  corsOrigins: corsRaw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
  jwtAccessSecret: required("JWT_ACCESS_SECRET"),
  jwtRefreshSecret: required("JWT_REFRESH_SECRET"),
  bcryptRounds: intFrom("BCRYPT_ROUNDS", 12),
  accessTtlSeconds: 15 * 60,
  refreshTtlMs: 7 * 24 * 60 * 60 * 1000,
  jamendoClientId: process.env.JAMENDO_CLIENT_ID?.trim() ?? "",
};
