import { AwsClient } from "aws4fetch";
import { createClient } from "@supabase/supabase-js";

const orderStorageBucket = "finished-designs";

function usesSupabaseOrderStorage() {
  return process.env.ORDER_STORAGE_PROVIDER === "supabase";
}

function supabaseBucket() {
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing Supabase Storage configuration");
  }
  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(orderStorageBucket);
}

async function requestObject(key: string, options: RequestInit) {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error("Missing R2 configuration");
  }
  const client = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    region: "auto",
    service: "s3",
  });
  const path = [R2_BUCKET, ...key.split("/")].map(encodeURIComponent).join("/");
  const signed = await client.sign(R2_ENDPOINT.replace(/\/$/, "") + "/" + path, options);
  return fetch(signed.url, {
    ...options,
    headers: signed.headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
}

export async function putOrderImage(key: string, bytes: Uint8Array<ArrayBuffer>, createOnly = false, contentType = "image/png") {
  if (usesSupabaseOrderStorage()) {
    const { error } = await supabaseBucket().upload(key, bytes, { contentType, upsert: !createOnly });
    if (error) {
      const code = "code" in error ? String(error.code) : "";
      const duplicate = /^(?:Duplicate|KeyAlreadyExists|ResourceAlreadyExists|already_exists)$/i.test(code)
        || error.message === "The resource already exists";
      if (!createOnly || !duplicate) throw error;
    }
    return;
  }
  const headers = new Headers({ "Content-Type": contentType });
  if (createOnly) headers.set("If-None-Match", "*");
  const result = await requestObject(key, { method: "PUT", body: bytes, headers });
  if (!result.ok && !(createOnly && result.status === 412)) {
    throw new Error("R2 upload failed: " + result.status);
  }
}

export async function getOrderImage(key: string) {
  if (usesSupabaseOrderStorage()) {
    const { data, error } = await supabaseBucket().download(key);
    if (error) {
      const code = "code" in error ? String(error.code) : "";
      if (/^(?:NoSuchKey|not_found)$/i.test(code)) return null;
      if (!code && "statusCode" in error && String(error.statusCode) === "404") return null;
      throw error;
    }
    return data.stream();
  }
  const result = await requestObject(key, { method: "GET" });
  if (result.status === 404) return null;
  if (!result.ok || !result.body) throw new Error("R2 read failed: " + result.status);
  return result.body;
}

export async function deleteOrderImage(key: string) {
  if (usesSupabaseOrderStorage()) {
    const { error } = await supabaseBucket().remove([key]);
    if (error) throw error;
    return;
  }
  const result = await requestObject(key, { method: "DELETE" });
  if (!result.ok && result.status !== 404) throw new Error("R2 delete failed: " + result.status);
}
