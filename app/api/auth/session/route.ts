import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";

export const runtime = "nodejs";

export async function GET() {
  await ensureBootstrap();
  try {
    const user = await getSession({ allowTokenFallback: true });
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Session check error:", error);
    return NextResponse.json(
      { error: "Temporary session check error." },
      { status: 500 }
    );
  }
}
