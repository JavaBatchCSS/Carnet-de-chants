// Défilement court et rapide sur téléphone. Même prérequis que e2e.js.
const { chromium } = require('playwright'); const assert=require('assert');
(async () => {
  const b = await chromium.launch(); const U='http://localhost:8765/';
  const c = await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}); const p = await c.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); await p.route(/youtube|ytimg/, r=>r.abort());
  const cdp = await c.newCDPSession(p); const wait=ms=>p.waitForTimeout(ms);
  const T=(type,x,y,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}],timestamp:t});
  // l'heure de chaque point est imposée : la vitesse ne dépend pas de la machine
  const swipe=async(from,to,ms)=>{ const t0=Date.now()/1000, n=8; await T('touchStart',from,400,t0); for(let i=1;i<=n;i++) await T('touchMove',from+(to-from)*i/n,400,t0+ms/1000*i/n); await T('touchEnd',0,0,t0+ms/1000); };
  const page=()=>p.evaluate(()=>Number(location.hash.split('/')[2])), stop=()=>p.waitForFunction(()=>document.getElementById('flow').hidden,null,{timeout:8000});
  await p.goto(U+'#/carnet/50'); await wait(400);
  await swipe(300,180,600); await wait(300); assert.equal(await page(),51,'court : une page');
  await swipe(180,300,600); await wait(300); assert.equal(await page(),50,'court en arrière');
  await swipe(340,60,110); await wait(60); assert(await p.isVisible('#flow'),'bulle'); await stop(); const v=await page(); assert(v>=53&&v<=75,'rapide : plusieurs pages '+v);
  await swipe(60,340,110); await stop(); assert(await page()<v-2,'rapide en arrière');
  await p.goto(U+'#/carnet/50'); await wait(300); await swipe(340,60,110); await wait(150); const t=Date.now()/1000; await T('touchStart',200,400,t); await T('touchEnd',0,0,t+.05); await stop(); const w=await page(); assert(w>50&&w<v,'toucher arrête '+w);
  assert.equal(await p.locator('.sheet.zoomed').count(),0,'arrêter n agrandit pas');
  await p.goto(U+'#/carnet/244'); await wait(300); await swipe(340,60,110); await stop(); assert.equal(await page(),246,'butée');
  await p.goto(U+'#/chant/82-santiano'); await wait(300); await swipe(300,180,600); await wait(300); const h=await p.evaluate(()=>parseInt(location.hash.split('/')[2])); assert(h>=82&&h<=84,'chant court '+h);
  await swipe(340,60,110); await stop(); assert(await p.evaluate(()=>parseInt(location.hash.split('/')[2]))>=h+2,'chant rapide');
  await p.goto(U+'#/carnet/50'); await wait(300); for(let i=0;i<20;i++) await p.keyboard.down('ArrowRight'); await p.keyboard.up('ArrowRight'); await stop(); assert.equal(await page(),70,'touche maintenue');
  assert.deepEqual(errs,[]); console.log('défilement OK, geste vif :',v-50,'pages'); await b.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
