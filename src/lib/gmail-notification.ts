import nodemailer from "nodemailer";

export function gmailNotificationConfig() {
  const { GMAIL_APP_PASSWORD, GMAIL_FROM, ORDER_NOTIFICATION_TO, ORDER_NOTIFICATION_ORIGIN } = process.env;
  const password = GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!password || !ORDER_NOTIFICATION_ORIGIN) return;
  const from = GMAIL_FROM ?? "vasoguiracordoba@gmail.com";
  const to = ORDER_NOTIFICATION_TO ?? "vasoguiracordoba@gmail.com";
  const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  if (!email.test(from) || !email.test(to)) return;
  return { password, from, to, origin: ORDER_NOTIFICATION_ORIGIN };
}

type GmailConfig = NonNullable<ReturnType<typeof gmailNotificationConfig>>;

export async function sendGmailNotification(config: GmailConfig, message: {
  subject: string; text: string; html: string; attachment: { filename: string; content: Buffer; contentType: "image/png" };
}) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: config.from, pass: config.password },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
  });
  await transport.sendMail({ from: { name: "Vaso Güira", address: config.from }, to: config.to,
    subject: message.subject, text: message.text, html: message.html, attachments: [message.attachment] });
}
