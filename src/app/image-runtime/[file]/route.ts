import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

const assets=createRequire(join(process.cwd(),"package.json"));
const types:Record<string,string>={
  "ort-wasm-simd-threaded.mjs":"text/javascript",
  "ort-wasm-simd-threaded.wasm":"application/wasm",
};
export async function GET(_request:Request,{params}:{params:Promise<{file:string}>}) {
  const {file}=await params;
  if(!Object.hasOwn(types,file))return new Response(null,{status:404});
  const asset=await readFile(assets.resolve("onnxruntime-web/"+file));
  return new Response(new Uint8Array(asset),{headers:{"Content-Type":types[file],"Cache-Control":"public,max-age=31536000,immutable"}});
}
