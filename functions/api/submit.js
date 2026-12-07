// NordState: limited pre-call questionnaire; no records or identity numbers.
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const amount=["Iki 10 000 €","10 001–25 000 €","25 001–28 825 €","28 826–50 000 €","50 001–100 000 €","Daugiau nei 100 000 €","Nežinau / aptarsime"];
const options={
 debt:amount,overdue:["Nėra pradelstų",...amount],
 creditors:["1","2–3","4–10","Daugiau nei 10","Nežinau / aptarsime"],
 type:["Paskolos / kreditai","Mokesčiai","Verslo skolos","Komunaliniai įsiskolinimai","Kelių rūšių","Kita / aptarsime"],
 bailiff:["Taip","Ne","Nežinau / aptarsime"],
 income:["Darbo pajamos","Individuali veikla","Kitos pajamos","Pajamų nėra","Nežinau / aptarsime"],
 assets:["Nekilnojamasis turtas","Transporto priemonė","Kelių rūšių turtas","Reikšmingo turto nėra","Nežinau / aptarsime"],
 country:["Lietuva","Kita ES šalis","Kita šalis","Aptarsime"],
 installments:["Taip","Ne","Norėčiau aptarti"]
};
async function throttle(request){
 const ip=request.headers.get("CF-Connecting-IP");if(!ip)return false;
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+":"+Math.floor(Date.now()/600000)));
 const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
 const key=new Request(new URL("/__contact_rate/"+digest,request.url).href);
 const cache=caches.default,prev=await cache.match(key),count=prev?Number(await prev.text())||0:0;
 if(count>=4)return false;
 await cache.put(key,new Response(String(count+1),{headers:{"Cache-Control":"public,max-age=600"}}));return true;
}
export async function onRequestPost({request,env}){
 try{
 if(request.headers.get("Origin")!==new URL(request.url).origin)return reply({ok:false,error:"Neleistina užklausa."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return reply({ok:false},415);
 const raw=await request.text();if(raw.length>2500)return reply({ok:false},413);
 let x;try{x=JSON.parse(raw)}catch{return reply({ok:false},400)}
 if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!["name","phone","email","consent","website",...Object.keys(options)].includes(k)))return reply({ok:false,error:"Netinkama užklausa."},400);
 const name=typeof x.name==="string"?x.name.trim():"",phone=typeof x.phone==="string"?x.phone.trim():"",email=typeof x.email==="string"?x.email.trim():"";
 if(x.website||x.consent!==true||!name||name.length>80||/[\r\n]/.test(name)||!/^[+0-9 ()-]{7,25}$/.test(phone)||phone.replace(/\D/g,"").length<7||email.length>120||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return reply({ok:false,error:"Patikrinkite kontaktus ir sutikimą."},400);
 for(const [key,allowed] of Object.entries(options)){if(x[key]!==undefined&&x[key]!==""&&!allowed.includes(x[key]))return reply({ok:false,error:"Patikrinkite anketos atsakymus."},400);}
 if(!await throttle(request))return reply({ok:false,error:"Per daug užklausų. Pabandykite vėliau."},429);
 if(!env.GMAIL_SCRIPT_URL||!env.FORM_SHARED_SECRET||env.INTAKE_ENABLED!=="true")return reply({ok:false,error:"Užklausų priėmimas laikinai nepasiekiamas (NS-31)."},503);
 const u=new URL(String(env.GMAIL_SCRIPT_URL).trim());
 if(u.origin!=="https://script.google.com"||!/^\/macros\/s\/[^/]+\/exec$/.test(u.pathname))return reply({ok:false,error:"Užklausų priėmimas laikinai nepasiekiamas (NS-32)."},503);
 const v=k=>x[k]||"Aptarsime";
 // The deployed Apps Script accepts eight fields, each up to 120 characters.
 // Compact labels preserve each answer without losing questionnaire fields.
 const data={name,phone,email,debt:"Bendra: "+v("debt")+"; pradelsta: "+v("overdue"),bailiff:v("bailiff"),income:v("income")+"; turtas: "+v("assets"),country:v("country"),type:v("type")+"; kreditoriai: "+v("creditors")+"; mokėjimas dalimis: "+v("installments")};
 let r=await fetch(u.href,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({secret:env.FORM_SHARED_SECRET,data}),redirect:"manual",signal:AbortSignal.timeout(15000)});
 for(let i=0;i<2&&[301,302,303].includes(r.status);i++){
 const location=r.headers.get("Location");if(!location)break;
 const next=new URL(location,u);
 if(next.origin!=="https://script.googleusercontent.com"||next.username||next.password)break;
 r=await fetch(next.href,{method:"GET",headers:{"Accept":"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
 }
 if(!r.ok||!(r.headers.get("content-type")||"").toLowerCase().includes("application/json"))return reply({ok:false,error:"Nepavyko patvirtinti užklausos gavimo (NS-33)."},502);
 const result=await r.json();if(result?.ok!==true)return reply({ok:false,error:"Nepavyko patvirtinti užklausos gavimo (NS-34)."},502);
 return reply({ok:true});
 }catch{console.warn("NordState intake request failed");return reply({ok:false,error:"Nepavyko patvirtinti užklausos gavimo (NS-35)."},502)}
}