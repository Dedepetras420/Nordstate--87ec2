const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const options={debt:["Iki 10 000 €","10 000–25 000 €","25 000–50 000 €","50 000–100 000 €","Daugiau nei 100 000 €","Nežinau"],bailiff:["Taip","Ne","Nežinau"],income:["Taip","Ne","Nepastovios","Nenoriu nurodyti"],country:["Lietuvoje","Užsienyje","Nenoriu nurodyti"],type:["Kreditai / paskolos","Verslo įsipareigojimai","Sąskaitos","Kelių rūšių skolos","Kita / nenoriu nurodyti"]};
export async function onRequestPost({request,env}) {
 try{
 if(env.INTAKE_ENABLED!=="true"||!env.TURNSTILE_SECRET_KEY||!env.GMAIL_SCRIPT_URL||!env.FORM_SHARED_SECRET)return reply({ok:false,error:"Užklausų priėmimas dar neaktyvuotas."},503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return reply({ok:false,error:"Neleistina užklausa."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return reply({ok:false},415);
 const raw=await request.text();if(raw.length>6000)return reply({ok:false},413);
 const x=JSON.parse(raw);const data={};
 for(const [key,allowed] of Object.entries(options)){const v=x[key]||"";if((key==="debt"&&!v)||(v&&!allowed.includes(v)))return reply({ok:false,error:"Patikrinkite anketos laukus."},400);data[key]=v;}
 data.name=String(x.name||"").trim();data.phone=String(x.phone||"").trim();data.email=String(x.email||"").trim();
 if(x.website||x.consent!==true||!data.name||data.name.length>80||!/^[+0-9 ()-]{7,25}$/.test(data.phone)||data.email.length>120||(data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)))return reply({ok:false,error:"Patikrinkite kontaktus ir sutikimą."},400);
 const token=String(x.token||"");if(!token||token.length>2048)return reply({ok:false,error:"Atlikite saugumo patikrą."},400);
 const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token})});const verified=await check.json();
 if(!verified.success||verified.hostname!==new URL(request.url).hostname||verified.action!=="intake")return reply({ok:false,error:"Saugumo patikra nepavyko. Bandykite dar kartą."},400);
 const u=new URL(env.GMAIL_SCRIPT_URL);if(u.protocol!=="https:"||u.hostname!=="script.google.com"||!u.pathname.endsWith("/exec"))return reply({ok:false,error:"Siuntimas nesukonfigūruotas."},503);
 const r=await fetch(u,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret:env.FORM_SHARED_SECRET,data}),redirect:"follow"});
 const result=await r.json();if(!r.ok||result.ok!==true)return reply({ok:false,error:"Nepavyko pateikti. Bandykite vėliau."},502);
 return reply({ok:true});
 }catch{return reply({ok:false,error:"Nepavyko pateikti. Bandykite vėliau."},500);}
}