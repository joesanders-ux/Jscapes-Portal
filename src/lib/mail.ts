import "server-only";

/**
 * Sends an email through Resend (https://resend.com) when it has been set up with two Railway variables:
 *   RESEND_API_KEY   the API key (a secret: only ever set as a variable, never in the code)
 *   MAIL_FROM        the sender, for example "Jscapes <noreply@jscapesgls.com>" (the domain must be verified in Resend)
 * Without them nothing is sent and the in-app notifications still work. Returns true only if the email was accepted.
 */
export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailConfigured()) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM!.trim(), to: [to], subject, text }),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
