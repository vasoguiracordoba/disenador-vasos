"use client";

import {createClient, type SupabaseClient} from "@supabase/supabase-js";
import {useEffect,useState} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
const Designer=dynamic(()=>import("@/components/designer/designer-workspace").then(m=>m.DesignerWorkspace),{ssr:false});
import {getNames,isContactComplete,type DesignDraft} from "@/lib/design";

type Order = {id:string;tracking_code:string;created_at:string;customer_name:string;phone:string;status:string};
type Detail = Order & {design:DesignDraft;image_path:string;imageUrl:string};
const columns="id,tracking_code,created_at,customer_name,phone,status";

export default function AdminPage(){
  const [db]=useState<SupabaseClient|null>(()=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url,key) : null;
  });
  const [editing,setEditing]=useState(false);
  const [team,setTeam]=useState(false);
  const [error,setError]=useState(db?"":"Falta la configuración local de Supabase.");
  const [notice,setNotice]=useState("");
  const [orders,setOrders]=useState<Order[]>([]);
  const [search,setSearch]=useState("");
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState("");
  const [detail,setDetail]=useState<Detail|null>(null);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!db)return;
    const {data}=db.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION") setSelected(new URLSearchParams(window.location.search).get("id") ?? "");
      setTeam(session?.user.app_metadata.vasoguira_role==="equipo");
    });
    return ()=>data.subscription.unsubscribe();
  },[db]);
  useEffect(()=>{
    if(!db || !team) return;
    let active=true;
    let select=db.from("design_orders").select(columns).order("created_at",{ascending:false}).range(page*20,page*20+19);
    if(query) {
      if(/^[a-f0-9-]{36}$/i.test(query)) select=select.eq("id",query);
      else if(/^VG-/i.test(query)) select=select.eq("tracking_code",query.toUpperCase());
      else select=select.ilike("customer_name","%"+query+"%");
    }
    void select.then(({data,error})=>{if(active){setOrders(data ?? []);if(error)setError("No pudimos cargar los diseños.");}});
    return ()=>{active=false;};
  },[db,team,page,query,revision]);
  useEffect(()=>{
    if(!db || !team || !selected)return;
    let active=true;
    async function load(client:SupabaseClient){
      const {data,error}=await client.from("design_orders").select("id,tracking_code,created_at,customer_name,phone,status,design,image_path").eq("id",selected).single();
      if(!active)return;
      if(error || !data){setError("No se encontró ese diseño.");return;}
      const image=await client.storage.from("finished-designs").createSignedUrl(data.image_path,3600);
      if(active){setDetail({...data,imageUrl:image.data?.signedUrl ?? ""} as Detail);if(image.error)setError("No pudimos abrir la muestra.");}
    }
    void load(db);
    return ()=>{active=false;};
  },[db,team,selected,revision]);
  async function save(){
    if(!db || !detail)return;
    const design={...detail.design,customerName:detail.customer_name.trim(),customerPhone:detail.phone.trim()};
    if(!isContactComplete(design)||getNames(design.names).length>400){setError("Revisá el contacto y la lista de nombres.");return;}
    setBusy(true);setError("");
    const {data,error}=await db.from("design_orders").update({design,customer_name:design.customerName,phone:design.customerPhone,status:detail.status}).eq("id",detail.id).eq("image_path",detail.image_path).select("id").single();
    setBusy(false);
    if(error||!data){setError("No pudimos guardar los cambios.");return;}
    setNotice("Cambios guardados.");setRevision(n=>n+1);
  }
  if(team && editing && detail && db)return <Designer teamEdit={{draft:detail.design,code:detail.tracking_code,cancel:()=>setEditing(false),save:async(draft,image)=>{
    const {data}=await db.auth.getSession();
    const response=await fetch("/api/designs",{method:"PATCH",headers:{"content-type":"application/json",Authorization:"Bearer "+data.session?.access_token},
      body:JSON.stringify({id:detail.id,previous:detail.image_path,draft,image})});
    if(!response.ok)throw new Error((await response.json()).message);
    setEditing(false);setRevision(n=>n+1);setNotice("Diseño actualizado.");
  }}}/>;
  return <main className="team-page"><header><Link href="/">Vaso Güira</Link>{team && <button onClick={async()=>{
    await db?.auth.signOut();setOrders([]);setDetail(null);setError("");setNotice("");
  }}>Cerrar sesión</button>}</header>
    <h1>{team?"Diseños recibidos":"Acceso del equipo"}</h1>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!team ? <form className="team-form" onSubmit={async e=>{
      e.preventDefault();if(!db)return;const fields=new FormData(e.currentTarget);setBusy(true);setError("");
      const res=await db.auth.signInWithPassword({email:String(fields.get("email")),password:String(fields.get("password"))});
      if(res.error || res.data.user?.app_metadata.vasoguira_role!=="equipo"){await db.auth.signOut();setError("Revisá el correo, la contraseña y el acceso al equipo.");}
      setBusy(false);
    }}><label>Correo del equipo<input name="email" type="email" required autoComplete="username" placeholder="equipo@vasoguira.test"/></label>
      <label>Contraseña<input name="password" type="password" required autoComplete="current-password"/></label>
      <button className="button" disabled={!db||busy}>Ingresar</button></form> :
    <div className="team-columns"><section><form onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search.trim());}}>
      <label>Buscar diseño<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Código, ID o nombre"/></label>
      <button>Buscar</button></form>
      <ul>{orders.map(order=><li key={order.id}><button aria-pressed={selected===order.id} onClick={()=>{setDetail(null);setSelected(order.id);setRevision(n=>n+1);setNotice("");setError("");}}>
        <strong>{order.tracking_code}</strong> · {order.customer_name}<small>{new Date(order.created_at).toLocaleDateString("es-AR")} · {order.status}</small>
      </button></li>)}</ul>{!orders.length && <p>No hay diseños para esta búsqueda.</p>}
      <nav><button disabled={!page} onClick={()=>setPage(n=>n-1)}>Anterior</button><button disabled={orders.length<20} onClick={()=>setPage(n=>n+1)}>Siguiente</button></nav>
    </section>{detail && <section className="team-form"><h2>{detail.tracking_code}</h2><small>ID · {detail.id}</small>
      {detail.imageUrl && <a href={detail.imageUrl} target="_blank" rel="noreferrer">Abrir muestra del vaso</a>}
      <button onClick={()=>setEditing(true)}>Editar en el diseñador</button>
      <p>{detail.design.headline} · Modelo {detail.design.modelId} · {detail.design.specialty}</p>
      <label>Nombre del contacto<input value={detail.customer_name} maxLength={100} onChange={e=>setDetail({...detail,customer_name:e.target.value})}/></label>
      <label>Teléfono<input value={detail.phone} maxLength={30} onChange={e=>setDetail({...detail,phone:e.target.value})}/></label>
      <label>Estado<select value={detail.status} onChange={e=>setDetail({...detail,status:e.target.value})}>{["completo","incompleto","borrador"].map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Lista de nombres<textarea value={detail.design.names} maxLength={8000} onChange={e=>setDetail({...detail,design:{...detail.design,names:e.target.value}})}/></label>
      <button className="button" disabled={busy} onClick={save}>Guardar cambios</button></section>}</div>}
  </main>;
}
