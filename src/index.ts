import { createApp } from "./app";
import { env } from "./env";
import { prisma } from "./lib/prisma";
import { syncAudius } from "./data/audius";
import { syncJamendo } from "./data/jamendo";
import { ensureCatalogHygiene, ensureCuratedVideos, ensureGenreCatalog, seedDatabase } from "./data/seed-db";

async function main() {
  const songs = await prisma.song.count();
  const vietnamese = await prisma.song.findUnique({ where: { id: "s48" }, select: { id: true } });
  const handwritten = await prisma.songLyric.count({ where: { songId: { startsWith: "s" } } });
  const foreignVideo = await prisma.video.findFirst({
    where: { youtubeId: { in: ["kJQP7kiw5Fk", "RgKAFK5djSk", "JGwWNGJdvx8"] } },
    select: { id: true },
  });
  if (songs === 0 || !vietnamese || handwritten > 0 || foreignVideo) {
    await seedDatabase();
  } else {
    const added = await ensureCuratedVideos();
    if (added > 0) process.stdout.write(`Catalog: added ${added} music videos\n`);
    await ensureGenreCatalog();
    await ensureCatalogHygiene();
  }
  const app = createApp();
  app.listen(env.port, () => {
    process.stdout.write(`prj-module2-api listening on http://localhost:${env.port}\n`);
  });
  try {
    const jamendo = await syncJamendo();
    const note = jamendo.skipped
      ? "Jamendo: set JAMENDO_CLIENT_ID to load vocal tracks"
      : `Jamendo: imported ${jamendo.imported} vocal tracks`;
    process.stdout.write(`${note}\n`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Jamendo sync failed";
    process.stderr.write(`${message}\n`);
  }
  try {
    const audius = await syncAudius();
    process.stdout.write(`Audius: imported ${audius.imported} artist-uploaded tracks\n`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Audius sync failed";
    process.stderr.write(`${message}\n`);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Failed to start";
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
