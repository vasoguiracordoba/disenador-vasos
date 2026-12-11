import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminEmail } from "./admin-access";

const api = "https://www.googleapis.com/drive/v3";
const uploadApi = "https://www.googleapis.com/upload/drive/v3";
const folderMime = "application/vnd.google-apps.folder";
export const driveScope = "https://www.googleapis.com/auth/drive.file";

export function driveConfig() {
  const { GOOGLE_DRIVE_CLIENT_ID: clientId, GOOGLE_DRIVE_CLIENT_SECRET: clientSecret,
    GOOGLE_DRIVE_REDIRECT_URI: redirectUri, GOOGLE_DRIVE_FOLDER_ID: folderId,
    GOOGLE_DRIVE_TOKEN_KEY: key, GOOGLE_DRIVE_PICKER_KEY: pickerKey, GOOGLE_DRIVE_PROJECT_NUMBER: projectNumber } = process.env;
  if (!clientId || !clientSecret || !redirectUri || !folderId || !/^[a-f\d]{64}$/i.test(key ?? "")) return;
  if (!/^[\w-]+$/.test(folderId)) return;
  return { clientId, clientSecret, redirectUri, folderId, key: Buffer.from(key!, "hex"), pickerKey, projectNumber };
}
export type DriveConfig = NonNullable<ReturnType<typeof driveConfig>>;

export class DriveError extends Error {
  constructor(message: string, readonly status = 503) { super(message); }
}

async function tokenRequest(config: DriveConfig, fields: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...fields }),
    cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new DriveError("Volvé a conectar Google Drive.", 409);
  const token = await response.json() as { access_token?: string; refresh_token?: string; scope?: string };
  if (!token.access_token) throw new DriveError("Google Drive no devolvió un acceso válido.", 409);
  return { ...token, access_token: token.access_token };
}

export async function connectDrive(db: SupabaseClient, config: DriveConfig, code: string, verifier: string) {
  const token = await tokenRequest(config, {
    code, code_verifier: verifier, redirect_uri: config.redirectUri, grant_type: "authorization_code",
  });
  if (!token.refresh_token || !token.scope?.split(" ").includes(driveScope)) {
    throw new DriveError("Autorizá el acceso solicitado a Google Drive.", 409);
  }
  const identity = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: "Bearer " + token.access_token }, cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  if (!identity.ok) throw new DriveError("No pudimos verificar la cuenta de Google.", 403);
  const user = await identity.json();
  if (user.email_verified !== true || user.email?.toLowerCase() !== adminEmail) {
    throw new DriveError("Conectá la cuenta de Vaso Güira.", 403);
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.key, iv);
  const ciphertext = Buffer.concat([cipher.update(token.refresh_token, "utf8"), cipher.final()]);
  const encrypted = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
  const { error } = await db.from("production_drive_connection").upsert({
    singleton: true, client_id: config.clientId, encrypted_refresh_token: encrypted,
  });
  if (error) throw new DriveError("No pudimos guardar la conexión de Drive.");
}

export async function driveAccess(db: SupabaseClient, config: DriveConfig) {
  const { data, error } = await db.from("production_drive_connection").select("client_id,encrypted_refresh_token")
    .eq("singleton", true).maybeSingle();
  if (error) throw new DriveError("No pudimos consultar la conexión de Drive.");
  if (!data || data.client_id !== config.clientId) throw new DriveError("Conectá Google Drive para continuar.", 409);
  let refresh: string;
  try {
    const packed = Buffer.from(data.encrypted_refresh_token, "base64");
    const decipher = createDecipheriv("aes-256-gcm", config.key, packed.subarray(0, 12));
    decipher.setAuthTag(packed.subarray(12, 28));
    refresh = Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    throw new DriveError("Volvé a conectar Google Drive.", 409);
  }
  return (await tokenRequest(config, { refresh_token: refresh, grant_type: "refresh_token" })).access_token;
}

export function driveFetch(token: string, url: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", "Bearer " + token);
  return fetch(url, { ...init, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45_000) });
}

export async function driveRootReady(token: string, rootId: string) {
  const result = await driveFetch(token, `${api}/files/${encodeURIComponent(rootId)}?supportsAllDrives=true&fields=id,mimeType,trashed,capabilities(canAddChildren)`);
  if (result.status === 404 || result.status === 403) return false;
  if (!result.ok) throw new DriveError("No pudimos comprobar la carpeta de Drive.");
  const folder = await result.json();
  return folder.mimeType === folderMime && !folder.trashed && folder.capabilities?.canAddChildren === true;
}

export async function deleteProductionFolder(token: string, folderId: string) {
  const url = `${api}/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`;
  const lookup = await driveFetch(token, url + "&fields=mimeType,capabilities(canDelete)");
  if (lookup.status === 404) return;
  if (!lookup.ok) throw new DriveError("No pudimos consultar la carpeta del pedido en Google Drive.");
  const folder = await lookup.json();
  if (folder.mimeType !== folderMime || folder.capabilities?.canDelete !== true) {
    throw new DriveError("Google Drive no permite eliminar la carpeta asociada al pedido.");
  }
  const removed = await driveFetch(token, url, { method: "DELETE" });
  if (!removed.ok && removed.status !== 404) throw new DriveError("No pudimos eliminar la carpeta del pedido en Google Drive.");
}

export async function reserveDriveIds(token: string): Promise<[string, string]> {
  const response = await driveFetch(token, api + "/files/generateIds?count=2&space=drive");
  if (!response.ok) throw new DriveError("No pudimos reservar los archivos en Drive.");
  const { ids } = await response.json();
  if (!Array.isArray(ids) || ids.length !== 2 || !ids.every(id => typeof id === "string" && /^[\w-]+$/.test(id))) {
    throw new DriveError("Drive devolvió identificadores inválidos.");
  }
  return [ids[0], ids[1]];
}

export async function writeProductionPdf(token: string, root: string, folder: string, file: string, folderName: string, reference: string, pdf: Uint8Array<ArrayBuffer>) {
  const flags = "?supportsAllDrives=true";
  const folderResult = await driveFetch(token, api + "/files" + flags, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: folder, name: folderName, mimeType: folderMime, parents: [root] }),
  });
  if (!folderResult.ok && folderResult.status !== 409) throw new DriveError("No pudimos crear la carpeta del pedido en Drive.");
  if (folderResult.status === 409) {
    const existing = await driveFetch(token, `${api}/files/${folder}${flags}&fields=parents,trashed,capabilities(canAddChildren)`);
    if (!existing.ok) throw new DriveError("No pudimos recuperar la carpeta del pedido.");
    const meta = await existing.json();
    if (meta.trashed || !meta.parents?.includes(root) || !meta.capabilities?.canAddChildren) {
      throw new DriveError("La carpeta del pedido fue movida o ya no admite archivos.", 409);
    }
  }
  await writeProductionFile(token, folder, file, reference + ".pdf", pdf);
}

async function productionFileExists(token: string, folder: string, file: string) {
  const prior = await driveFetch(token, `${api}/files/${encodeURIComponent(file)}?supportsAllDrives=true&fields=parents,trashed,mimeType,capabilities(canEdit)`);
  if (prior.status === 404) return false;
  if (!prior.ok) throw new DriveError("No pudimos comprobar el PDF en Drive.");
  const meta = await prior.json();
  if (meta.trashed || meta.mimeType !== "application/pdf" || !meta.parents?.includes(folder)) {
    throw new DriveError("El PDF reservado fue movido o eliminado de la carpeta.", 409);
  }
  if (meta.capabilities?.canEdit === false) throw new DriveError("Drive no permite actualizar el PDF en la carpeta del pedido.", 409);
  return true;
}

const missingProductionPdf = "No encontramos el PDF principal en la carpeta del pedido. Recuperalo en Drive antes de reducir los vasos.";

export async function requireProductionPdf(token: string, folder: string, file: string) {
  if (!await productionFileExists(token, folder, file)) {
    throw new DriveError(missingProductionPdf, 409);
  }
}

export async function writeProductionFile(
  token: string, folder: string, file: string, name: string, pdf: Uint8Array<ArrayBuffer>,
  replaceOnly = false, beforeWrite?: () => Promise<void>,
) {
  const flags = "?supportsAllDrives=true";
  const existing = await productionFileExists(token, folder, file);
  if (replaceOnly && !existing) throw new DriveError(missingProductionPdf, 409);
  await beforeWrite?.();
  const start = await driveFetch(token, uploadApi + "/files" + (existing ? "/" + file : "") + flags + "&uploadType=resumable", {
    method: existing ? "PATCH" : "POST",
    headers: {
      "Content-Type": "application/json", "X-Upload-Content-Type": "application/pdf",
      "X-Upload-Content-Length": String(pdf.byteLength),
    },
    body: JSON.stringify(existing ? { name } : { id: file, name, mimeType: "application/pdf", parents: [folder] }),
  });
  const location = start.headers.get("location");
  const target = location ? new URL(location) : null;
  if (!start.ok || !target || target.origin !== "https://www.googleapis.com" || !target.pathname.startsWith("/upload/drive/v3/files")) {
    throw new DriveError("No pudimos iniciar la carga del PDF en Drive.");
  }
  const uploaded = await driveFetch(token, target.href, {
    method: "PUT", headers: { "Content-Type": "application/pdf" }, body: pdf,
  });
  if (!uploaded.ok || (await uploaded.json()).id !== file) throw new DriveError("Drive no confirmó la carga del PDF.");
}

export async function productionPdfToTrash(token: string, folder: string, file: string) {
  const url = api + "/files/" + encodeURIComponent(file) + "?supportsAllDrives=true";
  const lookup = await driveFetch(token, url + "&fields=parents,trashed,mimeType,capabilities(canTrash)");
  if (lookup.status === 404) return;
  if (!lookup.ok) throw new DriveError("No pudimos comprobar un PDF adicional.");
  const meta = await lookup.json();
  if (meta.trashed) return;
  if (!meta.parents?.includes(folder) || meta.mimeType !== "application/pdf" || !meta.capabilities?.canTrash) {
    throw new DriveError("Drive no permite retirar un PDF adicional de la carpeta del pedido.", 409);
  }

  return async () => {
    const removed = await driveFetch(token, url, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }),
    });
    if (!removed.ok && removed.status !== 404) throw new DriveError("No pudimos retirar un PDF adicional. Reintentá el ajuste.");
  };
}
