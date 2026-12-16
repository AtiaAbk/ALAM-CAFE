"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Coffee,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
} from "lucide-react";
import { useToast } from "@/components/ToastProvider";

type AuthView = "login" | "forgot_request" | "forgot_reset";

async function safeReadJson(res: Response): Promise<{
  data: Record<string, unknown> | null;
  rawText: string;
}> {
  const rawText = await res.text().catch(() => "");
  if (!rawText) return { data: null, rawText: "" };
  try {
    return { data: JSON.parse(rawText) as Record<string, unknown>, rawText };
  } catch {
    return { data: null, rawText };
  }
}

export function LoginForm() {
  const searchParams = useSearchParams();
  const { addToast } = useToast();

  const [view, setView] = useState<AuthView>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Forgot/reset state
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const resetPasswordsMismatch =
    confirmNewPassword.length > 0 && newPassword !== confirmNewPassword;

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldownSec]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const { data } = await safeReadJson(res);
      if (!res.ok || !data?.user) {
        const msg =
          (typeof data?.error === "string" && data.error) ||
          `Login failed (HTTP ${res.status}).`;
        setError(msg);
        addToast(msg, "error");
        return;
      }

      const user = data.user as { name: string; role: string };
      addToast(`Welcome back, ${user.name}!`, "success");
      const next = searchParams.get("next");
      const destination =
        next && next.startsWith("/") && !next.startsWith("//")
          ? next
          : user.role === "ADMIN"
            ? "/admin/dashboard"
            : "/menu";
      window.location.assign(destination);
    } catch {
      setError("Network error while logging in. Please check your connection.");
      addToast("Network error while logging in.", "error");
    } finally {
      setLoading(false);
    }
  };

  const sendResetCode = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const { data, rawText } = await safeReadJson(res);
      if (!res.ok) {
        const msg =
          (typeof data?.error === "string" && data.error) ||
          (res.status >= 500
            ? `Email server error (HTTP ${res.status}). Please check email service settings.`
            : rawText.slice(0, 200) || `Could not send reset code (HTTP ${res.status}).`);
        setError(msg);
        addToast(msg, "error");
        return;
      }

      const msg =
        (typeof data?.message === "string" && data.message) ||
        `A 6-digit verification code has been sent to ${email}.`;
      setInfoMessage(msg);
      setResendCooldownSec(60);
      addToast("Verification code sent! Check your inbox and spam folder.", "success");
      setView("forgot_reset");
    } catch {
      const msg = "Network error while sending verification code. Please try again.";
      setError(msg);
      addToast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendResetCode();
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (newPassword.length < 6) {
      const msg = "New password must be at least 6 characters.";
      setError(msg);
      addToast(msg, "error");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      const msg = "Passwords do not match.";
      setError(msg);
      addToast(msg, "error");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code: resetCode,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const { data } = await safeReadJson(res);
      if (!res.ok) {
        const msg =
          (typeof data?.error === "string" && data.error) ||
          `Could not reset password (HTTP ${res.status}).`;
        setError(msg);
        addToast(msg, "error");
        return;
      }

      addToast("Password updated! Sign in with your new password.", "success");
      setPassword("");
      setResetCode("");
      setNewPassword("");
      setConfirmNewPassword("");
      setInfoMessage("Password updated! You can now sign in with your new password.");
      setView("login");
    } catch {
      setError("Network error while resetting password.");
      addToast("Network error while resetting password.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto mt-4 max-w-md sm:mt-10">
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-700 text-white">
            {view === "login" ? (
              <Coffee className="h-6 w-6" />
            ) : (
              <KeyRound className="h-6 w-6" />
            )}
          </div>
          <h1 className="text-xl font-bold text-stone-900">
            {view === "login" ? "Sign in to Institute Cafe" : "Reset Account Password"}
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            {view === "login"
              ? "Customers and admins sign in using the same portal."
              : view === "forgot_request"
                ? "Enter your customer or admin email to receive a 6-digit verification code."
                : "Enter the 6-digit code sent to your email and choose a new password."}
          </p>
        </div>

        {infoMessage ? (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {infoMessage}
          </div>
        ) : null}

        {view === "login" ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-stone-700">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-stone-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setView("forgot_request");
                  }}
                  className="text-xs font-semibold text-amber-700 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showLoginPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"
                  aria-label={showLoginPassword ? "Hide password" : "Show password"}
                >
                  {showLoginPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Sign In
            </button>
          </form>
        ) : view === "forgot_request" ? (
          <form onSubmit={handleRequestResetCode} className="space-y-4">
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Account Email (Customer or Admin)
              </label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
              />
            </div>

            {error ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              Send Verification Code
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfoMessage(null);
                  setView("login");
                }}
                className="inline-flex items-center gap-1 font-semibold text-stone-600 hover:text-stone-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView("forgot_reset");
                }}
                className="font-semibold text-amber-700 hover:underline"
              >
                Already have a code?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmResetPassword} className="space-y-4">
            <div>
              <label
                htmlFor="confirm-reset-email"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Email
              </label>
              <input
                id="confirm-reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="reset-code"
                  className="block text-sm font-medium text-stone-700"
                >
                  6-Digit Verification Code
                </label>
                <button
                  type="button"
                  disabled={loading || resendCooldownSec > 0 || !email.trim()}
                  onClick={() => void sendResetCode()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline disabled:text-stone-400 disabled:no-underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  {resendCooldownSec > 0 ? `Resend (${resendCooldownSec}s)` : "Resend code"}
                </button>
              </div>
              <input
                id="reset-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 font-mono text-base tracking-widest outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"
                  aria-label={showNewPassword ? "Hide password" : "Show password"}
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-new-password"
                className="mb-1 block text-sm font-medium text-stone-700"
              >
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type={showNewPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${
                  resetPasswordsMismatch
                    ? "border-red-400 focus:border-red-600 focus:ring-red-600/15"
                    : "border-stone-300 focus:border-amber-700 focus:ring-amber-700/15"
                }`}
              />
              {resetPasswordsMismatch ? (
                <p className="mt-1 text-xs font-medium text-red-600">
                  Passwords do not match.
                </p>
              ) : null}
            </div>

            {error ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading || resetPasswordsMismatch}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Reset Password
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setInfoMessage(null);
                  setView("login");
                }}
                className="inline-flex items-center gap-1 font-semibold text-stone-600 hover:text-stone-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView("forgot_request");
                }}
                className="font-semibold text-amber-700 hover:underline"
              >
                Change email
              </button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-stone-600">
          New student or staff member?{" "}
          <Link href="/register" className="font-semibold text-amber-700 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
