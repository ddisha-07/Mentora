export interface PasswordResetEmailParams {
  email: string;
  resetUrl: string;
  recipientName?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPasswordResetEmail({
  email,
  resetUrl,
  recipientName,
}: PasswordResetEmailParams): { subject: string; html: string; text: string } {
  const safeEmail = escapeHtml(email);
  const safeUrl = escapeHtml(resetUrl);
  const greetingName = recipientName?.trim()
    ? escapeHtml(recipientName.trim())
    : escapeHtml(email.split('@')[0] || 'there');

  const subject = 'Reset your Mentora password';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF4EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C1917;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FAF4EE;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #EAE0D5;border-radius:18px;overflow:hidden;box-shadow:0 10px 30px rgba(28,25,23,0.06);">
          <!-- Top Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#FF6B35 0%,#F59E0B 100%);background-color:#FF6B35;font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Header -->
          <tr>
            <td style="padding:26px 28px 18px 28px;border-bottom:1px solid #F3ECE4;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:8px;background-color:#FF6B35;color:#FFFFFF;font-weight:900;font-size:15px;vertical-align:middle;margin-right:8px;">M</span>
                    <span style="font-size:17px;font-weight:900;letter-spacing:-0.02em;color:#1C1917;vertical-align:middle;">MENTORA</span>
                  </td>
                  <td align="right" valign="middle" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#EA580C;">
                    Account Recovery
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:26px 28px;">
              <h1 style="margin:0 0 14px 0;font-size:21px;font-weight:800;letter-spacing:-0.02em;color:#1C1917;">
                Password Reset Request
              </h1>
              <p style="margin:0 0 14px 0;font-size:14px;line-height:1.65;color:#57534E;">
                Hi ${greetingName},
              </p>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:1.65;color:#57534E;">
                We received a request to reset the password for your Mentora account (<strong style="color:#EA580C;">${safeEmail}</strong>). Click the button below to choose a new password:
              </p>

              <!-- CTA Button -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px 0;">
                <tr>
                  <td align="center" style="border-radius:12px;background:linear-gradient(135deg,#FF6B35 0%,#EA580C 100%);background-color:#FF6B35;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 26px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#FFFFFF;text-decoration:none;border-radius:12px;">
                      Reset My Password &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Security Callout -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px 0;">
                <tr>
                  <td style="padding:14px 16px;background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;font-size:12px;line-height:1.6;color:#9A3412;">
                    <strong>Security notice:</strong> This link works once and expires in <strong>60 minutes</strong>. If you didn&apos;t request a password reset, no action is needed and your current password stays unchanged.
                  </td>
                </tr>
              </table>

              <!-- Fallback Link -->
              <div style="padding-top:14px;border-top:1px solid #F3ECE4;">
                <p style="margin:0 0 8px 0;font-size:12px;color:#78716C;">
                  Button not working? Copy and paste this link into your browser:
                </p>
                <p style="margin:0;padding:10px 12px;background-color:#FAF4EE;border-radius:8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.5;word-break:break-all;color:#EA580C;">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#EA580C;text-decoration:none;">${safeUrl}</a>
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 28px;background-color:#FAF4EE;border-top:1px solid #F3ECE4;font-size:11px;color:#78716C;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left">&copy; ${new Date().getFullYear()} Mentora &middot; CareerLens Learning Platform</td>
                  <td align="right">Automated security message</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Hi ${recipientName?.trim() || email.split('@')[0] || 'there'},`,
    '',
    `We received a request to reset the password for your Mentora account (${email}).`,
    '',
    'Open the link below to set a new password (single-use, expires in 60 minutes):',
    resetUrl,
    '',
    "If you didn't request this reset, you can safely ignore this email.",
  ].join('\n');

  return { subject, html, text };
}
