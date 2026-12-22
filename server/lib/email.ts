import { Resend } from "resend";
import { COMPANY } from "@shared/company";
import { getEnvironment } from "./environment";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.RESEND_FROM_EMAIL || "Clock-In Pro <onboarding@resend.dev>";
const APP_URL = process.env.APP_URL || "http://localhost:5000";
/** Images must load from a public URL even when emails are sent from local development. */
const ASSET_URL = process.env.PUBLIC_ASSET_URL || "https://clockinpro.autostrata.ai";

const FONT = "'Instrument Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
/** The same colours as the website: night ink, boundary green, time-card paper. */
const INK = "#19183D";
const BODY = "#4A4D66";
const MUTED = "#6F7390";
const GREEN = "#3DDC97";
const PAPER = "#F4EDDD";
const LINE = "#DDE1F0";

/** UK companies have to give these details in business emails. */
const COMPANY_LINE = `Clock-In Pro is made by ${COMPANY.name}, registered in England and Wales, company number ${COMPANY.number}. Registered office: ${COMPANY.office}.`;

export type SendResult = { ok: boolean; id?: string; skipped?: boolean; error?: unknown };

async function send(to: string, subject: string, html: string, text: string): Promise<SendResult> {
  if (!resend) {
    console.warn(`[email] RESEND_API_KEY not set — skipping email to ${to}: ${subject}`);
    return { ok: false, skipped: true };
  }
  try {
    const env = getEnvironment();
    const finalSubject = env === "production" ? subject : `[${env.toUpperCase()}] ${subject}`;
    const result = await resend.emails.send({ from: FROM, to, subject: finalSubject, html, text: `${text}\n\n--\n${COMPANY_LINE}` });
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
  title: string;
  body: string;
  cta?: { label: string; href: string };
  footnote?: string;
}

function layout({ preheader, title, body, cta, footnote }: LayoutOptions): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#EEF1FA;-webkit-font-smoothing:antialiased;">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EEF1FA;">
<tr><td align="center" style="padding:32px 14px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">
  <tr><td style="padding:0 4px 18px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;"><img src="${ASSET_URL}/email-logo.png" width="40" height="40" alt="" style="display:block;border:0;border-radius:10px;"></td>
      <td style="vertical-align:middle;padding-left:11px;font:700 19px ${FONT};color:${INK};">Clock-In Pro</td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:16px;padding:32px 30px 30px;">
      <h1 style="margin:0 0 14px;font:700 27px/1.2 ${FONT};color:${INK};">${escapeHtml(title)}</h1>
      <div style="font:400 16px/1.6 ${FONT};color:${BODY};">${body}</div>
      ${cta ? button(cta.label, cta.href) : ""}
      ${footnote ? `<p style="margin:26px 0 0;padding-top:18px;border-top:1px dashed ${LINE};font:400 14px/1.6 ${FONT};color:${MUTED};">${footnote}</p>` : ""}
  </td></tr>
  <tr><td style="padding:20px 6px 0;font:400 13px/1.6 ${FONT};color:${MUTED};">
    <a href="${APP_URL}" style="color:${MUTED};text-decoration:underline;">${APP_URL.replace(/^https?:\/\//, "")}</a><br>
    ${COMPANY_LINE}
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 4px;"><tr>
<td style="border-radius:12px;background:${INK};">
<a href="${href}" style="display:inline-block;padding:15px 26px;font:600 16px ${FONT};color:#ffffff;text-decoration:none;border-radius:12px;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

/** The 6-digit code on a piece of time card. Letters are spaced for reading but copy as six plain digits. */
function codePanel(code: string, expiresMinutes: number): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 6px;background:${PAPER};border-radius:8px;border-left:6px solid ${GREEN};">
<tr><td style="padding:20px 18px 6px;font:700 40px/1 ${FONT};letter-spacing:9px;color:${INK};">${escapeHtml(code)}</td></tr>
<tr><td style="padding:4px 18px 18px;font:400 14px ${FONT};color:${BODY};">It works once, for the next ${expiresMinutes} minutes.</td></tr>
</table>`;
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
    title: `Welcome, ${params.firstName}`,
    body: `<p style="margin:0;">You're one step away from setting up <b style="color:${INK};">${escapeHtml(params.organisationName)}</b> on Clock-In Pro. Type this code into the sign-up page to confirm your email address.</p>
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
    title: "Your sign-in code",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, enter this code to finish signing in to your admin account${where}.</p>
${codePanel(params.code, params.expiresMinutes)}
<p style="margin:14px 0 0;font-size:13px;color:${MUTED};">Requested ${escapeHtml(londonTime())} (UK time)</p>`,
    footnote: `Not you? Someone entered your password correctly. <a href="${APP_URL}/forgot-password" style="color:${INK};font-weight:600;">Reset your password now</a>. Without this code they still can't get in.`,
  });
  const text = `Hi ${params.firstName},

Your Clock-In Pro sign-in code: ${params.code}
It expires in ${params.expiresMinutes} minutes and works once.

Not you? Someone entered your password correctly. Reset it now: ${APP_URL}/forgot-password
Without this code they still can't get in.`;
  return send(params.to, `${params.code} is your Clock-In Pro sign-in code`, html, text);
}

/** Sent when a manager adds someone: one button that opens their set-up page. */
export async function sendSetupEmail(params: { to: string; firstName: string; organisationName: string; adminName: string; asAdmin: boolean; setupUrl: string }) {
  const org = params.organisationName;
  const what = params.asAdmin ? "as a manager, so you can see who's in, set the rota and send hours to payroll" : "where you'll clock in and out and see your shifts";
  const title = params.asAdmin ? `Set up your ${org} account` : "Set up your clock-in";
  const how = params.asAdmin ? "Choose a password and you're in." : "Open it on the phone you take to work. You choose a password, then set up your face or a PIN. It takes about two minutes and there's nothing to install.";
  const html = layout({
    preheader: `${params.adminName} added you to ${org}. It takes about two minutes on your phone.`,
    title,
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, ${escapeHtml(params.adminName)} has added you to <b style="color:${INK};">${escapeHtml(org)}</b> on Clock-In Pro, ${what}.</p>
<p style="margin:14px 0 0;">${how}</p>`,
    cta: { label: "Set up now", href: params.setupUrl },
    footnote: "This link is just for you and works for 14 days, so please don't forward it. Not expecting this? You can ignore it.",
  });
  const text = `Hi ${params.firstName},

${params.adminName} has added you to ${org} on Clock-In Pro, ${what}.

${how}

Set up now: ${params.setupUrl}

This link is just for you and works for 14 days, so please don't forward it.`;
  return send(params.to, params.asAdmin ? `Set up your ${org} account` : `Set up your clock-in for ${org}`, html, text);
}

// ──────────────────────────────────────────────
// Account and billing emails
// ──────────────────────────────────────────────

export async function sendPasswordResetEmail(params: { to: string; firstName: string; token: string }) {
  const link = `${APP_URL}/reset-password?token=${params.token}`;
  const html = layout({
    preheader: "Choose a new password for Clock-In Pro. The link expires in 1 hour.",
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

/** Sent once to everyone who joined while Clock-In Pro was free, as soon as we've set the day we start charging. */
export async function sendChargingStartsEmail(params: { to: string; firstName: string; organisationName: string; from: Date; seats: number }) {
  const when = params.from.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const people = `${params.seats} ${params.seats === 1 ? "person" : "people"}`;
  const cost = `£${(params.seats * 3.5).toFixed(2)}`;
  const link = `${APP_URL}/settings#billing`;
  const html = layout({
    preheader: `From ${when} it's £3.50 a month for each person who clocks in.`,
    title: "Clock-In Pro won't be free for much longer",
    body: `<p style="margin:0;">Hi ${escapeHtml(params.firstName)}, it's been free while we got going. From <b style="color:${INK};">${when}</b> it will cost £3.50 a month for each person who clocks in, or £3.00 if you pay yearly. Managers are free.</p>
<p style="margin:14px 0 0;">${escapeHtml(params.organisationName)} has ${people} today, so that's about <b style="color:${INK};">${cost}</b> a month.</p>
<p style="margin:14px 0 0;">To carry on, add a card before then. Nothing is taken until that day. If you'd rather stop, you don't have to do anything. Just download your hours first.</p>`,
    cta: { label: "Add a card", href: link },
  });
  const text = `Hi ${params.firstName},

Clock-In Pro has been free while we got going. From ${when} it will cost £3.50 a month for each person who clocks in, or £3.00 if you pay yearly. Managers are free.

${params.organisationName} has ${people} today, so that's about ${cost} a month.

To carry on, add a card before then: ${link}
Nothing is taken until that day. If you'd rather stop, you don't have to do anything. Just download your hours first.`;
  return send(params.to, `Clock-In Pro will cost £3.50 a month per person from ${when}`, html, text);
}

/** Sent by the daily job to organisations whose free time is ending and who have no card on file. */
export async function sendTrialExpiringEmail(params: { to: string; firstName: string; organisationName: string; daysRemaining: number }) {
  const days = `${params.daysRemaining} day${params.daysRemaining === 1 ? "" : "s"}`;
  const html = layout({
    preheader: `Add a card so ${params.organisationName} keeps clocking in.`,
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
