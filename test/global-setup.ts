import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const databaseUrl = `file:${path.resolve("prisma/test.db")}`;

export default function setup(): void {
  const filePath = databaseUrl.slice("file:".length);
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const candidate = `${filePath}${suffix}`;
    if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
  }
  execSync("pnpm exec prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}
