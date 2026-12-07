// Copy to a private Google Apps Script project, never paste secrets here.
function doPost(e){
 const output=(ok)=>ContentService.createTextOutput(JSON.stringify({ok:ok})).setMimeType(ContentService.MimeType.JSON);
 try{
 const props=PropertiesService.getScriptProperties();
 const secret=props.getProperty("FORM_SHARED_SECRET");const recipient=props.getProperty("RECIPIENT_EMAIL");
 if(!secret||!recipient||!e.postData||e.postData.contents.length>6000)return output(false);
 const payload=JSON.parse(e.postData.contents);if(payload.secret!==secret||!payload.data)return output(false);
 const d=payload.data;
 const fields={name:"Vardas",phone:"Telefonas",email:"El. paštas",debt:"Skolų intervalas",bailiff:"Antstoliai",income:"Pajamos",country:"Gyvenamoji šalis",type:"Skolų pobūdis"};
 if(!d.name||!d.phone||!d.debt||MailApp.getRemainingDailyQuota()<1)return output(false);
 const lines=Object.keys(fields).map(k=>fields[k]+": "+String(d[k]||"Nenurodyta").replace(/[\r\n]/g," ").slice(0,120));
 MailApp.sendEmail({to:recipient,subject:"NordState | Nauja pirminė užklausa",body:lines.join("\n")+"\n\nGauta prašant susisiekti. Naudoti tik užklausos nagrinėjimui.",name:"NordState paraiškos"});
 return output(true);
 }catch(e){return output(false);}
}