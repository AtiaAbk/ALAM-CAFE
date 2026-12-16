import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { AppHeader } from "@/components/AppHeader";
import { getSession, type SessionUser } from "@/lib/auth";
import { getSettings, type CafeSettings } from "@/lib/settings";
import { ensureBootstrap } from "@/lib/bootstrap";
import { DEFAULT_SETTINGS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Institute Cafe",
  description: "Full-stack campus cafe ordering and management platform",
};

export const dynamic = "force-dynamic";

function fallbackSettings(): CafeSettings {
  const now = new Date();
  return {
    cafeName: DEFAULT_SETTINGS.cafeName,
    cafeContact: DEFAULT_SETTINGS.cafeContact,
    pickupHoursStart: DEFAULT_SETTINGS.pickupHoursStart,
    pickupHoursEnd: DEFAULT_SETTINGS.pickupHoursEnd,
    cafeOpen: true,
    paymentQrPath: "",
    paymentInstructions: DEFAULT_SETTINGS.paymentInstructions,
    refreshIntervalSec: 10,
    dataRetentionDays: 7,
    lastCleanupAt: now.toISOString(),
    nextCleanupAt: new Date(now.getTime() + 7 * 86400_000).toISOString(),
    notifyBrowser: true,
    notifySound: true,
    emailProvider: "auto",
    emailFrom: "",
    emailConfigured: false,
    emailSource: "none",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await ensureBootstrap();
  let session: SessionUser | null = null;
  let settings: CafeSettings = fallbackSettings();

  try {
    const [resolvedSession, resolvedSettings] = await Promise.all([
      getSession({ allowTokenFallback: true }).catch((err) => {
        console.error("[RootLayout] getSession failed:", err);
        return null;
      }),
      getSettings().catch((err) => {
        console.error("[RootLayout] getSettings failed:", err);
        return fallbackSettings();
      }),
    ]);
    session = resolvedSession;
    settings = resolvedSettings;
  } catch (err) {
    console.error("[RootLayout] Initialization fallback:", err);
  }

  return (
    <html lang="en">
      <body className="min-h-screen overflow-x-hidden bg-stone-50 text-stone-900">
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
          <main className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
