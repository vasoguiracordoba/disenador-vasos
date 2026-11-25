import {createClient} from "@supabase/supabase-js";
import {randomBytes} from "node:crypto";
import {readFile,writeFile} from "node:fs/promises";

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
if(!["localhost","127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Solo para Supabase local");
const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const filename=".env.equipo.local";
const email="equipo@vasoguira.test";
let password;
try {
  const file=await readFile(filename,"utf8");
  password=file.match(/^EQUIPO_PASSWORD=(.+)$/m)?.[1]?.trim();
  if(!password) throw new Error("Falta la contraseña de prueba en "+filename);
} catch(error) {
  if(error.code!=="ENOENT") throw error;
  password=randomBytes(24).toString("base64url");
  await writeFile(filename,"EQUIPO_EMAIL="+email+"\nEQUIPO_PASSWORD="+password+"\n",{flag:"wx",mode:0o600});
}
const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{vasoguira_role:"equipo"}});
if(error && !["email_exists","user_already_exists"].includes(error.code)) throw new Error("No se pudo crear la cuenta del equipo");
if(!data.user){
  const check=await db.auth.signInWithPassword({email,password});
  if(check.error || check.data.user?.app_metadata.vasoguira_role!=="equipo") throw new Error("La cuenta local existente requiere revisión");
}
console.log("Cuenta del equipo lista. Credenciales locales en "+filename);
