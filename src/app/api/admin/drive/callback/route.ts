import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { productionDatabase } from "@/lib/production-admin";
import { connectDrive, driveConfig } from "@/lib/production-drive";

export async function GET(request: NextRequest) {
  const config = driveConfig();
  if (!config) return new Response(null, { status: 503 });
  const url = new URL("/admin", config.redirectUri);
  const { searchParams } = request.nextUrl;
  const [expected, verifier] = (request.cookies.get("vg-drive-oauth")?.value ?? "").split(".");
  const state = searchParams.get("state") ?? "";
  const code = searchParams.get("code");
  let connected = false;
  if (expected && verifier && code && [state,expected,verifier].every(value => /^[\w-]{43}$/.test(value)) &&
    timingSafeEqual(Buffer.from(state), Buffer.from(expected))) {
    try {
      await connectDrive(productionDatabase(), config, code, verifier);
      connected = true;
    } catch {
      // Never include OAuth codes, tokens or error payloads in redirects or logs.
    }
  }
  url.searchParams.set("drive", connected ? "conectado" : "error");
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set("vg-drive-oauth", "", { path: "/api/admin/drive/callback", maxAge: 0,
    httpOnly: true, sameSite: "lax", secure: new URL(config.redirectUri).protocol === "https:" });
  return response;
}
