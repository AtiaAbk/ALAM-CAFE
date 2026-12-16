import React, { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import { isAdminSetupRequired } from "@/lib/admin-setup";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const needsAdminSetup = await isAdminSetupRequired();

  return (
    <Suspense
      fallback={
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginForm needsAdminSetup={needsAdminSetup} />
    </Suspense>
  );
}
