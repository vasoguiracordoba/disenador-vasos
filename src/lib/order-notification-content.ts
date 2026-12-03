type OrderNotice = {
  reference: string;
  status: string;
  createdAt: string;
  editedAt?: string;
  customerName: string;
  phone: string;
  cupQuantity: number;
  nameCount: number;
  adminLink: string;
  publicLink: string;
  isTemplate: boolean;
  filename: string;
};

const emailColors = {
  new: {
    background: "#eef3f9", ink: "#172e50", muted: "#405773", line: "#d5e1f0", actionLine: "#b3c7e5",
    header: "#172e50", stripe: "#78b6ff", onHeader: "#dce8fa", action: "#144eb2",
    badge: "#dceaff", badgeInk: "#172e50", summary: "#edf4fc", footer: "#f5f8fd",
  },
  revised: {
    background: "#fbf1e6", ink: "#42271b", muted: "#684d40", line: "#ead6c3", actionLine: "#d9ad8d",
    header: "#652c16", stripe: "#f5b54d", onHeader: "#ffe8cf", action: "#8a3915",
    badge: "#ffe2a4", badgeInk: "#5b300c", summary: "#fff1da", footer: "#fdf5e9",
  },
} as const;

const localDate = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Argentina/Cordoba",
});

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function orderNotificationContent(order: OrderNotice) {
  const colors = order.editedAt ? emailColors.revised : emailColors.new;
  const timestamp = order.editedAt ?? order.createdAt;
  const date = new Date(timestamp);
  const parts = Number.isNaN(date.getTime()) ? [] : localDate.formatToParts(date);
  const { day, month, year, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const formattedDate = parts.length ? `${day}-${month}-${year} ${hour}:${minute}` : timestamp;
  const subject = `${order.editedAt ? "Diseño editado por el cliente" : "Nuevo diseño"} · ${order.reference}`;
  const attachmentLabel = order.isTemplate ? "Plantilla plana" : "Imagen del diseño";
  const text = [
    `ID del diseño: ${order.reference}`, `Abrir pedido: ${order.adminLink}`, `Ver diseño en 3D: ${order.publicLink}`, "",
    `Estado: ${order.status}`, `${order.editedAt ? "Editado" : "Creado"}: ${formattedDate}`, `Nombre de contacto: ${order.customerName}`, `WhatsApp: ${order.phone}`,
    `Cantidad de vasos: ${order.cupQuantity}`, `Cantidad de nombres: ${order.nameCount}`,
    `Adjunto — ${attachmentLabel}: ${order.filename}`,
  ].join("\n");

  const phoneDigits = order.phone.replace(/\D/g, "");
  const phone = escapeHtml(order.phone);
  const whatsapp = order.phone.startsWith("+") && phoneDigits
    ? `<a href="https://wa.me/${phoneDigits}" style="color:${colors.action};font-weight:600;">${phone}</a>`
    : phone;
  const html = `<!doctype html>
<html lang="es-AR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
<style>
  @media screen and (max-width: 480px) {
    .email-section {padding-left:18px!important;padding-right:18px!important;}
    .email-action {display:block!important;margin-right:0!important;text-align:center!important;}
  }
</style>
</head>
<body style="margin:0;background-color:${colors.background};color:${colors.ink};font-family:'Segoe UI',Tahoma,sans-serif;font-size:16px;line-height:1.5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${colors.background}" style="background-color:${colors.background};">
<tr><td align="center" style="padding:18px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border:1px solid ${colors.line};border-radius:14px;">
  <tr><td class="email-section" bgcolor="${colors.header}" style="padding:24px 30px;background-color:${colors.header};color:#ffffff;border-top:5px solid ${colors.stripe};border-radius:13px 13px 0 0;">
    <p style="margin:0 0 10px;color:${colors.onHeader};font-size:14px;font-weight:700;">Vaso Güira</p>
    <h1 style="margin:0;font-size:28px;line-height:1.2;">${order.editedAt ? "El cliente editó su diseño" : "Nuevo pedido de diseño"}</h1>
    <p style="margin:14px 0 0;"><strong style="font-family:Consolas,'Courier New',monospace;font-size:21px;">${escapeHtml(order.reference)}</strong>
       <span style="display:inline-block;margin-left:8px;padding:3px 10px;border-radius:12px;background-color:${colors.badge};color:${colors.badgeInk};font-size:13px;font-weight:700;vertical-align:2px;">${escapeHtml(order.status)}</span></p>
    <p style="margin:8px 0 0;color:${colors.onHeader};font-size:14px;">${order.editedAt ? "Editado el" : "Creado el"} ${escapeHtml(formattedDate)} · hora de Córdoba</p>
  </td></tr>
  <tr><td class="email-section" style="padding:20px 30px 13px;border-bottom:1px solid ${colors.line};">
    <a class="email-action" href="${escapeHtml(order.adminLink)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;border:1px solid ${colors.action};border-radius:8px;background-color:${colors.action};color:#ffffff;font-weight:700;text-decoration:none;">Abrir pedido</a>
    <a class="email-action" href="${escapeHtml(order.publicLink)}" style="display:inline-block;margin:0 0 8px;padding:10px 18px;border:1px solid ${colors.actionLine};border-radius:8px;background-color:#ffffff;color:${colors.action};font-weight:700;text-decoration:none;">Ver diseño en 3D</a>
  </td></tr>
  <tr><td class="email-section" style="padding:20px 30px;">
    <h2 style="margin:0 0 8px;font-size:18px;">Contacto</h2>
    <p style="margin:0;font-weight:600;word-wrap:break-word;">${escapeHtml(order.customerName)}</p>
    <p style="margin:3px 0 0;color:${colors.muted};">WhatsApp · ${whatsapp}</p>
  </td></tr>
  <tr><td class="email-section" style="padding:0 30px 22px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${colors.summary}" style="background-color:${colors.summary};border:1px solid ${colors.line};border-radius:8px;">
      <tr><td width="50%" style="padding:12px 14px;border-right:1px solid ${colors.line};">
        <strong style="font-size:24px;">${order.cupQuantity}</strong><br><span style="color:${colors.muted};">Vasos</span>
      </td><td width="50%" style="padding:12px 14px;">
        <strong style="font-size:24px;">${order.nameCount}</strong><br><span style="color:${colors.muted};">Nombres</span>
      </td></tr>
    </table>
  </td></tr>
  <tr><td class="email-section" bgcolor="${colors.footer}" style="padding:16px 30px;background-color:${colors.footer};border-top:1px solid ${colors.line};border-radius:0 0 13px 13px;">
    <p style="margin:0;font-weight:700;">${attachmentLabel} adjunta</p>
    <p style="margin:3px 0 0;color:${colors.muted};font-size:14px;">${escapeHtml(order.filename)}</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { subject, text, html };
}
