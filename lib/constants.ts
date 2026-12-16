export const ORDER_STATUS = {
  AWAITING_PAYMENT_REVIEW: "AWAITING_PAYMENT_REVIEW",
  PAYMENT_REJECTED: "PAYMENT_REJECTED",
  ACCEPTED: "ACCEPTED",
  TIME_CHANGE_PROPOSED: "TIME_CHANGE_PROPOSED",
  PREPARING: "PREPARING",
  READY_FOR_PICKUP: "READY_FOR_PICKUP",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  ORDER_STATUS.AWAITING_PAYMENT_REVIEW,
  ORDER_STATUS.PAYMENT_REJECTED,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.TIME_CHANGE_PROPOSED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY_FOR_PICKUP,
];

export const TERMINAL_ORDER_STATUSES: OrderStatus[] = [
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.CANCELLED,
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  AWAITING_PAYMENT_REVIEW: "Awaiting Payment Review",
  PAYMENT_REJECTED: "Payment Rejected",
  ACCEPTED: "Accepted",
  TIME_CHANGE_PROPOSED: "Time Change Proposed",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for Pickup",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const ALLOWED_ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  AWAITING_PAYMENT_REVIEW: [
    ORDER_STATUS.ACCEPTED,
    ORDER_STATUS.PAYMENT_REJECTED,
    ORDER_STATUS.CANCELLED,
  ],
  PAYMENT_REJECTED: [
    ORDER_STATUS.ACCEPTED,
    ORDER_STATUS.CANCELLED,
  ],
  ACCEPTED: [
    ORDER_STATUS.TIME_CHANGE_PROPOSED,
    ORDER_STATUS.PREPARING,
    ORDER_STATUS.CANCELLED,
  ],
  TIME_CHANGE_PROPOSED: [
    ORDER_STATUS.TIME_CHANGE_PROPOSED,
    ORDER_STATUS.ACCEPTED,
    ORDER_STATUS.PREPARING,
    ORDER_STATUS.CANCELLED,
  ],
  PREPARING: [
    ORDER_STATUS.READY_FOR_PICKUP,
    ORDER_STATUS.CANCELLED,
  ],
  READY_FOR_PICKUP: [
    ORDER_STATUS.COMPLETED,
    ORDER_STATUS.CANCELLED,
  ],
  COMPLETED: [],
  CANCELLED: [],
};

export const DEFAULT_SETTINGS: Record<string, string> = {
  cafeName: "Institute Cafe",
  cafeContact: "cafe@institute.edu",
  pickupHoursStart: "08:00",
  pickupHoursEnd: "21:20",
  cafeOpen: "true",
  paymentQrPath: "",
  paymentInstructions:
    "Scan the payment QR code above, complete the transfer, and upload your payment screenshot before submitting.",
  refreshIntervalSec: "10",
  dataRetentionDays: "7",
  notifyBrowser: "true",
  notifySound: "true",
};

export function formatTime12h(hhmm: string | null | undefined): string {
  if (!hhmm) return "";
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const mins = match[2];
  if (!Number.isFinite(h24) || h24 < 0 || h24 > 23) return hhmm;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins} ${period}`;
}

export const CURRENCY_SYMBOL = "RM";

export function formatCurrency(amount: number | null | undefined): string {
  const numeric = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `${CURRENCY_SYMBOL} ${numeric.toFixed(2)}`;
}

export const CUSTOMER_CANCEL_WINDOW_MINUTES = 5;
export const CUSTOMER_CANCEL_WINDOW_MS = CUSTOMER_CANCEL_WINDOW_MINUTES * 60 * 1000;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
] as const;
