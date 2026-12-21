import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { saveUploadedImage } from "@/lib/uploads";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const purpose = request.nextUrl.searchParams.get("purpose") || "payment";
    const allowedPurposes = ["payment", "refund_qr", "qr", "menu"];
    if (!allowedPurposes.includes(purpose)) {
      return NextResponse.json({ error: "Invalid upload purpose." }, { status: 400 });
    }

    if ((purpose === "qr" || purpose === "menu") && session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only administrators can upload cafe QR codes or menu photos." },
        { status: 403 }
      );
    }

    if (purpose === "payment" && session.isBlacklisted) {
      return NextResponse.json(
        { error: "Your account is blacklisted — contact the cafe." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
    }

    const result = await saveUploadedImage(file, purpose, session.id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ path: result.publicPath }, { status: 201 });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Failed to upload image." }, { status: 500 });
  }
}
