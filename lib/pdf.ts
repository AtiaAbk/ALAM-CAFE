import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { formatCurrency, ORDER_STATUS, ORDER_STATUS_LABELS, OrderStatus } from "./constants";
import { readUploadedFile } from "./uploads";
import { sanitizeForPdf } from "./validation";

export interface PdfOrderItem {
  id: string;
  itemNameSnapshot: string;
  variantLabelSnapshot: string | null;
  quantity: number;
  unitPrice: number;
}

export interface PdfOrderEvent {
  id: string;
  status: string;
  note: string | null;
  actorRole: string;
  createdAt: Date;
}

export interface PdfOrderRating {
  id: string;
  stars: number;
  reviewText: string | null;
  isHidden: boolean;
  createdAt: Date;
  menuItem?: { name: string } | null;
}

export interface PdfOrderRecord {
  id: string;
  status: string;
  customerNameSnapshot: string;
  alamIdSnapshot: string;
  customerNote: string | null;
  adminNote: string | null;
  proposedPickupTime: Date;
  approvedPickupTime: Date | null;
  paymentScreenshotPath: string | null;
  total: number;
  createdAt: Date;
  customer: {
    name: string;
    email: string;
    phone: string | null;
  };
  items: PdfOrderItem[];
  events: PdfOrderEvent[];
  ratings: PdfOrderRating[];
}

export interface PdfReportOptions {
  cafeName: string;
  generatedBy: string;
  dateRangeLabel: string;
  orders: PdfOrderRecord[];
  totalMatchingCount: number;
  isCapped: boolean;
  includeScreenshots: boolean;
  includeRatings: boolean;
  includeTimeline: boolean;
  includeNotes: boolean;
  isSingleOrder?: boolean;
}

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_X = 45;
const MARGIN_TOP = 45;
const MARGIN_BOTTOM = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const BOTTOM_LIMIT_TOP = PAGE_HEIGHT - MARGIN_BOTTOM;

const COLORS = {
  ink: rgb(28 / 255, 25 / 255, 23 / 255),
  muted: rgb(87 / 255, 83 / 255, 78 / 255),
  border: rgb(231 / 255, 229 / 255, 228 / 255),
  divider: rgb(214 / 255, 211 / 255, 209 / 255),
  surface: rgb(250 / 255, 250 / 255, 249 / 255),
  white: rgb(1, 1, 1),
  amber: rgb(180 / 255, 83 / 255, 9 / 255),
  amberStroke: rgb(245 / 255, 158 / 255, 11 / 255),
  amberLight: rgb(254 / 255, 243 / 255, 199 / 255),
  dangerBg: rgb(254 / 255, 242 / 255, 242 / 255),
  dangerBorder: rgb(254 / 255, 202 / 255, 202 / 255),
  dangerText: rgb(153 / 255, 27 / 255, 27 / 255),
};

function formatTimestampToSecond(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "N/A";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}:${ss}`;
}

function formatMoney(amount: number): string {
  return formatCurrency(amount);
}

function isPngBytes(buf: Uint8Array): boolean {
  return (
    buf.length >= 12 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

function isJpegBytes(buf: Uint8Array): boolean {
  return buf.length >= 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/** Ensures text only contains characters encodable by WinAnsi standard PDF fonts. */
function makeWinAnsiSafe(font: PDFFont, text: string): string {
  const cleaned = text.replace(/\r\n/g, "\n");
  let out = "";
  for (const ch of cleaned) {
    if (ch === "\n") {
      out += ch;
      continue;
    }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = makeWinAnsiSafe(font, text);
  if (!safe) return [""];

  const paragraphs = safe.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push("");
      continue;
    }
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = "";
        }
        // Break overly long single tokens
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          let chunk = "";
          for (const ch of word) {
            const next = chunk + ch;
            if (font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [""];
}

class PdfWriter {
  readonly doc: PDFDocument;
  readonly fontRegular: PDFFont;
  readonly fontBold: PDFFont;
  readonly fontItalic: PDFFont;
  page: PDFPage;
  yTop: number;

  constructor(
    doc: PDFDocument,
    fontRegular: PDFFont,
    fontBold: PDFFont,
    fontItalic: PDFFont
  ) {
    this.doc = doc;
    this.fontRegular = fontRegular;
    this.fontBold = fontBold;
    this.fontItalic = fontItalic;
    this.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.yTop = MARGIN_TOP;
  }

  addPage(): void {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.yTop = MARGIN_TOP;
  }

  ensureSpace(neededHeight: number): void {
    if (this.yTop + neededHeight > BOTTOM_LIMIT_TOP) {
      this.addPage();
    }
  }

  drawRect(
    x: number,
    topY: number,
    width: number,
    height: number,
    options: {
      fillColor?: ReturnType<typeof rgb>;
      borderColor?: ReturnType<typeof rgb>;
      borderWidth?: number;
    }
  ): void {
    this.page.drawRectangle({
      x,
      y: PAGE_HEIGHT - topY - height,
      width,
      height,
      color: options.fillColor,
      borderColor: options.borderColor,
      borderWidth: options.borderWidth ?? (options.borderColor ? 0.75 : 0),
    });
  }

  drawHLine(
    x1: number,
    x2: number,
    topY: number,
    color: ReturnType<typeof rgb>,
    thickness = 0.75
  ): void {
    const py = PAGE_HEIGHT - topY;
    this.page.drawLine({
      start: { x: x1, y: py },
      end: { x: x2, y: py },
      color,
      thickness,
    });
  }

  drawTextBlock(
    text: string,
    x: number,
    topY: number,
    options: {
      font?: PDFFont;
      size?: number;
      color?: ReturnType<typeof rgb>;
      maxWidth?: number;
      align?: "left" | "right" | "center";
      lineHeight?: number;
      singleLine?: boolean;
    } = {}
  ): number {
    const font = options.font ?? this.fontRegular;
    const size = options.size ?? 9;
    const color = options.color ?? COLORS.ink;
    const maxWidth = options.maxWidth ?? CONTENT_WIDTH;
    const align = options.align ?? "left";
    const lineHeight = options.lineHeight ?? size * 1.3;

    const lines = options.singleLine
      ? [makeWinAnsiSafe(font, text)]
      : wrapText(text, font, size, maxWidth);

    lines.forEach((line, idx) => {
      const lineTop = topY + idx * lineHeight;
      let drawX = x;
      if (align !== "left") {
        const w = font.widthOfTextAtSize(line, size);
        if (align === "right") {
          drawX = x + Math.max(0, maxWidth - w);
        } else if (align === "center") {
          drawX = x + Math.max(0, (maxWidth - w) / 2);
        }
      }
      this.page.drawText(line, {
        x: drawX,
        y: PAGE_HEIGHT - lineTop - size * 0.85,
        font,
        size,
        color,
      });
    });

    return lines.length * lineHeight;
  }

  measureTextHeight(
    text: string,
    font: PDFFont,
    size: number,
    maxWidth: number
  ): number {
    const lines = wrapText(text, font, size, maxWidth);
    return lines.length * (size * 1.3);
  }

  drawKeyValueRow(label: string, value: string, x: number, width: number): void {
    const safeValue = sanitizeForPdf(value) || "-";
    const labelWidth = 128;
    const valWidth = Math.max(80, width - labelWidth);
    const labelH = this.measureTextHeight(label, this.fontBold, 9, labelWidth);
    const valH = this.measureTextHeight(safeValue, this.fontRegular, 9, valWidth);
    const rowH = Math.max(labelH, valH, 12) + 3;

    this.ensureSpace(rowH);
    const y = this.yTop;

    this.drawTextBlock(label, x, y, {
      font: this.fontBold,
      size: 9,
      color: COLORS.muted,
      maxWidth: labelWidth,
    });
    this.drawTextBlock(safeValue, x + labelWidth, y, {
      font: this.fontRegular,
      size: 9,
      color: COLORS.ink,
      maxWidth: valWidth,
    });

    this.yTop = y + rowH;
  }
}

export async function buildActivityReportPdf(
  options: PdfReportOptions
): Promise<Uint8Array> {
  const {
    cafeName,
    generatedBy,
    dateRangeLabel,
    orders,
    totalMatchingCount,
    isCapped,
    includeScreenshots,
    includeRatings,
    includeTimeline,
    includeNotes,
    isSingleOrder = false,
  } = options;

  const safeCafeName = sanitizeForPdf(cafeName) || "Institute Cafe";
  const safeGeneratedBy = sanitizeForPdf(generatedBy) || "Cafe Admin";
  const safeDateRange = sanitizeForPdf(dateRangeLabel) || "All Dates";
  const generatedAtStr = formatTimestampToSecond(new Date());

  const validRevenueOrders = orders.filter(
    (o) =>
      o.status !== ORDER_STATUS.CANCELLED &&
      o.status !== ORDER_STATUS.PAYMENT_REJECTED
  );
  const totalRevenue = validRevenueOrders.reduce((sum, o) => sum + o.total, 0);
  const totalItemsSold = validRevenueOrders.reduce(
    (sum, o) => sum + o.items.reduce((s, it) => s + it.quantity, 0),
    0
  );

  const allRatings = orders.flatMap((o) =>
    o.ratings.filter((r) => !r.isHidden)
  );
  const avgRating =
    allRatings.length > 0
      ? allRatings.reduce((sum, r) => sum + r.stars, 0) / allRatings.length
      : null;

  const statusCounts: Record<string, number> = {};
  for (const st of Object.values(ORDER_STATUS)) {
    statusCounts[st] = 0;
  }
  for (const order of orders) {
    statusCounts[order.status] = (statusCounts[order.status] ?? 0) + 1;
  }

  const doc = await PDFDocument.create();
  doc.setTitle(`${safeCafeName} - Cafe Activity Report`);
  doc.setAuthor(safeGeneratedBy);

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const pdf = new PdfWriter(doc, fontRegular, fontBold, fontItalic);

  // =========================================================================
  // 1. COVER SECTION
  // =========================================================================
  const coverTop = pdf.yTop;
  pdf.drawRect(MARGIN_X, coverTop, CONTENT_WIDTH, 165, {
    fillColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
  });

  pdf.drawTextBlock(safeCafeName.toUpperCase(), MARGIN_X + 18, coverTop + 16, {
    font: pdf.fontBold,
    size: 11,
    color: COLORS.amber,
    maxWidth: CONTENT_WIDTH - 36,
  });

  pdf.drawTextBlock(
    isSingleOrder ? "Cafe Activity Report - Single Order" : "Cafe Activity Report",
    MARGIN_X + 18,
    coverTop + 34,
    {
      font: pdf.fontBold,
      size: 21,
      color: COLORS.ink,
      maxWidth: CONTENT_WIDTH - 36,
    }
  );

  pdf.drawHLine(MARGIN_X + 18, MARGIN_X + CONTENT_WIDTH - 18, coverTop + 68, COLORS.border, 1);

  const metaLeftX = MARGIN_X + 18;
  const metaRightX = MARGIN_X + CONTENT_WIDTH / 2 + 10;
  const metaStartY = coverTop + 80;

  pdf.drawTextBlock("Generated At:", metaLeftX, metaStartY, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });
  pdf.drawTextBlock("Date Range:", metaLeftX, metaStartY + 18, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });
  pdf.drawTextBlock("Generated By:", metaLeftX, metaStartY + 36, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });

  pdf.drawTextBlock(generatedAtStr, metaLeftX + 78, metaStartY, {
    size: 9,
    maxWidth: 155,
  });
  pdf.drawTextBlock(safeDateRange, metaLeftX + 78, metaStartY + 18, {
    size: 9,
    maxWidth: 155,
  });
  pdf.drawTextBlock(safeGeneratedBy, metaLeftX + 78, metaStartY + 36, {
    size: 9,
    maxWidth: 155,
  });

  pdf.drawTextBlock("Total Orders:", metaRightX, metaStartY, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });
  pdf.drawTextBlock("Total Revenue:", metaRightX, metaStartY + 18, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });
  pdf.drawTextBlock("Included Sections:", metaRightX, metaStartY + 36, {
    font: pdf.fontBold,
    size: 9,
    color: COLORS.muted,
    singleLine: true,
  });

  pdf.drawTextBlock(
    isCapped ? `${orders.length} (capped from ${totalMatchingCount})` : `${orders.length}`,
    metaRightX + 90,
    metaStartY - 1,
    {
      font: pdf.fontBold,
      size: 10,
      maxWidth: 140,
    }
  );
  pdf.drawTextBlock(formatMoney(totalRevenue), metaRightX + 90, metaStartY + 17, {
    font: pdf.fontBold,
    size: 10,
    color: COLORS.amber,
    maxWidth: 140,
  });

  const sectionsList =
    [
      includeScreenshots ? "Screenshots" : null,
      includeRatings ? "Ratings" : null,
      includeTimeline ? "Timeline" : null,
      includeNotes ? "Notes" : null,
    ]
      .filter(Boolean)
      .join(", ") || "Core Details";

  pdf.drawTextBlock(sectionsList, metaRightX + 90, metaStartY + 36, {
    size: 8.5,
    maxWidth: 145,
  });

  pdf.yTop = coverTop + 178;

  // 500-order cap warning banner
  if (isCapped) {
    const warnTop = pdf.yTop;
    pdf.drawRect(MARGIN_X, warnTop, CONTENT_WIDTH, 34, {
      fillColor: COLORS.dangerBg,
      borderColor: COLORS.dangerBorder,
      borderWidth: 1,
    });
    pdf.drawTextBlock(
      `Warning: ${totalMatchingCount} orders matched your filter. Report has been capped at the newest 500 orders.`,
      MARGIN_X + 12,
      warnTop + 11,
      {
        font: pdf.fontBold,
        size: 9,
        color: COLORS.dangerText,
        maxWidth: CONTENT_WIDTH - 24,
      }
    );
    pdf.yTop = warnTop + 44;
  }

  // =========================================================================
  // 2. SUMMARY SECTION
  // =========================================================================
  pdf.drawTextBlock("Summary", MARGIN_X, pdf.yTop, {
    font: pdf.fontBold,
    size: 13,
    color: COLORS.ink,
  });
  pdf.yTop += 20;

  const summaryTop = pdf.yTop;
  const allStatusEntries = Object.values(ORDER_STATUS);
  const rowsNeeded = Math.ceil(allStatusEntries.length / 2);
  const summaryHeight = 46 + rowsNeeded * 16 + 14;

  pdf.drawRect(MARGIN_X, summaryTop, CONTENT_WIDTH, summaryHeight, {
    fillColor: COLORS.white,
    borderColor: COLORS.border,
    borderWidth: 1,
  });

  const colW = (CONTENT_WIDTH - 32) / 3;
  const statsY = summaryTop + 12;

  pdf.drawTextBlock("TOTAL ITEMS SOLD", MARGIN_X + 16, statsY, {
    font: pdf.fontBold,
    size: 8.5,
    color: COLORS.muted,
    maxWidth: colW - 8,
  });
  pdf.drawTextBlock("AVERAGE RATING", MARGIN_X + 16 + colW, statsY, {
    font: pdf.fontBold,
    size: 8.5,
    color: COLORS.muted,
    maxWidth: colW - 8,
  });
  pdf.drawTextBlock("VALID REVENUE ORDERS", MARGIN_X + 16 + colW * 2, statsY, {
    font: pdf.fontBold,
    size: 8.5,
    color: COLORS.muted,
    maxWidth: colW - 8,
  });

  pdf.drawTextBlock(String(totalItemsSold), MARGIN_X + 16, statsY + 13, {
    font: pdf.fontBold,
    size: 12,
    maxWidth: colW - 8,
  });
  pdf.drawTextBlock(
    avgRating !== null
      ? `${avgRating.toFixed(1)} / 5.0 (${allRatings.length})`
      : "No ratings yet",
    MARGIN_X + 16 + colW,
    statsY + 13,
    {
      font: pdf.fontBold,
      size: 12,
      maxWidth: colW - 8,
    }
  );
  pdf.drawTextBlock(
    `${validRevenueOrders.length} of ${orders.length}`,
    MARGIN_X + 16 + colW * 2,
    statsY + 13,
    {
      font: pdf.fontBold,
      size: 12,
      maxWidth: colW - 8,
    }
  );

  const statusGridTop = summaryTop + 46;
  pdf.drawHLine(
    MARGIN_X + 14,
    MARGIN_X + CONTENT_WIDTH - 14,
    statusGridTop - 6,
    COLORS.border,
    0.75
  );

  const halfCol = (CONTENT_WIDTH - 36) / 2;
  allStatusEntries.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cellX = MARGIN_X + 16 + col * (halfCol + 8);
    const cellY = statusGridTop + row * 16;
    const label = ORDER_STATUS_LABELS[st as OrderStatus] ?? st;
    const count = statusCounts[st] ?? 0;

    pdf.drawTextBlock(label, cellX, cellY, {
      size: 8.5,
      color: COLORS.muted,
      maxWidth: halfCol - 40,
      singleLine: true,
    });
    pdf.drawTextBlock(String(count), cellX + halfCol - 36, cellY, {
      font: pdf.fontBold,
      size: 8.5,
      color: COLORS.ink,
      maxWidth: 30,
      align: "right",
      singleLine: true,
    });
  });

  pdf.yTop = summaryTop + summaryHeight + 16;

  // =========================================================================
  // 3. ORDER ENTRIES (newest first)
  // =========================================================================
  if (orders.length === 0) {
    pdf.drawTextBlock(
      "No orders matched the selected filter criteria.",
      MARGIN_X,
      pdf.yTop + 10,
      {
        size: 11,
        color: COLORS.muted,
      }
    );
  } else {
    if (!isSingleOrder) {
      pdf.addPage();
    }

    pdf.drawTextBlock(`Order Details (${orders.length})`, MARGIN_X, pdf.yTop, {
      font: pdf.fontBold,
      size: 13,
      color: COLORS.ink,
    });
    pdf.yTop += 24;

    for (let idx = 0; idx < orders.length; idx++) {
      const order = orders[idx];

      pdf.ensureSpace(130);

      const headerY = pdf.yTop;
      pdf.drawRect(MARGIN_X, headerY, CONTENT_WIDTH, 34, {
        fillColor: COLORS.amberLight,
        borderColor: COLORS.amberStroke,
        borderWidth: 0.75,
      });

      const statusLabel =
        ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status;

      pdf.drawTextBlock(
        `Order #${order.id.slice(-8)}  (${order.id})`,
        MARGIN_X + 12,
        headerY + 6,
        {
          font: pdf.fontBold,
          size: 10.5,
          maxWidth: 300,
          singleLine: true,
        }
      );
      pdf.drawTextBlock(
        `Created: ${formatTimestampToSecond(order.createdAt)}`,
        MARGIN_X + 12,
        headerY + 20,
        {
          size: 8,
          color: COLORS.muted,
          maxWidth: 260,
          singleLine: true,
        }
      );
      pdf.drawTextBlock(
        statusLabel,
        MARGIN_X + CONTENT_WIDTH - 220,
        headerY + 6,
        {
          font: pdf.fontBold,
          size: 9,
          color: COLORS.amber,
          maxWidth: 130,
          align: "right",
          singleLine: true,
        }
      );
      pdf.drawTextBlock(
        formatMoney(order.total),
        MARGIN_X + CONTENT_WIDTH - 85,
        headerY + 10,
        {
          font: pdf.fontBold,
          size: 11,
          maxWidth: 73,
          align: "right",
          singleLine: true,
        }
      );

      pdf.yTop = headerY + 42;

      pdf.drawKeyValueRow(
        "Customer Name (Snapshot):",
        order.customerNameSnapshot,
        MARGIN_X + 6,
        CONTENT_WIDTH - 12
      );
      pdf.drawKeyValueRow(
        "ALAM ID (Snapshot):",
        order.alamIdSnapshot,
        MARGIN_X + 6,
        CONTENT_WIDTH - 12
      );
      pdf.drawKeyValueRow(
        "Account / Contact:",
        `${order.customer.email}${order.customer.phone ? `  |  ${order.customer.phone}` : ""}`,
        MARGIN_X + 6,
        CONTENT_WIDTH - 12
      );

      const proposedStr = formatTimestampToSecond(order.proposedPickupTime);
      const approvedStr = order.approvedPickupTime
        ? formatTimestampToSecond(order.approvedPickupTime)
        : "Not confirmed yet";
      const sameTime =
        order.approvedPickupTime &&
        order.approvedPickupTime.getTime() === order.proposedPickupTime.getTime();

      pdf.drawKeyValueRow(
        "Proposed Pickup Time:",
        proposedStr,
        MARGIN_X + 6,
        CONTENT_WIDTH - 12
      );
      pdf.drawKeyValueRow(
        "Approved Pickup Time:",
        sameTime ? `${approvedStr} (Same as proposed)` : approvedStr,
        MARGIN_X + 6,
        CONTENT_WIDTH - 12
      );

      if (includeNotes) {
        pdf.drawKeyValueRow(
          "Customer Note:",
          order.customerNote ? order.customerNote : "None",
          MARGIN_X + 6,
          CONTENT_WIDTH - 12
        );
        pdf.drawKeyValueRow(
          "Admin Note:",
          order.adminNote ? order.adminNote : "None",
          MARGIN_X + 6,
          CONTENT_WIDTH - 12
        );
      }

      pdf.yTop += 4;

      // Items table
      pdf.ensureSpace(38);
      pdf.drawTextBlock("Items Ordered", MARGIN_X + 6, pdf.yTop, {
        font: pdf.fontBold,
        size: 9.5,
      });
      pdf.yTop += 14;

      const tableTop = pdf.yTop;
      pdf.drawRect(MARGIN_X + 6, tableTop, CONTENT_WIDTH - 12, 16, {
        fillColor: COLORS.surface,
      });

      const colItemX = MARGIN_X + 10;
      const colVariantX = MARGIN_X + 220;
      const colQtyX = MARGIN_X + 320;
      const colUnitX = MARGIN_X + 365;
      const colLineX = MARGIN_X + 435;

      pdf.drawTextBlock("Item", colItemX, tableTop + 4, {
        font: pdf.fontBold,
        size: 8,
        color: COLORS.muted,
        maxWidth: 205,
        singleLine: true,
      });
      pdf.drawTextBlock("Variant", colVariantX, tableTop + 4, {
        font: pdf.fontBold,
        size: 8,
        color: COLORS.muted,
        maxWidth: 95,
        singleLine: true,
      });
      pdf.drawTextBlock("Qty", colQtyX, tableTop + 4, {
        font: pdf.fontBold,
        size: 8,
        color: COLORS.muted,
        maxWidth: 40,
        align: "right",
        singleLine: true,
      });
      pdf.drawTextBlock("Unit", colUnitX, tableTop + 4, {
        font: pdf.fontBold,
        size: 8,
        color: COLORS.muted,
        maxWidth: 65,
        align: "right",
        singleLine: true,
      });
      pdf.drawTextBlock("Line Total", colLineX, tableTop + 4, {
        font: pdf.fontBold,
        size: 8,
        color: COLORS.muted,
        maxWidth: 60,
        align: "right",
        singleLine: true,
      });
      pdf.yTop = tableTop + 18;

      for (const item of order.items) {
        const itemName = sanitizeForPdf(item.itemNameSnapshot) || "Item";
        const variantLabel = sanitizeForPdf(item.variantLabelSnapshot) || "Standard";
        const itemH = pdf.measureTextHeight(itemName, pdf.fontRegular, 8.5, 205);
        const varH = pdf.measureTextHeight(variantLabel, pdf.fontRegular, 8.5, 95);
        const rowH = Math.max(itemH, varH, 12) + 4;

        pdf.ensureSpace(rowH);
        const rowY = pdf.yTop;

        pdf.drawTextBlock(itemName, colItemX, rowY, {
          size: 8.5,
          maxWidth: 205,
        });
        pdf.drawTextBlock(variantLabel, colVariantX, rowY, {
          size: 8.5,
          color: COLORS.muted,
          maxWidth: 95,
        });
        pdf.drawTextBlock(String(item.quantity), colQtyX, rowY, {
          size: 8.5,
          maxWidth: 40,
          align: "right",
          singleLine: true,
        });
        pdf.drawTextBlock(formatMoney(item.unitPrice), colUnitX, rowY, {
          size: 8.5,
          maxWidth: 65,
          align: "right",
          singleLine: true,
        });
        pdf.drawTextBlock(
          formatMoney(item.unitPrice * item.quantity),
          colLineX,
          rowY,
          {
            font: pdf.fontBold,
            size: 8.5,
            maxWidth: 60,
            align: "right",
            singleLine: true,
          }
        );

        pdf.yTop = rowY + rowH;
      }

      // Total row
      pdf.ensureSpace(18);
      pdf.drawHLine(
        MARGIN_X + 6,
        MARGIN_X + CONTENT_WIDTH - 6,
        pdf.yTop + 1,
        COLORS.border,
        0.6
      );
      const totY = pdf.yTop + 4;
      pdf.drawTextBlock("Order Total", colUnitX - 30, totY, {
        font: pdf.fontBold,
        size: 9,
        maxWidth: 95,
        align: "right",
        singleLine: true,
      });
      pdf.drawTextBlock(formatMoney(order.total), colLineX, totY, {
        font: pdf.fontBold,
        size: 9,
        color: COLORS.amber,
        maxWidth: 60,
        align: "right",
        singleLine: true,
      });
      pdf.yTop = totY + 16;

      // Order Timeline
      if (includeTimeline && order.events.length > 0) {
        pdf.ensureSpace(32);
        pdf.drawTextBlock("Status Timeline", MARGIN_X + 6, pdf.yTop, {
          font: pdf.fontBold,
          size: 9.5,
        });
        pdf.yTop += 14;

        for (const ev of order.events) {
          const evStatus = ORDER_STATUS_LABELS[ev.status as OrderStatus] ?? ev.status;
          const evTime = formatTimestampToSecond(ev.createdAt);
          const evNote = sanitizeForPdf(ev.note);
          const line = `[${evTime}] (${ev.actorRole}) ${evStatus}${evNote ? ` - ${evNote}` : ""}`;
          const h =
            pdf.measureTextHeight(line, pdf.fontRegular, 8, CONTENT_WIDTH - 22) + 3;
          pdf.ensureSpace(h);
          const y = pdf.yTop;
          pdf.drawTextBlock(line, MARGIN_X + 12, y, {
            size: 8,
            color: COLORS.muted,
            maxWidth: CONTENT_WIDTH - 22,
          });
          pdf.yTop = y + h;
        }
        pdf.yTop += 4;
      }

      // Ratings for this order
      if (includeRatings) {
        const visibleRatings = order.ratings;
        pdf.ensureSpace(26);
        pdf.drawTextBlock("Customer Ratings", MARGIN_X + 6, pdf.yTop, {
          font: pdf.fontBold,
          size: 9.5,
        });
        pdf.yTop += 14;

        if (visibleRatings.length === 0) {
          pdf.ensureSpace(14);
          pdf.drawTextBlock(
            "No ratings submitted for this order.",
            MARGIN_X + 12,
            pdf.yTop,
            {
              size: 8.5,
              color: COLORS.muted,
            }
          );
          pdf.yTop += 14;
        } else {
          for (const r of visibleRatings) {
            const itemName = sanitizeForPdf(r.menuItem?.name) || "Menu Item";
            const review = sanitizeForPdf(r.reviewText);
            const hiddenTag = r.isHidden ? " [Hidden]" : "";
            const line = `${itemName}: ${r.stars}/5 stars${hiddenTag}${review ? ` - "${review}"` : ""}`;
            const h =
              pdf.measureTextHeight(line, pdf.fontRegular, 8.5, CONTENT_WIDTH - 22) +
              3;
            pdf.ensureSpace(h);
            const y = pdf.yTop;
            pdf.drawTextBlock(line, MARGIN_X + 12, y, {
              size: 8.5,
              maxWidth: CONTENT_WIDTH - 22,
            });
            pdf.yTop = y + h;
          }
        }
        pdf.yTop += 4;
      }

      // Payment Screenshot
      if (includeScreenshots) {
        pdf.ensureSpace(24);
        pdf.drawTextBlock("Payment Screenshot", MARGIN_X + 6, pdf.yTop, {
          font: pdf.fontBold,
          size: 9.5,
        });
        pdf.yTop += 14;

        if (!order.paymentScreenshotPath) {
          pdf.ensureSpace(16);
          pdf.drawTextBlock("No screenshot uploaded", MARGIN_X + 12, pdf.yTop, {
            font: pdf.fontItalic,
            size: 8.5,
            color: COLORS.muted,
          });
          pdf.yTop += 16;
        } else {
          let rendered = false;
          const asset = await readUploadedFile(order.paymentScreenshotPath);

          if (asset) {
            try {
              const embedded = isPngBytes(asset.bytes)
                ? await doc.embedPng(asset.bytes)
                : isJpegBytes(asset.bytes)
                  ? await doc.embedJpg(asset.bytes)
                  : null;

              if (embedded) {
                const boxW = 240;
                const boxH = 155;
                pdf.ensureSpace(boxH + 12);
                const boxX = MARGIN_X + 12;
                const boxY = pdf.yTop;

                pdf.drawRect(boxX, boxY, boxW, boxH, {
                  fillColor: COLORS.surface,
                  borderColor: COLORS.border,
                  borderWidth: 0.75,
                });

                const maxW = boxW - 8;
                const maxH = boxH - 8;
                const scale = Math.min(
                  maxW / embedded.width,
                  maxH / embedded.height
                );
                const drawW = embedded.width * scale;
                const drawH = embedded.height * scale;
                const imgX = boxX + 4 + (maxW - drawW) / 2;
                const imgTopY = boxY + 4 + (maxH - drawH) / 2;

                pdf.page.drawImage(embedded, {
                  x: imgX,
                  y: PAGE_HEIGHT - imgTopY - drawH,
                  width: drawW,
                  height: drawH,
                });

                pdf.yTop = boxY + boxH + 8;
                rendered = true;
              }
            } catch {
              rendered = false;
            }
          }

          if (!rendered) {
            pdf.ensureSpace(28);
            const boxY = pdf.yTop;
            pdf.drawRect(MARGIN_X + 12, boxY, 240, 24, {
              fillColor: COLORS.surface,
              borderColor: COLORS.border,
              borderWidth: 0.75,
            });
            pdf.drawTextBlock("Screenshot unavailable", MARGIN_X + 20, boxY + 7, {
              font: pdf.fontItalic,
              size: 8.5,
              color: COLORS.muted,
              maxWidth: 224,
            });
            pdf.yTop = boxY + 30;
          }
        }
      }

      if (idx < orders.length - 1) {
        pdf.ensureSpace(16);
        pdf.drawHLine(
          MARGIN_X,
          MARGIN_X + CONTENT_WIDTH,
          pdf.yTop + 4,
          COLORS.divider,
          1
        );
        pdf.yTop += 14;
      }
    }
  }

  // =========================================================================
  // 4. FOOTER ON EVERY PAGE (Page X of Y, date range, cafe name)
  // =========================================================================
  const pages = doc.getPages();
  const totalPages = pages.length;

  pages.forEach((page, i) => {
    const footerTopY = PAGE_HEIGHT - 34;
    const linePy = PAGE_HEIGHT - (footerTopY - 6);
    page.drawLine({
      start: { x: MARGIN_X, y: linePy },
      end: { x: MARGIN_X + CONTENT_WIDTH, y: linePy },
      color: COLORS.border,
      thickness: 0.75,
    });

    const pageLabel = `Page ${i + 1} of ${totalPages}`;
    const drawFooterText = (
      txt: string,
      x: number,
      maxWidth: number,
      align: "left" | "center" | "right"
    ) => {
      const safe = makeWinAnsiSafe(fontRegular, txt);
      const w = fontRegular.widthOfTextAtSize(safe, 8);
      let drawX = x;
      if (align === "right") drawX = x + Math.max(0, maxWidth - w);
      else if (align === "center") drawX = x + Math.max(0, (maxWidth - w) / 2);

      page.drawText(safe, {
        x: drawX,
        y: PAGE_HEIGHT - footerTopY - 8 * 0.85,
        font: fontRegular,
        size: 8,
        color: COLORS.muted,
      });
    };

    drawFooterText(safeCafeName, MARGIN_X, 170, "left");
    drawFooterText(safeDateRange, MARGIN_X + 170, CONTENT_WIDTH - 340, "center");
    drawFooterText(pageLabel, MARGIN_X + CONTENT_WIDTH - 170, 170, "right");
  });

  return doc.save();
}
