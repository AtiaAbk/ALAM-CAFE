import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  validateAlamId,
  validateEmail,
  validateFullName,
  validatePickupTimeWithinHours,
  sanitizeForPdf,
} from "../lib/validation";
import {
  constantTimeEqual,
  generateSixDigitResetCode,
  hashResetCode,
} from "../lib/password-reset";
import { formatCurrency, formatTime12h } from "../lib/constants";

describe("Validation helpers", () => {
  it("validates full names", () => {
    assert.equal(validateFullName("  Ayesha Rahman  ").valid, true);
    assert.equal(validateFullName("Ayesha Rahman").value, "Ayesha Rahman");
    assert.equal(validateFullName("A").valid, false);
    assert.equal(validateFullName("A".repeat(101)).valid, false);
  });

  it("validates and normalizes emails", () => {
    const ok = validateEmail("  User@Example.COM ");
    assert.equal(ok.valid, true);
    assert.equal(ok.value, "user@example.com");
    assert.equal(validateEmail("not-an-email").valid, false);
    assert.equal(validateEmail("").valid, false);
  });

  it("validates ALAM IDs (4-30 alphanumeric)", () => {
    assert.equal(validateAlamId("ALAM2026").valid, true);
    assert.equal(validateAlamId("123").valid, false);
    assert.equal(validateAlamId("ALAM-2026").valid, false);
    assert.equal(validateAlamId("A".repeat(31)).valid, false);
  });

  it("validates pickup time within cafe hours", () => {
    const inside = validatePickupTimeWithinHours(
      "2026-12-20T12:30:00Z",
      "08:00",
      "21:20",
      "12:30"
    );
    assert.equal(inside.valid, true);

    const outside = validatePickupTimeWithinHours(
      "2026-12-20T23:00:00Z",
      "08:00",
      "21:20",
      "23:00"
    );
    assert.equal(outside.valid, false);

    const invalidDate = validatePickupTimeWithinHours("not-a-date", "08:00", "21:20");
    assert.equal(invalidDate.valid, false);
  });

  it("sanitizes PDF strings", () => {
    assert.equal(sanitizeForPdf("Hello\x00World\r\nTest"), "HelloWorld\nTest");
  });
});

describe("Password reset helpers", () => {
  it("generates 6-digit numeric reset codes", () => {
    for (let i = 0; i < 10; i++) {
      const code = generateSixDigitResetCode();
      assert.match(code, /^\d{6}$/);
    }
  });

  it("hashes and compares reset codes in constant time", async () => {
    const h1 = await hashResetCode("user-1", "123456");
    const h2 = await hashResetCode("user-1", "123456");
    const h3 = await hashResetCode("user-1", "654321");
    assert.equal(constantTimeEqual(h1, h2), true);
    assert.equal(constantTimeEqual(h1, h3), false);
  });
});

describe("Formatting helpers", () => {
  it("formats currency and 12h time", () => {
    assert.equal(formatCurrency(12.5), "RM 12.50");
    assert.equal(formatTime12h("08:00"), "8:00 AM");
    assert.equal(formatTime12h("21:20"), "9:20 PM");
  });
});
