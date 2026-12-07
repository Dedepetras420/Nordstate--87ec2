export async function onRequestGet({env}) {
 const ready=Boolean(env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET_KEY&&env.GMAIL_SCRIPT_URL&&env.FORM_SHARED_SECRET&&env.INTAKE_ENABLED==="true");
 return Response.json({ready,siteKey:ready?env.TURNSTILE_SITE_KEY:null},{headers:{"Cache-Control":"no-store"}});
}