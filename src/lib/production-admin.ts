import { createClient } from "@supabase/supabase-js";
import { canAccessAdmin } from "./admin-access";

export function productionDatabase() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: secret } = process.env;
  if (!url || !secret) throw new Error("Supabase no está configurado.");
  return createClient(url, secret, { auth: { persistSession: false } });
}

export async function productionAdmin(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return;
  const db = productionDatabase();
  const { data, error } = await db.auth.getClaims(token);
  if (!error && canAccessAdmin(data?.claims)) return db;
}

export function productionResponse(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
