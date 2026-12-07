// Contact-only intake. No financial or identity documents accepted.
const endpoint="https://docs.google.com/forms/d/e/1FAIpQLSdejdn9DCPPD9A4JLSrKeZdIphUQfNk_cPk0yZMmmXywSFDwA/formResponse";
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const consent="Susipažinau su privatumo informacija ir prašau susisiekti.";
async function throttle(request){
 // Best-effort per-edge throttling; Google may independently reject abusive requests.
 const ip=request.headers.get("CF-Connecting-IP");
 if(!ip)return true;
 const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+":"+Math.floor(Date.now()/600000)));
 const digest=Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,"0")).join("");
 const key=new Request(new URL("/__contact_rate/"+digest,request.url).href);
 const cache=caches.default;
 const prev=await cache.match(key);
 const count=prev?Number(await prev.text())||0:0;
 if(count>=4)return false;
 await cache.put(key,new Response(String(count+1),{headers:{"Cache-Control":"public,max-age=600"}}));
 return true;
}
export async function onRequestPost({request}){
 try{
 if(request.headers.get("Origin")!==new URL(request.url).origin)return reply({ok:false,error:"Neleistina užklausa."},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return reply({ok:false},415);
 const raw=await request.text();if(raw.length>1500)return reply({ok:false,error:"Per ilga užklausa."},413);
 let x;try{x=JSON.parse(raw)}catch{return reply({ok:false,error:"Netinkama užklausa."},400)}
 if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!["name","phone","email","consent","website"].includes(k)))return reply({ok:false,error:"Netinkama užklausa."},400);
 const name=typeof x.name==="string"?x.name.trim():"",phone=typeof x.phone==="string"?x.phone.trim():"",email=typeof x.email==="string"?x.email.trim():"";
 if(x.website||x.consent!==true||!name||name.length>80||/[\r\n]/.test(name)||!/^[+0-9 ()-]{7,25}$/.test(phone)||phone.replace(/\D/g,"").length<7||email.length>120||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return reply({ok:false,error:"Patikrinkite kontaktus ir sutikimą."},400);
 if(!await throttle(request))return reply({ok:false,error:"Per daug užklausų. Pabandykite vėliau."},429);
 // Read the public form's ordinary submission metadata; never bypass a sign-in or challenge.
 const view=endpoint.replace(/\/formResponse$/,"/viewform")+"?hl=en";
 const pageResponse=await fetch(view,{headers:{"Accept-Language":"en"},redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!pageResponse.ok)return reply({ok:false,error:"Užklausos priėmimas laikinai nepasiekiamas (NS-21)."},502);
 const source=await pageResponse.text();
 const stamp=source.match(/<input\b(?=[^>]*\bname=["']fbzx["'])(?=[^>]*\bvalue=["'](-?\d+)["'])[^>]*>/i)?.[1];
 if(!stamp||/data-should-execute-invisible-captcha-on-form-submit=["']true["']/i.test(source))return reply({ok:false,error:"Užklausos priėmimas laikinai nepasiekiamas (NS-22)."},502);
 const body=new URLSearchParams({"entry.1084222565":name,"entry.1452411959":phone,"entry.455269935":email,"entry.822231609":consent,"entry.822231609_sentinel":"","fvv":"1","pageHistory":"0","fbzx":stamp,"partialResponse":JSON.stringify([null,null,stamp]),"submissionTimestamp":"-1"});
 let r=await fetch(endpoint+"?hl=en",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept-Language":"en"},body,redirect:"manual",signal:AbortSignal.timeout(12000)});
 // Follow only normal Google Forms confirmation redirects, using GET, without resending the data.
 for(let i=0;i<2&&[301,302,303].includes(r.status);i++){
   const location=r.headers.get("Location");if(!location)break;
   const next=new URL(location,endpoint);
   if(next.origin!=="https://docs.google.com"||!next.pathname.startsWith("/forms/"))break;
   r=await fetch(next.href,{method:"GET",headers:{"Accept-Language":"en"},redirect:"manual",signal:AbortSignal.timeout(8000)});
 }
 const page=await r.text();
 // Do not infer success from HTTP 200: Google may return a validation or sign-in page.
 const accepted=r.ok&&(/Your response has been recorded\.?|Your response was recorded\.?|Jūsų atsakymas įrašytas|Jūsų atsakymas buvo įrašytas/i.test(page))&&!/<form[^>]+action="[^"]*\/formResponse/i.test(page);
 if(!accepted){console.warn("NordState form acknowledgement not confirmed",r.status);return reply({ok:false,error:"Nepavyko patvirtinti užklausos gavimo (NS-23)."},502)}
 return reply({ok:true});
 }catch{console.warn("NordState contact relay failed");return reply({ok:false,error:"Nepavyko patvirtinti užklausos gavimo (NS-24)."},502)}
}