import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractUploadFilename, readUploadedFile } from "@/lib/uploads";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  let decoded: string;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return new NextResponse("Invalid filename", { status: 400 });
  }

  const safeName = extractUploadFilename(`/uploads/${decoded}`);
  if (!safeName) {
    return new NextResponse("Not found", { status: 404 });
  }

  const isPublicMenuAsset = safeName.startsWith("menu-");
  const session = await getSession();
  if (!isPublicMenuAsset && !session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const asset = await readUploadedFile(`/uploads/${safeName}`);
  if (!asset) {
    return new NextResponse("Not found", { status: 404 });
  }

  const isPrivateAsset =
    safeName.startsWith("payment-") || safeName.startsWith("refund_qr-");

  if (isPrivateAsset && session && session.role !== "ADMIN") {
    const isUploader = asset.uploadedBy === session.id;
    let isOwner = isUploader;

    if (!isOwner) {
      const publicPath = `/uploads/${safeName}`;
      if (safeName.startsWith("refund_qr-")) {
        isOwner = session.refundQrPath === publicPath;
      } else {
        const ownedOrder = await prisma.order.findFirst({
          where: {
            customerId: session.id,
            paymentScreenshotPath: publicPath,
          },
          select: { id: true },
        });
        isOwner = Boolean(ownedOrder);
      }
    }

    if (!isOwner) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  }

  return new NextResponse(new Uint8Array(asset.bytes), {
    status: 200,
    headers: {
      "Content-Type": asset.contentType,
      "Cache-Control": isPrivateAsset
        ? "private, max-age=3600"
        : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
