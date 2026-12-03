import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { AwsClient } from "aws4fetch";

const bucketName = "finished-designs";
const pageSize = 100;
const fingerprint = bytes => createHash("sha256").update(bytes).digest("hex");
const artworkType = path =>
  path.endsWith(".layers.json") ? "application/json" : path.endsWith(".png") ? "image/png" : null;

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta configurar ${name}.`);
  return value;
}

async function* listPaths(bucket, prefix = "") {
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await bucket.list(prefix, { limit: pageSize, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error("No pudimos listar finished-designs en Supabase.");
    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (!entry.id) yield* listPaths(bucket, path);
      else yield path;
    }
    if (data.length < pageSize) return;
  }
}

async function run() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--apply")) throw new Error("Opción no reconocida.");
  const url = required("SUPABASE_SOURCE_URL");
  const source = createClient(url, required("SUPABASE_SOURCE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from(bucketName);

  if (!args.includes("--apply")) {
    let count = 0;
    for await (const path of listPaths(source)) {
      if (artworkType(path)) count++;
    }
    console.log(`Archivos de diseño disponibles para copiar desde ${new URL(url).host}: ${count}.`);
    return;
  }

  const endpoint = new URL(required("R2_ENDPOINT"));
  const destination = required("R2_BUCKET");
  if (endpoint.protocol !== "https:" || endpoint.pathname !== "/" ||
      !endpoint.hostname.endsWith(".r2.cloudflarestorage.com") ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(destination)) {
    throw new Error("Revisá el endpoint S3 de la cuenta y el nombre del bucket R2.");
  }
  const r2 = new AwsClient({
    accessKeyId: required("R2_ACCESS_KEY_ID"), secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    service: "s3", region: "auto",
  });

  let copied = 0;
  let verified = 0;
  for await (const path of listPaths(source)) {
    const contentType = artworkType(path);
    if (!contentType) continue;
    const { data, error } = await source.download(path);
    if (error || !data) throw new Error("No pudimos leer uno de los archivos de origen.");
    const bytes = Buffer.from(await data.arrayBuffer());
    const objectUrl = new URL([destination, ...path.split("/")].map(encodeURIComponent).join("/"), endpoint);
    const put = await r2.fetch(objectUrl, {
      method: "PUT", headers: { "Content-Type": contentType, "If-None-Match": "*" }, body: bytes,
      redirect: "error", signal: AbortSignal.timeout(120_000),
    });
    if (!put.ok && put.status !== 412) throw new Error(`R2 rechazó una subida (HTTP ${put.status}).`);
    if (put.ok) copied++;
    const get = await r2.fetch(objectUrl, { redirect: "error", signal: AbortSignal.timeout(120_000) });
    if (!get.ok || get.headers.get("content-type")?.split(";")[0] !== contentType ||
        fingerprint(Buffer.from(await get.arrayBuffer())) !== fingerprint(bytes)) {
      throw new Error("Un archivo de R2 no coincide con el original. Revisá el destino antes de cambiar de proveedor.");
    }
    verified++;
  }
  console.log(`Destino ${destination}: ${copied} archivos nuevos y ${verified} archivos verificados.`);
}

try {
  await run();
} catch (error) {
  if (error instanceof Error && error.constructor === Error) console.error(error.message);
  else console.error("La copia falló al leer o conectar con uno de los servicios.");
  process.exitCode = 1;
}
