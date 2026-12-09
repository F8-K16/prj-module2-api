import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { seedDatabase } from "../src/data/seed-db";

async function main() {
  await seedDatabase();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    const message = error instanceof Error ? error.message : "Seed failed";
    process.stderr.write(`${message}\n`);
    await prisma.$disconnect();
    process.exit(1);
  });
