import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin-access";
import { productionAdmin, productionResponse } from "@/lib/production-admin";
import { driveAccess, driveConfig, DriveError, driveRootReady, driveScope } from "@/lib/production-drive";

export async function GET(request: Request) {
  try {
    const db = await productionAdmin(request);
    if (!db) return productionResponse({}, 403);
    const config = driveConfig();
    if (!config) return productionResponse({ state: "configuration" });
    const token = await driveAccess(db, config);
    const ready = await driveRootReady(token, config.folderId);
    return productionResponse({ state: ready ? "ready" : "folder",
      pickerReady: Boolean(config.pickerKey && config.projectNumber),
      folderUrl: "https://drive.google.com/drive/folders/" + config.folderId });
  } catch (error) {
    if (error instanceof DriveError && error.status === 409) return productionResponse({ state: "connect" });
    return productionResponse({ message: "No pudimos comprobar la conexión con Drive." }, 503);
  }
}

export async function POST(request: Request) {
  try {
    if (!await productionAdmin(request)) return productionResponse({}, 403);
    const config = driveConfig();
    if (!config) return productionResponse({ message: "Configurá las credenciales de Drive en el servidor." }, 503);
    const callbackOrigin = new URL(config.redirectUri).origin;
    if (new URL(request.url).origin !== callbackOrigin) {
      return productionResponse({ message: `Abrí el panel desde ${callbackOrigin} para conectar Drive.` }, 409);
    }
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code",
      access_type: "offline", prompt: "consent", login_hint: adminEmail, scope: "openid email " + driveScope,
      state, code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    }).toString();
    const response = NextResponse.json({ authorizationUrl: url.href }, { headers: { "Cache-Control": "private, no-store" } });
    response.cookies.set("vg-drive-oauth", state + "." + verifier, {
      httpOnly: true, sameSite: "lax", path: "/api/admin/drive/callback", maxAge: 600,
      secure: new URL(config.redirectUri).protocol === "https:",
    });
    return response;
  } catch {
    return productionResponse({ message: "No pudimos iniciar la conexión con Drive." }, 503);
  }
}

export async function PATCH(request: Request) {
  try {
    const db = await productionAdmin(request);
    if (!db) return productionResponse({}, 403);
    const config = driveConfig();
    if (!config?.pickerKey || !config.projectNumber) return productionResponse({ message: "Configurá Google Picker en el servidor." }, 503);
    const token = await driveAccess(db, config);
    return productionResponse({ token, pickerKey: config.pickerKey, projectNumber: config.projectNumber, folderId: config.folderId });
  } catch (error) {
    return productionResponse({ message: error instanceof DriveError ? error.message : "No pudimos abrir el selector de Drive." }, 503);
  }
}
