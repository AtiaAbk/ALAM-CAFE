import { PrismaClient } from "../lib/generated/prisma/client";
import { seedDatabase } from "../lib/seed-data";

const prisma = new PrismaClient();

async function main() {
  await seedDatabase(prisma);
  console.log("Database seeded successfully.");
}

main()
  .catch((err) => {
    console.error("Failed to seed database:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
