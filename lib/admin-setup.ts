import { ensureBootstrap } from "./bootstrap";
import { prisma } from "./prisma";

/**
 * Returns true when the database does not yet contain an administrator account.
 */
export async function isAdminSetupRequired(): Promise<boolean> {
  await ensureBootstrap();
  const adminCount = await prisma.user.count({
    where: { role: "ADMIN" },
  });
  return adminCount === 0;
}
