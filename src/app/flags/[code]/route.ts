import {readFile} from "node:fs/promises";
import {join} from "node:path";
import countries from "flag-icons/country.json";

const assets = join(process.cwd(),"node_modules","flag-icons","flags","4x3");
const allowed=new Set(countries.map(country=>country.code));

export async function GET(_request:Request,{params}:{params:Promise<{code:string}>}) {
  const {code}=await params;
  if(!allowed.has(code))return new Response(null,{status:404});
  const svg=await readFile(join(assets,code+".svg"),"utf8");
  const artwork=svg.replace("<svg ",'<svg width="640" height="480" ');
  return new Response(artwork,{headers:{"Content-Type":"image/svg+xml","Cache-Control":"public,max-age=31536000,immutable"}});
}
