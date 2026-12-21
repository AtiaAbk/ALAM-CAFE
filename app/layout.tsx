import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { AppHeader } from "@/components/AppHeader";
import { AppFooter } from "@/components/AppFooter";
import { LayoutMain } from "@/components/LayoutMain";
import { getSession, type SessionUser } from "@/lib/auth";
import { getSettings, type CafeSettings } from "@/lib/settings";
import { ensureBootstrap } from "@/lib/bootstrap";
import { DEFAULT_SETTINGS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "ALAM Cafe",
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&family=Fraunces:opsz,wght@9..144,700&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className="flex min-h-screen flex-col overflow-x-hidden bg-[#FDF3EC] text-stone-900"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 65% 55% at 85% 18%, rgba(247, 212, 198, 0.48), transparent 68%), radial-gradient(ellipse 55% 55% at 15% 85%, rgba(246, 214, 202, 0.40), transparent 65%)",
        }}
      >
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
          <div className="flex-1">
            <LayoutMain>{children}</LayoutMain>
          </div>
          <AppFooter
            cafeName={settings.cafeName}
            cafeContact={settings.cafeContact}
            pickupHoursStart={settings.pickupHoursStart}
            pickupHoursEnd={settings.pickupHoursEnd}
          />
        </ToastProvider>
      </body>
    </html>
  );
}
