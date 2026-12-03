import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";

const cookieName = (code: string) => "vg-edit-" + code;

export function orderEditKey(code: string, secret: string) {
  return createHmac("sha256", secret).update("vasoguira:order-edit:v1:" + code).digest("base64url");
}

export function verifyOrderEditKey(candidate: string | undefined, code: string, secret: string) {
  return Boolean(candidate && /^[\w-]{43}$/.test(candidate) &&
    timingSafeEqual(Buffer.from(candidate), Buffer.from(orderEditKey(code, secret))));
}

export function canEditFromCookie(request: Request, code: string, secret: string) {
  const prefix = cookieName(code) + "=";
  const cookie = request.headers.get("cookie")?.split(";").map(pair => pair.trim()).find(pair => pair.startsWith(prefix));
  return verifyOrderEditKey(cookie?.slice(prefix.length), code, secret);
}

export function setOrderEditCookie(response: NextResponse, request: Request, code: string, secret: string) {
  response.cookies.set(cookieName(code), orderEditKey(code, secret), {
    httpOnly: true,
    sameSite: "strict",
    secure: new URL(request.url).protocol === "https:",
    path: "/api/designs",
    maxAge: 60 * 60 * 24 * 365,
  });
}
