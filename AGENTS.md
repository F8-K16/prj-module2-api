# prj-module2-api

Express + Prisma 7 + SQLite. Catalog responses match the `prj-module2` frontend (`AppService.js`). Do not add a `/api` prefix.

- `pnpm dev` — API on port 4000, seeds the catalog when it is empty
- `pnpm lint` / `pnpm typecheck` / `pnpm test`
- Schema: `prisma/schema.prisma`. After schema changes: `pnpm exec prisma migrate dev` then `pnpm exec prisma generate`
- Auth errors the UI matches exactly: `Email already in use`, `Old password is incorrect`
- Album and playlist public ids are slugs. Song and video ids are `s1`, `v1`, …
