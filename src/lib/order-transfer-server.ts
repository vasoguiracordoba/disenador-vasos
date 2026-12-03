import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { inlineTransferBytes, transferBucket, transferHeader, transferPartBytes, transferPaths } from "./order-transfer-parts";

const transferId = z.uuid();
const noStore = { "Cache-Control": "private, no-store" };
const invalid = "La carga está incompleta o venció. Volvé a intentar.";

export function transferDatabase() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: secret } = process.env;
  if (!url || !secret) throw new Error("El servicio de carga no está configurado.");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function removeExpired(db: SupabaseClient) {
  const { data, error } = await db.from("order_transfers").select("id,size_bytes")
    .lt("expires_at", new Date().toISOString()).order("expires_at").limit(20);
  if (error) throw error;
  if (!data.length) return;
  const removed = await db.storage.from(transferBucket).remove(data.flatMap(row => transferPaths(row.id, row.size_bytes)));
  if (removed.error) throw removed.error;
  const deleted = await db.from("order_transfers").delete().in("id", data.map(row => row.id));
  if (deleted.error) throw deleted.error;
}

export async function reserveTransfer(request: Request, db: SupabaseClient, scope: string, maximum: number) {
  const size = Number(request.headers.get("x-transfer-size"));
  if (!Number.isSafeInteger(size) || size <= inlineTransferBytes || size > maximum) {
    return Response.json({ message: "El archivo supera el tamaño permitido o la carga no es válida." }, { status: 413, headers: noStore });
  }
  let reservedId: string | undefined;
  try {
    await removeExpired(db);
    const id = randomUUID();
    const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "local";
    const actor = scope.startsWith("pdf:") || scope === "design:team" ? "team" : createHmac("sha256",
      process.env.SUPABASE_SERVICE_ROLE_KEY!).update(ip).digest("hex");
    const { data, error } = await db.rpc("reserve_order_transfer", {
      transfer_id: id, transfer_scope: scope, transfer_actor: actor, transfer_size: size,
    });
    if (error) throw error;
    if (!data) return Response.json({ message: "Hay varias cargas grandes en curso. Esperá y volvé a intentar." },
      { status: 429, headers: noStore });
    reservedId = id;
    const bucket = db.storage.from(transferBucket);
    const parts = await Promise.all(transferPaths(id, size).map(async path => {
      const signed = await bucket.createSignedUploadUrl(path, { upsert: false });
      if (signed.error) throw signed.error;
      return signed.data.signedUrl;
    }));
    return Response.json({ id, parts }, { headers: noStore });
  } catch {
    if (reservedId) await db.from("order_transfers").delete().eq("id", reservedId);
    return Response.json({ message: "No pudimos preparar la carga. Volvé a intentar." }, { status: 503, headers: noStore });
  }
}

export async function receiveTransfer(request: Request, db: SupabaseClient, scope: string, maximum: number) {
  const parsed = transferId.safeParse(request.headers.get(transferHeader));
  if (!parsed.success) throw new Error(invalid);
  const id = parsed.data;
  // Keep a margin between the deadline for confirming and the cleanup time.
  const { data, error } = await db.from("order_transfers").select("size_bytes")
    .eq("id", id).eq("scope", scope).gt("expires_at", new Date(Date.now() + 10 * 60_000).toISOString()).maybeSingle();
  if (error || !data || data.size_bytes > maximum) throw new Error(invalid);
  const bytes = Buffer.alloc(data.size_bytes);
  const bucket = db.storage.from(transferBucket);
  const paths = transferPaths(id, bytes.length);
  let offset = 0;
  for (const path of paths) {
    const { data: part, error: missing } = await bucket.download(path, {}, { signal: request.signal });
    if (missing || part.size !== Math.min(transferPartBytes, bytes.length - offset)) throw new Error(invalid);
    bytes.set(new Uint8Array(await part.arrayBuffer()), offset);
    offset += part.size;
  }
  // The reservation stays until signed URLs expire so they can't bypass the quota by replaying.
  await bucket.remove(paths).catch(() => undefined);
  return bytes;
}
