import { formatTime12h } from "./constants";

export function validateFullName(name: string): { valid: boolean; value: string; error?: string } {
  const value = name.trim();
  if (value.length < 2) {
    return { valid: false, value, error: "Full name must be at least 2 characters." };
  }
  if (value.length > 100) {
    return { valid: false, value, error: "Full name must be 100 characters or fewer." };
  }
  return { valid: true, value };
}

export function validateEmail(email: string): { valid: boolean; value: string; error?: string } {
  const value = email.trim().toLowerCase();
  if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) {
    return { valid: false, value, error: "Please enter a valid email address." };
  }
  return { valid: true, value };
}

export function validateAlamId(alamId: string): { valid: boolean; value: string; error?: string } {
  const value = alamId.trim();
  if (!/^[A-Za-z0-9]{4,30}$/.test(value)) {
    return {
      valid: false,
      value,
      error: "ALAM ID must be 4–30 alphanumeric characters (letters and numbers only).",
    };
  }
  return { valid: true, value };
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function validatePickupTimeWithinHours(
  dateInput: Date | string,
  hoursStart: string,
  hoursEnd: string,
  localTimeOverride?: string
): { valid: boolean; date: Date | null; error?: string } {
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, date: null, error: "Please choose a valid pickup date and time." };
  }

  const startMins = parseTimeToMinutes(hoursStart);
  const endMins = parseTimeToMinutes(hoursEnd);
  if (startMins === null || endMins === null) {
    return { valid: true, date: parsed };
  }

  let pickedMins: number | null = null;
  if (localTimeOverride) {
    pickedMins = parseTimeToMinutes(localTimeOverride);
  }
  if (pickedMins === null) {
    pickedMins = parsed.getHours() * 60 + parsed.getMinutes();
  }

  const formattedWindow = `${formatTime12h(hoursStart)} – ${formatTime12h(hoursEnd)}`;

  if (startMins <= endMins) {
    if (pickedMins < startMins || pickedMins > endMins) {
      return {
        valid: false,
        date: null,
        error: `Pickup time must be between ${formattedWindow}.`,
      };
    }
  } else {
    // Overnight hours support
    if (pickedMins < startMins && pickedMins > endMins) {
      return {
        valid: false,
        date: null,
        error: `Pickup time must be between ${formattedWindow}.`,
      };
    }
  }

  return { valid: true, date: parsed };
}

export function sanitizeForPdf(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/\r\n/g, "\n")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/[^\x20-\x7E\n\u00A0-\u00FF]/g, "?")
    .trim();
}
