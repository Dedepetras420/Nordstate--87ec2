const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const options={debt:["Iki 10 000 €","10 000–25 000 €","25 000–50 000 €","50 000–100 000 €","Daugiau nei 100 000 €","Nežinau"],bailiff:["Taip","Ne","Nežinau"],income:["Taip","Ne","Nepastovios","Nenoriu nurodyti"],country:["Lietuvoje","Užsienyje","Nenoriu nurodyti"],type:["Kreditai / paskolos","Verslo įsipareigojimai","Sąskaitos","Kelių rūšių skolos","Kita / nenoriu nurodyti"]};
export async function onRequestPost({request,env}) {
 let stage="REQUEST";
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
 stage="TURNSTILE";
 const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:String(env.TURNSTILE_SECRET_KEY).trim(),response:token})});const verified=await check.json();
 if(!verified.success||verified.hostname!==new URL(request.url).hostname||verified.action!=="intake")return reply({ok:false,error:"Saugumo patikra nepavyko. Bandykite dar kartą."},400);
 stage="GMAIL_CONFIG";
 const u=new URL(String(env.GMAIL_SCRIPT_URL).trim());
 if(u.protocol!=="https:"||u.hostname!=="script.google.com"||!/^\/macros\/s\/[^/]+\/exec$/.test(u.pathname))return reply({ok:false,error:"Siuntimas nesukonfigūruotas. (NS-01)"},503);
 stage="GMAIL_POST";
 let r=await fetch(u.toString(),{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({secret:String(env.FORM_SHARED_SECRET).trim(),data}),redirect:"manual"});
 // Apps Script ContentService returns a one-time URL for the response body.
 // Read that response with GET; never forward application credentials.
 for(let i=0;i<3&&[301,302,303].includes(r.status);i++){
   stage="GMAIL_REDIRECT";
   const location=r.headers.get("Location");
   if(!location)return reply({ok:false,error:"Siuntimo serverio atsakymo klaida. (NS-02)"},502);
   const next=new URL(location,u);
   if(next.protocol!=="https:"||next.hostname!=="script.googleusercontent.com"||next.port||next.username||next.password){
     console.warn("NordState: unexpected response redirect");
     return reply({ok:false,error:"Siuntimo serverio prieigos klaida. (NS-03)"},502);
   }
   r=await fetch(next.toString(),{method:"GET",headers:{"Accept":"application/json"},redirect:"manual"});
 }
 stage="GMAIL_RESPONSE";
 if(!r.ok){console.warn("NordState: mail relay HTTP",r.status);return reply({ok:false,error:"Siuntimo serveris nepasiekiamas. (NS-04)"},502);}
 const contentType=r.headers.get("content-type")||"";
 if(!contentType.toLowerCase().includes("application/json"))return reply({ok:false,error:"Siuntimo serveris grąžino netinkamą atsakymą. (NS-05)"},502);
 const result=await r.json();
 if(result?.ok!==true)return reply({ok:false,error:"Siuntimo serveris nepatvirtino užklausos. (NS-06)"},502);
 return reply({ok:true});
 }catch{
 console.warn("NordState: request failed at",stage);
 const code=({REQUEST:"NS-10",TURNSTILE:"NS-11",GMAIL_CONFIG:"NS-01",GMAIL_POST:"NS-12",GMAIL_REDIRECT:"NS-02",GMAIL_RESPONSE:"NS-05"})[stage]||"NS-99";
 return reply({ok:false,error:"Nepavyko pateikti. Bandykite vėliau. ("+code+")"},500);
 }
}