import bcrypt from "bcryptjs";
import type { PrismaClient } from "./generated/prisma/client";
import { DEFAULT_SETTINGS } from "./constants";

export interface SeedOptions {
  adminEmail?: string;
  adminPassword?: string;
  seedDemoCustomer?: boolean;
}

export async function seedDatabase(
  prisma: PrismaClient,
  options?: SeedOptions
): Promise<void> {
  const adminEmail = (options?.adminEmail ?? process.env.ADMIN_EMAIL ?? "")
    .trim()
    .toLowerCase();
  const adminPassword = options?.adminPassword ?? process.env.ADMIN_PASSWORD ?? "";
  const seedDemoCustomer =
    options?.seedDemoCustomer ?? process.env.SEED_DEMO_CUSTOMER === "true";

  // 1. Admin account (created only if missing so Settings password changes persist)
  const existingAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
  });

  if (!existingAdmin) {
    if (adminEmail && adminPassword) {
      const adminPasswordHash = await bcrypt.hash(adminPassword, 10);
      await prisma.user.create({
        data: {
          name: "Cafe Admin",
          email: adminEmail,
          phone: "555-0100",
          role: "ADMIN",
          passwordHash: adminPasswordHash,
        },
      });
    } else {
      console.warn(
        "[Seed] ADMIN_EMAIL or ADMIN_PASSWORD not configured; skipping initial admin creation."
      );
    }
  }

  // 2. Optional demo customer (created only when SEED_DEMO_CUSTOMER=true)
  if (seedDemoCustomer) {
    const existingCustomer = await prisma.user.findUnique({
      where: { email: "customer@example.com" },
    });

    if (!existingCustomer) {
      const customerPasswordHash = await bcrypt.hash("customer123", 10);
      await prisma.user.create({
        data: {
          name: "Demo Student",
          email: "customer@example.com",
          phone: "555-0101",
          role: "CUSTOMER",
          passwordHash: customerPasswordHash,
          alamId: "ALAM202601",
        },
      });
    }
  }

  // 3. Default settings (preserve existing keys)
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      update: {},
      create: { key, value },
    });
  }

  // Store lastCleanupAt as epoch ms string so @prisma/adapter-d1 always reads it as String
  const existingCleanup = await prisma.setting.findUnique({
    where: { key: "lastCleanupAt" },
  });
  if (!existingCleanup) {
    await prisma.setting.create({
      data: { key: "lastCleanupAt", value: String(Date.now()) },
    });
  }

  // 4. Sample categories and menu items (only when menu is empty)
  const categoryCount = await prisma.category.count();
  const itemCount = await prisma.menuItem.count();

  if (categoryCount === 0 && itemCount === 0) {
    const drinks = await prisma.category.create({
      data: { name: "Drinks", sortOrder: 0 },
    });
    const snacks = await prisma.category.create({
      data: { name: "Snacks", sortOrder: 1 },
    });
    const meals = await prisma.category.create({
      data: { name: "Meals", sortOrder: 2 },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: drinks.id,
        name: "Espresso Latte",
        description: "Rich double espresso with velvety steamed milk.",
        basePrice: 3.5,
        imagePath: null,
        isAvailable: true,
        sortOrder: 0,
        variants: {
          create: [
            { label: "Small", price: 3.5 },
            { label: "Medium", price: 4.5 },
            { label: "Large", price: 5.5 },
          ],
        },
      },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: drinks.id,
        name: "Iced Americano",
        description: "Chilled espresso poured over cold filtered water and ice.",
        basePrice: 3.0,
        imagePath: null,
        isAvailable: true,
        sortOrder: 1,
        variants: {
          create: [
            { label: "Regular", price: 3.0 },
            { label: "Large", price: 4.0 },
          ],
        },
      },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: snacks.id,
        name: "Butter Croissant",
        description: "Flaky golden pastry baked fresh each morning.",
        basePrice: 2.75,
        imagePath: null,
        isAvailable: true,
        sortOrder: 0,
      },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: snacks.id,
        name: "Blueberry Muffin",
        description: "Warm bakery muffin filled with wild blueberries.",
        basePrice: 2.5,
        imagePath: null,
        isAvailable: true,
        sortOrder: 1,
      },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: meals.id,
        name: "Grilled Chicken Sandwich",
        description: "Herb-seasoned chicken breast with greens on toasted sourdough.",
        basePrice: 6.5,
        imagePath: null,
        isAvailable: true,
        sortOrder: 0,
      },
    });

    await prisma.menuItem.create({
      data: {
        categoryId: meals.id,
        name: "Garden Veggie Wrap",
        description: "Roasted seasonal vegetables, greens, and hummus in a warm wrap.",
        basePrice: 5.75,
        imagePath: null,
        isAvailable: true,
        sortOrder: 1,
      },
    });
  }
}
