import { Resend } from "resend";
import { getEnvironment } from "./environment";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.RESEND_FROM_EMAIL || "Clock-In Pro <onboarding@resend.dev>";
const APP_URL = process.env.APP_URL || "http://localhost:5000";
/** Images must load from a public URL even when emails are sent from local development. */
const ASSET_URL = process.env.PUBLIC_ASSET_URL || "https://clockinpro.autostrata.ai";

const FONT = "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SF Mono','JetBrains Mono',Menlo,Consolas,'Courier New',monospace";
const INK = "#111827";
const BODY = "#4b5563";
const MUTED = "#8b8fa8";
const BRAND = "#4f46e5";
const BRAND_TO = "#8b5cf6";

export type SendResult = { ok: boolean; id?: string; skipped?: boolean; error?: unknown };

async function send(to: string, subject: string, html: string, text: string): Promise<SendResult> {
  if (!resend) {
    console.warn(`[email] RESEND_API_KEY not set — skipping email to ${to}: ${subject}`);
    return { ok: false, skipped: true };
  }
  try {
    const env = getEnvironment();
    const finalSubject = env === "production" ? subject : `[${env.toUpperCase()}] ${subject}`;
    const result = await resend.emails.send({ from: FROM, to, subject: finalSubject, html, text });
    if (result.error) {
      console.error("[email] send failed:", result.error);
      return { ok: false, error: result.error };
    }
    return { ok: true, id: result.data?.id };
  } catch (err) {
    console.error("[email] send threw:", err);
    return { ok: false, error: err };
  }
}

// ──────────────────────────────────────────────
// Building blocks (inline styles + tables so Gmail, Outlook and Apple Mail all agree)
// ──────────────────────────────────────────────

interface LayoutOptions {
  preheader: string; // hidden inbox preview text
  eyebrow?: string; // small uppercase label above the title
  title: string;
  body: string;
  cta?: { label: string; href: string };
  footnote?: string;
}

function layout({ preheader, eyebrow, title, body, cta, footnote }: LayoutOptions): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#eef0f7;-webkit-font-smoothing:antialiased;">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef0f7;">
<tr><td align="center" style="padding:36px 14px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
  <tr><td style="padding:0 6px 18px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;"><img src="${ASSET_URL}/email-logo.png" width="36" height="36" alt="Clock-In Pro" style="display:block;border:0;border-radius:9px;"></td>
      <td style="vertical-align:middle;padding-left:11px;font:700 17px ${FONT};color:#1e1b4b;letter-spacing:-0.2px;">Clock-In Pro</td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;border:1px solid #e3e5ef;border-radius:20px;overflow:hidden;">
    <div style="height:5px;line-height:5px;font-size:0;background:${BRAND};background-image:linear-gradient(90deg,${BRAND},${BRAND_TO});">&nbsp;</div>
    <div style="padding:34px 34px 32px;">
      ${eyebrow ? `<p style="margin:0 0 10px;font:600 11px ${FONT};letter-spacing:1.4px;text-transform:uppercase;color:#6366f1;">${escapeHtml(eyebrow)}</p>` : ""}
      <h1 style="margin:0 0 14px;font:700 24px/1.3 ${FONT};color:${INK};letter-spacing:-0.4px;">${escapeHtml(title)}</h1>
      <div style="font:400 15px/1.65 ${FONT};color:${BODY};">${body}</div>
      ${cta ? button(cta.label, cta.href) : ""}
      ${footnote ? `<p style="margin:26px 0 0;padding-top:18px;border-top:1px solid #eef0f5;font:400 13px/1.6 ${FONT};color:${MUTED};">${footnote}</p>` : ""}
    </div>
  </td></tr>
  <tr><td style="padding:22px 10px 0;text-align:center;font:400 12px/1.7 ${FONT};color:${MUTED};">
    Clock-In Pro · face-verified attendance for UK teams<br>
    <a href="${APP_URL}" style="color:${MUTED};text-decoration:underline;">${APP_URL.replace(/^https?:\/\//, "")}</a> · Made by Autostrata
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 4px;"><tr>
<td style="border-radius:12px;background:${BRAND};background-image:linear-gradient(135deg,${BRAND},${BRAND_TO});">
<a href="${href}" style="display:inline-block;padding:14px 26px;font:600 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:12px;">${escapeHtml(label)} &rarr;</a>
</td></tr></table>`;
}

/** The big 6-digit code panel. Letters are spaced for reading but copy as six plain digits. */
function codePanel(code: string, expiresMinutes: number): string {
  return `<div style="margin:26px 0 6px;padding:24px 16px 20px;border-radius:16px;background:#f5f3ff;border:1px solid #e4dcff;text-align:center;">
<div style="font:700 40px/1 ${MONO};letter-spacing:12px;padding-left:12px;color:#312e81;">${escapeHtml(code)}</div>
<div style="margin-top:12px;font:500 12px ${FONT};color:#7c7f9a;">Expires in ${expiresMinutes} minutes · works once</div>
</div>`;
}

/** Label/value rows for sign-in details. */
function detailRows(rows: Array<{ label: string; value: string; mono?: boolean; href?: string }>): string {
  const cells = rows
    .map((r, i) => {
      const value = r.href
        ? `<a href="${r.href}" style="color:${BRAND};text-decoration:none;font-weight:600;">${escapeHtml(r.value)}</a>`
        : escapeHtml(r.value);
      const border = i < rows.length - 1 ? "border-bottom:1px solid #e7e9f2;" : "";
      const valueFont = r.mono ? `600 18px ${MONO};letter-spacing:1px;color:${INK};` : `500 15px ${FONT};color:${INK};`;
      return `<tr><td style="padding:14px 18px;${border}">
<div style="font:600 11px ${FONT};letter-spacing:1px;text-transform:uppercase;color:${MUTED};margin-bottom:4px;">${escapeHtml(r.label)}</div>
<div style="font:${valueFont}word-break:break-all;">${value}</div></td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 6px;border-collapse:separate;border-spacing:0;background:#f8f9fc;border:1px solid #e7e9f2;border-radius:14px;">${cells}</table>`;
}

function londonTime(d = new Date()): string {
  return d.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });
}

// ──────────────────────────────────────────────
// One-time codes and staff onboarding
// ──────────────────────────────────────────────

/** Step 2 of signup: prove the admin owns the email before the organisation is created. */
export async function sendSignupCodeEmail(params: { to: string; firstName: string; organisationName: string; code: string; expiresMinutes: number }) {
  const html = layout({
    preheader: `Your code is ${params.code}. It expires in ${params.expiresMinutes} minutes.`,
    eyebrow: "Confirm your email",
    title: `Welcome, ${params.firstName}`,
    body: `<p style="margin:0;">You're one step away from setting up <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> on Clock-In Pro. Enter this code on the signup page to confirm your email address.</p>
${codePanel(params.code, params.expiresMinutes)}`,
    footnote: "Didn't try to sign up? You can ignore this email. No account is created until the code is entered.",
  });
  const text = `Welcome to Clock-In Pro, ${params.firstName}.

Your verification code for ${params.organisationName}: ${params.code}

It expires in ${params.expiresMinutes} minutes and works once.
Didn't try to sign up? Ignore this email. No account is created until the code is entered.`;
  return send(params.to, `${params.code} is your Clock-In Pro verification code`, html, text);
}

/** Second step of every admin sign-in. */
export async function sendLoginCodeEmail(params: { to: string; firstName: string; organisationName?: string | null; code: string; expiresMinutes: number }) {
  const where = params.organisationName ? ` for <b style="color:${INK};">${escapeHtml(params.organisationName)}</b>` : "";
  const html = layout({
    preheader: `Your sign-in code is ${params.code}.`,
    eyebrow: "Admin sign-in",
    title: "Your sign-in code",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, enter this code to finish signing in to your admin account${where}.</p>
${codePanel(params.code, params.expiresMinutes)}
<p style="margin:14px 0 0;font-size:13px;color:${MUTED};">Requested ${escapeHtml(londonTime())} (UK time)</p>`,
    footnote: `Not you? Someone entered your password correctly. <a href="${APP_URL}/forgot-password" style="color:${BRAND};font-weight:600;">Reset your password now</a> — without this code they still can't get in.`,
  });
  const text = `Hi ${params.firstName},

Your Clock-In Pro sign-in code: ${params.code}
It expires in ${params.expiresMinutes} minutes and works once.

Not you? Someone entered your password correctly. Reset it now: ${APP_URL}/forgot-password
Without this code they still can't get in.`;
  return send(params.to, `${params.code} is your Clock-In Pro sign-in code`, html, text);
}

/** Sent when an admin adds an employee: their sign-in link, email and temporary password. */
export async function sendEmployeeWelcomeEmail(params: {
  to: string;
  firstName: string;
  organisationName: string;
  adminName: string;
  tempPassword: string;
  loginUrl: string;
}) {
  const steps = [
    "Open the sign-in link on your phone and save it to your home screen.",
    "Sign in with your email and the temporary password above.",
    "Change your password in Settings, then set up face clock-in or a PIN.",
  ];
  const html = layout({
    preheader: `${params.adminName} added you to ${params.organisationName}. Your sign-in details are inside.`,
    eyebrow: params.organisationName,
    title: `You're on the team, ${params.firstName}`,
    body: `<p style="margin:0;">${escapeHtml(params.adminName)} has added you to <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> on Clock-In Pro. This is where you'll clock in and out and see your shifts.</p>
${detailRows([
  { label: "Sign-in link", value: params.loginUrl.replace(/^https?:\/\//, ""), href: params.loginUrl },
  { label: "Email", value: params.to },
  { label: "Temporary password", value: params.tempPassword, mono: true },
])}
<ol style="margin:22px 0 0;padding-left:20px;">${steps.map((s) => `<li style="margin:0 0 6px;">${escapeHtml(s)}</li>`).join("")}</ol>`,
    cta: { label: `Open ${params.organisationName} sign-in`, href: params.loginUrl },
    footnote: "This password is temporary. Please change it after you sign in, and don't share it with anyone. Wrong person? Let your manager know.",
  });
  const text = `Hi ${params.firstName},

${params.adminName} has added you to ${params.organisationName} on Clock-In Pro, where you'll clock in and out and see your shifts.

Sign-in link: ${params.loginUrl}
Email: ${params.to}
Temporary password: ${params.tempPassword}

1. ${steps[0]}
2. ${steps[1]}
3. ${steps[2]}

This password is temporary. Please change it after you sign in.`;
  return send(params.to, `${params.organisationName} has set up your Clock-In Pro account`, html, text);
}

// ──────────────────────────────────────────────
// Account and billing emails
// ──────────────────────────────────────────────

export async function sendInvitationEmail(params: { to: string; inviterName: string; organisationName: string; token: string; role: string }) {
  const link = `${APP_URL}/invite/${params.token}`;
  const asWhat = params.role === "admin" ? "an admin" : "a team member";
  const html = layout({
    preheader: `${params.inviterName} invited you to ${params.organisationName} on Clock-In Pro.`,
    eyebrow: params.organisationName,
    title: `You're invited to ${params.organisationName}`,
    body: `<p style="margin:0;">${escapeHtml(params.inviterName)} has invited you to join <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> on Clock-In Pro as ${asWhat}. Choose a password and you'll be able to clock in and see your shifts.</p>`,
    cta: { label: "Accept invitation", href: link },
    footnote: "This link expires in 7 days. Weren't expecting this? You can ignore this email.",
  });
  const text = `${params.inviterName} has invited you to join ${params.organisationName} on Clock-In Pro as ${asWhat}.

Accept the invitation: ${link}

This link expires in 7 days. Weren't expecting this? Ignore this email.`;
  return send(params.to, `You've been invited to ${params.organisationName}`, html, text);
}

export async function sendPasswordResetEmail(params: { to: string; firstName: string; token: string }) {
  const link = `${APP_URL}/reset-password?token=${params.token}`;
  const html = layout({
    preheader: "Choose a new password for Clock-In Pro. The link expires in 1 hour.",
    eyebrow: "Password reset",
    title: "Reset your password",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, tap the button below to choose a new password. The link expires in 1 hour and works once.</p>`,
    cta: { label: "Choose a new password", href: link },
    footnote: "Didn't ask for this? Ignore this email and your password stays the same.",
  });
  const text = `Hi ${params.firstName},

Choose a new Clock-In Pro password: ${link}
The link expires in 1 hour and works once.

Didn't ask for this? Ignore this email and your password stays the same.`;
  return send(params.to, "Reset your Clock-In Pro password", html, text);
}

/** Sent by the daily job to organisations whose free month is ending and who have no card on file. */
export async function sendTrialExpiringEmail(params: { to: string; firstName: string; organisationName: string; daysRemaining: number }) {
  const days = `${params.daysRemaining} day${params.daysRemaining === 1 ? "" : "s"}`;
  const html = layout({
    preheader: `Add a card so ${params.organisationName} keeps clocking in.`,
    eyebrow: "Free month",
    title: `Your free month ends in ${days}`,
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, the free month for <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> ends in ${days} and there's no card on file yet. Add one now so your team keeps clocking in without interruption.</p>`,
    cta: { label: "Add a card", href: `${APP_URL}/` },
    footnote: "£3.50 per active employee per month, or £3.00 on the annual plan. Admin seats are free. Cancel anytime.",
  });
  const text = `Hi ${params.firstName},

The free month for ${params.organisationName} ends in ${days} and there's no card on file yet. Add one here: ${APP_URL}/

£3.50 per active employee per month, or £3.00 on the annual plan. Admin seats are free. Cancel anytime.`;
  return send(params.to, `Your Clock-In Pro free month ends in ${days}`, html, text);
}

/** Sent from the Stripe trial_will_end webhook (3 days before the first charge). */
export async function sendTrialEndingEmail(params: { to: string; firstName: string; organisationName: string; seats: number; pricePerSeat: number; plan: "monthly" | "annual"; trialEndsAt: Date | null }) {
  const when = params.trialEndsAt ? params.trialEndsAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "in 3 days";
  const perPeriod = params.plan === "annual" ? params.seats * params.pricePerSeat * 12 : params.seats * params.pricePerSeat;
  const seats = `${params.seats} active employee${params.seats === 1 ? "" : "s"}`;
  const cadence = params.plan === "annual" ? " per month, billed annually" : " per month";
  const html = layout({
    preheader: `Your first charge for ${params.organisationName} is on ${when}.`,
    eyebrow: "Billing",
    title: "Your free month is ending",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, the free month for <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> ends on <b style="color:${INK};">${when}</b>. Your card will then be charged for <b style="color:${INK};">${seats}</b> at £${params.pricePerSeat.toFixed(2)} each${cadence}: about <b style="color:${INK};">£${perPeriod.toFixed(2)}</b>.</p>
<p style="margin:14px 0 0;">Nothing to do if that looks right. To change plan, update your card or cancel, open Billing in your dashboard.</p>`,
    cta: { label: "Open billing", href: `${APP_URL}/` },
  });
  const text = `Hi ${params.firstName},

The free month for ${params.organisationName} ends on ${when}. Your card will then be charged for ${seats} at £${params.pricePerSeat.toFixed(2)} each${cadence}: about £${perPeriod.toFixed(2)}.

Change plan, update your card or cancel: ${APP_URL}/`;
  return send(params.to, "Your Clock-In Pro free month is ending", html, text);
}

export async function sendPaymentFailedEmail(params: { to: string; firstName: string; organisationName: string }) {
  const html = layout({
    preheader: "Please update your card to keep Clock-In Pro running.",
    eyebrow: "Action needed",
    title: "Payment failed",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, we couldn't collect payment for <b style="color:${INK};">${escapeHtml(params.organisationName)}</b>. Your team can keep clocking in for now while we retry, but please update your card to avoid losing access.</p>`,
    cta: { label: "Update payment method", href: `${APP_URL}/` },
  });
  const text = `Hi ${params.firstName},

We couldn't collect payment for ${params.organisationName}. Your team can keep clocking in while we retry, but please update your card: ${APP_URL}/`;
  return send(params.to, "Action needed: Clock-In Pro payment failed", html, text);
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
