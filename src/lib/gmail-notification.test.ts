import { afterEach, expect, it, vi } from "vitest";
import { gmailNotificationConfig, sendGmailNotification } from "./gmail-notification";
import { orderNotificationContent } from "./order-notification-content";

const { createTransport, sendMail } = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("no activa Gmail sin contraseña de aplicación", () => {
  vi.stubEnv("GMAIL_APP_PASSWORD", "");
  expect(gmailNotificationConfig()).toBeUndefined();
});

it("usa Gmail con TLS y respeta el destinatario configurado", async () => {
  vi.stubEnv("GMAIL_APP_PASSWORD", "abcd efgh ijkl mnop");
  vi.stubEnv("GMAIL_FROM", "remitente@example.com");
  vi.stubEnv("ORDER_NOTIFICATION_TO", "destinatario@example.com");
  vi.stubEnv("ORDER_NOTIFICATION_ORIGIN", "https://example.com");
  createTransport.mockReturnValue({ sendMail });
  const attachment = { filename: "VG-1042-plantilla.png", content: Buffer.from([0x89, 0x50, 0x4e, 0x47]), contentType: "image/png" as const };
  const notice = orderNotificationContent({
    reference: "VG-1042", status: "Solicitado", createdAt: "2026-12-01T01:00:00Z",
    customerName: "Pérez & Hijos", phone: "+5493515551234", cupQuantity: 25, nameCount: 1,
    adminLink: "https://example.com/admin?id=VG-1042", publicLink: "https://example.com/ver-diseno?codigo=VG-1042",
    isTemplate: true, filename: attachment.filename,
  });
  expect(notice.html).toContain("Pérez &amp; Hijos");
  expect(notice.html).toContain("https://wa.me/5493515551234");
  expect(notice.html).toContain("Creado el 30-11-2026 22:00");
  expect(notice.text).toContain("Creado: 30-11-2026 22:00");
  expect(notice.text).toContain("Cantidad de nombres: 1");
  for (const body of [notice.text, notice.html]) {
    expect(body).not.toMatch(/Lista de nombres|Modelo|Título|Especialidad|Frase/);
  }
  await sendGmailNotification(gmailNotificationConfig()!, { ...notice, attachment });
  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "remitente@example.com", pass: "abcdefghijklmnop" },
  }));
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: "destinatario@example.com", subject: "Nuevo diseño · VG-1042",
    text: notice.text, html: notice.html, attachments: [attachment],
  }));
});
