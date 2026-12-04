import nodemailer from 'nodemailer';

/**
 * The email channel for notifications. It is off until the server's .env has
 * SMTP_HOST, SMTP_USER and SMTP_PASS (server/.env.example shows a Gmail
 * setup). With it off, notifications stay in-app only, as before.
 *
 * sendEmail never throws: a mail server that is down or slow must not stop a
 * patient checking in or staff calling the next patient. A failure is logged
 * and the in-app notification still works.
 */

let transport = null;

export function emailEnabled() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      // Port 465 starts encrypted; 587 upgrades with STARTTLS.
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

// "patient@example.com" -> "pa***@example.com", for the logs.
function maskEmail(address) {
  const [name, domain] = address.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
}

/**
 * Emails one notification ({ title, message }) to `to`. Resolves true when
 * the mail server accepted it, false when email is off, there is no address,
 * or sending failed.
 */
export async function sendEmail(to, { title, message }) {
  if (!emailEnabled() || !to) return false;
  try {
    await getTransport().sendMail({
      from: process.env.MAIL_FROM || `QueueSmart <${process.env.SMTP_USER}>`,
      to,
      subject: title,
      text: `${message}\n\nQueueSmart`,
    });
    return true;
  } catch (error) {
    console.error(`[email -> ${maskEmail(to)}] not sent: ${error.message}`);
    return false;
  }
}

// Tests change the SMTP settings between cases; this drops the cached transport.
export function resetEmailTransport() {
  transport = null;
}
