import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runStorageCleanup } from "@/lib/cleanup";

export const runtime = "nodejs";

export async function POST() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const result = await runStorageCleanup({ force: true });
    return NextResponse.json({ result });
  } catch (error) {
    console.error("Manual cleanup error:", error);
    return NextResponse.json({ error: "Storage cleanup failed." }, { status: 500 });
  }
}
