import nodemailer from "nodemailer";

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransporter() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }
  return transporter;
}

export async function sendEmail(message: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const mailer = getTransporter();

  if (!mailer) {
    console.log(`[email] SMTP not configured, skipped: to=${message.to} subject="${message.subject}"`);
    return;
  }

  try {
    await mailer.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      ...message,
    });
    console.log(`[email] sent: to=${message.to} subject="${message.subject}"`);
  } catch (error) {
    // An email problem must never break a booking
    console.error(`[email] could not send to ${message.to}:`, error);
  }
}