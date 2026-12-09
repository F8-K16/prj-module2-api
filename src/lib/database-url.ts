import path from "node:path";

export function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) return raw;
  const filePath = raw.slice("file:".length);
  if (path.isAbsolute(filePath)) return `file:${filePath}`;
  return `file:${path.resolve(process.cwd(), filePath)}`;
}
