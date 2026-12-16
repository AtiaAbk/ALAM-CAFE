import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { AppHeader } from "@/components/AppHeader";
import { getSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { ensureBootstrap } from "@/lib/bootstrap";

export const metadata: Metadata = {
  title: "Institute Cafe",
  description: "Full-stack campus cafe ordering and management platform",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await ensureBootstrap();
  const [session, settings] = await Promise.all([getSession(), getSettings()]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900">
        <ToastProvider>
          <AppHeader
            user={
              session
                ? {
                    id: session.id,
                    name: session.name,
                    email: session.email,
                    role: session.role,
                  }
                : null
            }
            cafeName={settings.cafeName}
            refreshIntervalSec={settings.refreshIntervalSec}
          />
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
