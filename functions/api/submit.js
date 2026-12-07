// Retired: the website now uses the managed Formspree endpoint.
export function onRequest(){return Response.json({ok:false,error:"Anketa atnaujinta. Perkraukite svetainę."},{status:410,headers:{"Cache-Control":"no-store"}});}
