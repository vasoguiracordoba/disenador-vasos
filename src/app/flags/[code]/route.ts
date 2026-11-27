import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {join} from "node:path";
import countries from "flag-icons/country.json";

const requireAsset = createRequire(join(process.cwd(),"package.json"));
const allowed=new Set(countries.map(country=>country.code));
export async function GET(_request:Request,{params}:{params:Promise<{code:string}>}) {
  const {code}=await params;
  if(!allowed.has(code))return new Response(null,{status:404});
  const svg=await readFile(requireAsset.resolve("flag-icons/flags/4x3/"+code+".svg"),"utf8");
  return new Response(svg,{headers:{"Content-Type":"image/svg+xml","Cache-Control":"public,max-age=31536000,immutable"}});
}
