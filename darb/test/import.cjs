// Moving over from the first site, then the page's own backup: out, wipe, in again.
// Usage: node test/import.cjs <url> <shots dir>
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const [,,url,out]=process.argv;const b=await chromium.launch();const c=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true,isMobile:true,timezoneId:'Asia/Riyadh',acceptDownloads:true});c.setDefaultTimeout(8000);const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
const ok=(n,v,more='')=>{console.log(v?'ok':'NOT OK',n,v?'':more);if(!v)errs.push(n)};
const day=(n)=>new Date(Date.now()+108e5+n*864e5).toISOString().slice(0,10);let k=0;const id=()=>`00000000-0000-4000-8000-${String(++k).padStart(12,'0')}`;
const p1=id(),p2=id();const tasks=[];
for(let i=0;i<10;i++)tasks.push({id:id(),title:`باب ${i+1}`,subject:'الفيزياء',date:day(i-4),mins:45,tone:1,done:i<4,plan:p1});
for(let i=0;i<4;i++){const base=id();for(let q=0;q<2;q++)tasks.push({id:`${base}-block-${q}`,title:`وحدة ${i+1}`,subject:'الأحياء',date:day(i+1),mins:45,tone:2,done:false,plan:p2,at:960+q*60,segment:{offset:q*45,total:90}})}
tasks.push({id:id(),title:'مراجعة نهائية',subject:'الفيزياء',date:day(7),mins:60,tone:1,done:false,plan:p1,review:true});
tasks.push({id:id(),title:'تسليم التقرير',subject:'',date:day(2),mins:30,tone:0,done:false,note:'صفحتين'});
tasks.push({id:id(),title:'مثال من الموقع',subject:'مثال',date:day(0),mins:30,tone:0,done:false,sample:true});
const old={cards:[{id:id(),question:'وش قانون نيوتن الثاني؟',answer:'القوة = الكتلة × التسارع',source:'الفيزياء',due:Date.now()-1000,level:2,seen:Date.now()-2*864e5}],tasks,plans:[{id:p1,name:'خطة الفيزياء',start:day(-4),end:day(7),off:[5],revision:1},{id:p2,name:'خطة الأحياء',start:day(0),end:day(12),off:[],revision:0,timing:{from:960,to:1320,due:540,buffer:60,pause:10,block:45}}],
 sessions:Array.from({length:7},(_,i)=>({id:id(),tree:i%5,at:Date.now()-(i+1)*864e5,date:day(-(i+1)),mins:25+i*5,title:`باب ${i%4+1}`,subject:'الفيزياء',task:tasks[i%4].id,note:i?undefined:'مهم'})),
 prefs:{name:'سعد',focus:50,short:10,long:20,goal:180,tree:2,chime:true,autoBreak:true},timer:null,lastMode:'focus',selected:''};
fs.writeFileSync(`${out}/old.json`,JSON.stringify(old,null,2));
await p.goto(url);await p.waitForSelector('.hero h1');
const gear=async()=>{await p.getByRole('button',{name:'الإعدادات'}).click();await p.waitForSelector('#s-name')};
await gear();await p.setInputFiles('input[aria-label="ملف النسخة"]',`${out}/old.json`);await p.getByRole('button',{name:'انقلها'}).waitFor();const said=await p.locator('.verdict.calm').innerText();console.log(said.replace(/\n/g,' | '));await p.locator('.verdict.calm').scrollIntoViewIfNeeded();await p.screenshot({path:`${out}/1-found.png`});
ok('counts leave the sample out',/7\sجلسات/.test(said)&&/20\sمهمة/.test(said),said);
await p.getByRole('button',{name:'انقلها'}).click();await p.waitForTimeout(300);await p.screenshot({path:`${out}/2-today.png`});
await p.evaluate(()=>{location.hash='path'});await p.waitForSelector('.p-path .subject');const gates=await p.locator('.subject').allInnerTexts();console.log(gates.map(x=>x.replace(/\n+/g,' ')).join(' | '));ok('two subjects with their gates',gates.length===2&&gates.some(x=>/الفيزياء/.test(x)&&/4 من 10/.test(x))&&gates.some(x=>/الأحياء/.test(x)&&/0 من 4/.test(x)));await p.screenshot({path:`${out}/3-road.png`});
await p.evaluate(()=>{location.hash='farm'});await p.waitForSelector('.p-farm');const trees=()=>p.locator('.log li').count();const here=await trees();const back=p.getByRole('button',{name:'الشهر اللي قبل'});let all=here;if(await back.isEnabled()){await back.click();await p.waitForTimeout(150);all+=await trees()}ok('its trees, each in its month',all===7,`${here} of ${all}`);
await p.evaluate(()=>{location.hash='cards'});await p.waitForSelector('.p-cards');ok('its cards',await p.getByText('وش قانون نيوتن الثاني؟').count()===1);
await gear();const pr=await p.evaluate(()=>JSON.parse(localStorage.getItem('darb:1')).prefs);ok('its settings',pr.focus===50&&pr.goal===180&&pr.short===10&&pr.autoBreak===true,JSON.stringify(pr));
// our own backup
const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'نزّل نسخة'}).click()]);await d.saveAs(`${out}/mine.json`);const before=await p.evaluate(()=>localStorage.getItem('darb:1'));
await p.getByRole('button',{name:'احذف كل بياناتي'}).click();await p.getByRole('button',{name:'احذف كل شي'}).click();await p.waitForTimeout(300);await p.evaluate(()=>{location.hash='today'});await p.waitForTimeout(200);ok('wiped',/وش بتنجز اليوم/.test(await p.locator('.hero').innerText()));
await gear();await p.setInputFiles('input[aria-label="ملف النسخة"]',`${out}/mine.json`);await p.getByRole('button',{name:'انقلها'}).click();await p.waitForTimeout(400);
const same=await p.evaluate((x)=>{const strip=(s)=>{const b=JSON.parse(s);const o={};for(const k of ['subjects','tasks','sessions','cards'])o[k]=Object.values(b[k]).filter(r=>!r.x).map(({u,...r})=>JSON.stringify(r)).sort();return JSON.stringify(o)};return strip(x)===strip(localStorage.getItem('darb:1'))},before);ok('the backup brings everything back',same);
await gear();await p.setInputFiles('input[aria-label="ملف النسخة"]',{name:'x.json',mimeType:'application/json',buffer:Buffer.from('{"a":1}')});await p.waitForTimeout(250);ok('a wrong file is refused kindly',await p.getByText('هذا الملف ما هو نسخة من سعّد').count()===1);
console.log(errs.length?'PROBLEMS\n'+errs.join('\n'):'ALL OK');await b.close()})().catch(e=>{console.log('STOPPED',e.message.slice(0,500));process.exit(1)});
