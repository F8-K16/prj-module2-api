import path from "node:path";
import { defineConfig } from "vitest/config";

const databaseUrl = `file:${path.resolve("prisma/test.db")}`;

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    env: {
      DATABASE_URL: databaseUrl,
      JWT_ACCESS_SECRET: "test-access-secret-value",
      JWT_REFRESH_SECRET: "test-refresh-secret-value",
      CORS_ORIGIN: "http://localhost:5173",
      BCRYPT_ROUNDS: "4",
    },
    globalSetup: "./test/global-setup.ts",
  },
});
