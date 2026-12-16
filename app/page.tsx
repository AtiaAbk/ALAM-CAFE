import { redirect } from "next/navigation";
import { isAdminSetupRequired } from "@/lib/admin-setup";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();
  if (!session) {
    if (await isAdminSetupRequired()) {
      redirect("/setup");
    }
    redirect("/login");
  }
  if (session.role === "ADMIN") {
    redirect("/admin/dashboard");
  }
  redirect("/menu");
}
