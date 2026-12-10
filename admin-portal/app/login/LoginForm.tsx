"use client";

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { ShieldCheck, Mail, Phone, LockKeyhole, RefreshCw, ArrowRight } from "lucide-react";

function normalizePhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("0")) return `+234${compact.slice(1)}`;
  if (/^234\d+$/.test(compact)) return `+${compact}`;
  return compact;
}

export default function LoginForm() {
  const router = useRouter();
  const supabase = useMemo(
    () => createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
    ),
    []
  );
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success">("error");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = normalizePhone(phone);
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setMessage("Enter a valid phone number, including country code.");
      setMessageType("error");
      setLoading(false);
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error) {
        setMessage("Invalid email, phone number or password.");
        setMessageType("error");
        return;
      }
      const response = await fetch(
        `/api/auth/admin-role?phone=${encodeURIComponent(normalizedPhone)}`,
        { method: "GET", cache: "no-store" }
      );
      if (!response.ok) {
        await supabase.auth.signOut();
        setMessage("The details do not match an active administrator account.");
        setMessageType("error");
        return;
      }
      router.replace("/auth/complete");
      router.refresh();
    } catch {
      await supabase.auth.signOut();
      setMessage("Unable to complete sign-in. Please try again.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordRecovery() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setMessage("Enter your registered administrator email first.");
      setMessageType("error");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/set-password`,
      });
      if (error) throw error;
      setMessage("Password setup link sent. Check your registered email.");
      setMessageType("success");
    } catch {
      setMessage("Unable to send the password setup link. Please try again.");
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-form">
      <div className="otp-header">
        <div className="otp-icon"><ShieldCheck size={30} strokeWidth={1.8} /></div>
        <span className="otp-overline">SECURE ADMINISTRATOR ACCESS</span>
        <h3>Sign in to Abijob Admin</h3>
        <p>Use the email address, registered phone number and password linked to your administrator account.</p>
      </div>

      <form className="otp-verification-form" onSubmit={handleSubmit}>
        <div className="otp-input-section">
          <label htmlFor="admin-email">Email address</label>
          <div className="otp-email-card">
            <div className="otp-email-icon"><Mail size={20} /></div>
            <div><span>ADMIN EMAIL</span><strong>Your invited administrator email</strong></div>
          </div>
          <input id="admin-email" type="email" autoComplete="username" placeholder="Enter your registered email" value={email} onChange={e => setEmail(e.target.value)} required />
        </div>

        <div className="otp-input-section">
          <label htmlFor="admin-phone">Phone number</label>
          <div className="otp-email-card">
            <div className="otp-email-icon"><Phone size={20} /></div>
            <div><span>REGISTERED PHONE</span><strong>Include your country code</strong></div>
          </div>
          <input id="admin-phone" type="tel" autoComplete="tel" placeholder="+234..." value={phone} onChange={e => setPhone(e.target.value)} required />
        </div>

        <div className="otp-input-section">
          <label htmlFor="admin-password">Password</label>
          <input id="admin-password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e => setPassword(e.target.value)} required />
        </div>

        <p className="otp-input-hint"><LockKeyhole size={14} /> Only invited and active administrators can sign in.</p>
        <button type="submit" className="login-submit-button otp-verify-button" disabled={loading}>
          {loading ? <><RefreshCw size={17} className="animate-spin" /> Signing in...</> : <>Sign in securely <ArrowRight size={17} /></>}
        </button>
      </form>

      <button type="button" className="otp-resend-button" onClick={() => void handlePasswordRecovery()} disabled={loading}>
        Forgot password? Send a secure setup link
      </button>

      {message && <div className={`login-message ${messageType}`} role="status" aria-live="polite">{message}</div>}
    </div>
  );
}
