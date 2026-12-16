import { ORDER_STATUS } from "@/lib/constants";

export interface LatestOrderForSummary {
  id: string;
  status: string;
  total: number;
  paymentScreenshotPath: string | null;
  createdAt: Date;
  items: {
    id: string;
    quantity: number;
    unitPrice: number;
    itemNameSnapshot: string;
    variantLabelSnapshot: string | null;
  }[];
}

/** Summarizes payment state, ordered food items, and timestamp for admin alerts. */
export function summarizeLatestOrderPayment(
  latestOrder: LatestOrderForSummary | undefined
) {
  if (!latestOrder) {
    return {
      hasMadePayment: false,
      paymentStatusLabel: "No payment yet",
      orderId: null,
      orderStatus: null,
      total: null,
      paidAt: null,
      paymentScreenshotPath: null,
      foodItems: [] as {
        name: string;
        variant: string | null;
        quantity: number;
        unitPrice: number;
      }[],
    };
  }

  let hasMadePayment = false;
  let paymentStatusLabel = "No payment";

  if (latestOrder.status === ORDER_STATUS.PAYMENT_REJECTED) {
    hasMadePayment = false;
    paymentStatusLabel = "Payment Rejected";
  } else if (latestOrder.status === ORDER_STATUS.CANCELLED) {
    hasMadePayment = Boolean(latestOrder.paymentScreenshotPath);
    paymentStatusLabel = latestOrder.paymentScreenshotPath
      ? "Paid (Order Cancelled)"
      : "Cancelled (Unpaid)";
  } else if (latestOrder.status === ORDER_STATUS.AWAITING_PAYMENT_REVIEW) {
    hasMadePayment = Boolean(latestOrder.paymentScreenshotPath);
    paymentStatusLabel = "Paid — Awaiting Review";
  } else {
    hasMadePayment = true;
    paymentStatusLabel = "Paid — Verified";
  }

  return {
    hasMadePayment,
    paymentStatusLabel,
    orderId: latestOrder.id,
    orderStatus: latestOrder.status,
    total: latestOrder.total,
    paidAt: latestOrder.createdAt,
    paymentScreenshotPath: latestOrder.paymentScreenshotPath,
    foodItems: latestOrder.items.map((it) => ({
      name: it.itemNameSnapshot,
      variant: it.variantLabelSnapshot,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    })),
  };
}
