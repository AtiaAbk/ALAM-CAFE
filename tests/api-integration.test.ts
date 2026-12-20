import { describe, it } from "node:test";
import assert from "node:assert/strict";

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3001";

function extractCookie(setCookieHeader: string | null): string | null {
  if (!setCookieHeader) return null;
  const first = setCookieHeader.split(";")[0]?.trim();
  return first || null;
}

describe("API Security & Integration Tests", () => {
  it("renders the marketing home page and serves static hero/menu images", async () => {
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.headers.get("x-content-type-options"), "nosniff");
    const html = await homeRes.text();
    assert.match(html, /Institute Cafe/);
    assert.match(html, /\/images\/hero-reference-bg\.jpg/);

    for (const img of [
      "/images/hero-reference-bg.jpg",
      "/images/signature-latte.jpg",
      "/images/artisan-bakery.jpg",
      "/images/gourmet-meals.jpg",
    ]) {
      const imgRes = await fetch(`${BASE_URL}${img}`);
      assert.equal(imgRes.status, 200, `Expected 200 for ${img}, got ${imgRes.status}`);
      assert.match(imgRes.headers.get("content-type") ?? "", /^image\/(jpeg|png)/);
    }
  });

  it("returns defensive security headers on responses", async () => {
    const res = await fetch(`${BASE_URL}/login`, { redirect: "manual" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  });

  it("blocks unauthenticated access to protected endpoints", async () => {
    const endpoints = [
      "/api/menu",
      "/api/orders",
      "/api/customer/profile",
      "/api/notifications",
      "/api/uploads/payment-nonexistent.png",
    ];
    for (const path of endpoints) {
      const res = await fetch(`${BASE_URL}${path}`);
      assert.equal(res.status, 401, `Expected 401 for ${path}, got ${res.status}`);
    }

    const adminEndpoints = ["/api/admin/orders", "/api/admin/settings", "/api/admin/customers"];
    for (const path of adminEndpoints) {
      const res = await fetch(`${BASE_URL}${path}`);
      assert.ok(
        res.status === 401 || res.status === 403,
        `Expected 401/403 for ${path}, got ${res.status}`
      );
    }
  });

  it("returns 400 on malformed JSON payloads instead of 500", async () => {
    for (const path of ["/api/auth/login", "/api/auth/register", "/api/auth/reset-password"]) {
      const res = await fetch(`${BASE_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      });
      assert.equal(res.status, 400, `Expected 400 for malformed JSON on ${path}, got ${res.status}`);
    }
  });

  it("prevents email enumeration on forgot-password", async () => {
    const res = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `nonexistent-${Date.now()}@example.com` }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as { ok?: boolean; message?: string };
    assert.equal(data.ok, true);
    assert.match(data.message ?? "", /If an account exists/i);
  });

  it("supports customer registration, menu access, input validation, and blocks admin RBAC", async () => {
    const testEmail = `audit-test-${Date.now()}@example.com`;
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Audit Test User",
        email: testEmail,
        phone: "0123456789",
        password: "TestPassword123!",
        confirmPassword: "TestPassword123!",
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = extractCookie(regRes.headers.get("set-cookie"));
    assert.ok(cookie, "Expected session cookie after registration");

    // Customer can access /api/menu
    const menuRes = await fetch(`${BASE_URL}/api/menu`, {
      headers: { Cookie: cookie },
    });
    assert.equal(menuRes.status, 200);
    const menuData = (await menuRes.json()) as { categories?: unknown[] };
    assert.ok(Array.isArray(menuData.categories));

    // Customer is blocked from admin endpoints (403)
    const adminRes = await fetch(`${BASE_URL}/api/admin/orders`, {
      headers: { Cookie: cookie },
    });
    assert.equal(adminRes.status, 403);

    // Order endpoint rejects non-payment upload paths
    const badOrderRes = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify({
        customerName: "Audit Test User",
        alamId: "ALAM9999",
        identityConfirmed: true,
        proposedPickupTime: new Date().toISOString(),
        proposedPickupLocalTime: "12:00",
        paymentScreenshotPath: "/uploads/menu-fake.png",
        items: [{ menuItemId: "nonexistent", quantity: 1 }],
      }),
    });
    assert.equal(badOrderRes.status, 400);
  });

  it("allows seeded admin login and admin API access", async () => {
    const adminEmail = process.env.ADMIN_EMAIL || "admin@alamcafe.local";
    const adminPassword = process.env.ADMIN_PASSWORD || "change-this-admin-password";

    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookie(loginRes.headers.get("set-cookie"));
    assert.ok(cookie, "Expected admin session cookie");

    const ordersRes = await fetch(`${BASE_URL}/api/admin/orders`, {
      headers: { Cookie: cookie },
    });
    assert.equal(ordersRes.status, 200);

    const settingsRes = await fetch(`${BASE_URL}/api/admin/settings`, {
      headers: { Cookie: cookie },
    });
    assert.equal(settingsRes.status, 200);
    const settingsData = (await settingsRes.json()) as { settings?: Record<string, unknown> };
    assert.ok(settingsData.settings);
    assert.equal("emailApiKey" in settingsData.settings, false, "API key must not be exposed");
  });
});
