import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {join} from "node:path";

const requireAsset=createRequire(join(process.cwd(),"package.json"));
export async function GET(_request:Request,{params}:{params:Promise<{code:string}>}) {
  const {code}=await params;
  if(!/^[a-f0-9]{1,6}(?:-[a-f0-9]{1,6}){0,11}$/.test(code))return new Response(null,{status:404});

  const candidates=[code,code.replace(/(?:^|-)fe0f(?=-|$)/g,"")];
  for(const candidate of new Set(candidates)){
    try {
      const path=requireAsset.resolve("@twemoji/svg/"+candidate+".svg");
      return new Response(await readFile(path,"utf8"),{headers:{"Content-Type":"image/svg+xml","Cache-Control":"public,max-age=31536000,immutable"}});
    } catch (error) {
      const reason=(error as NodeJS.ErrnoException).code;
      if(reason!=="MODULE_NOT_FOUND"&&reason!=="ENOENT")throw error;
    }
  }
  return new Response(null,{status:404});
}
