import { redirect } from "next/navigation";
import { SetupAdminForm } from "@/components/SetupAdminForm";
import { isAdminSetupRequired } from "@/lib/admin-setup";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const session = await getSession();
  if (session) {
    redirect(session.role === "ADMIN" ? "/admin/dashboard" : "/menu");
  }

  const needsSetup = await isAdminSetupRequired();
  if (!needsSetup) {
    redirect("/login");
  }

  return <SetupAdminForm />;
}
