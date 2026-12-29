// Défilement sur téléphone : un geste = une page, gestes enchaînés = accélération. Même prérequis que e2e.js.
const { chromium } = require('playwright'); const assert=require('assert');
(async () => {
  const b = await chromium.launch(); const U='http://localhost:8765/';
  const c = await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}); const p = await c.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(e.message)); await p.route(/youtube|ytimg/, r=>r.abort());
  const cdp = await c.newCDPSession(p); const wait=ms=>p.waitForTimeout(ms);
  const T=(type,x,y,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}],timestamp:t});
  // l'heure de chaque point est imposée : la vitesse ne dépend pas de la machine
  const swipe=async(from,to,ms)=>{ const t0=Date.now()/1000, n=8; await T('touchStart',from,400,t0); for(let i=1;i<=n;i++) await T('touchMove',from+(to-from)*i/n,400,t0+ms/1000*i/n); await T('touchEnd',0,0,t0+ms/1000); };
  const page=()=>p.evaluate(()=>parseInt(location.hash.split('/')[2].replace('page-',''))), stop=()=>p.waitForFunction(()=>document.getElementById('flow').hidden,null,{timeout:8000});
  const ici=async(h)=>{ await wait(900); await p.goto(U+'#/chants'); await p.goto(U+h); await wait(250); };
  await ici('#/carnet/50'); assert.equal(await page(),48);
  await swipe(300,180,600); await wait(300); assert.equal(await page(),49,'lent : une page');
  await swipe(180,300,600); await wait(300); assert.equal(await page(),48,'lent en arrière');
  await ici('#/carnet/50'); await swipe(340,60,60); await wait(300); assert.equal(await page(),49,'un geste très vif : une seule page');
  await ici('#/carnet/50'); for(let i=0;i<2;i++){ await swipe(340,60,110); await wait(250); } await stop(); await wait(300); assert.equal(await page(),50,'deux gestes vifs : deux pages');
  await ici('#/carnet/50'); for(let i=0;i<3;i++){ await swipe(340,60,110); await wait(200); } await stop(); assert.equal(await page(),52,'trois gestes : on accélère doucement');
  await ici('#/carnet/50'); for(let i=0;i<7;i++){ await swipe(340,60,110); await wait(150); } assert(await p.isVisible('#flow'),'bulle'); await stop(); const v=await page(); assert(v>=60&&v<=90,'gestes enchaînés : loin '+v);
  await ici('#/carnet/50'); for(let i=0;i<7;i++){ await swipe(340,60,110); await wait(150); } const t=Date.now()/1000; await T('touchStart',200,400,t); await T('touchEnd',0,0,t+.05); await stop(); const w=await page(); assert(w<v,'toucher arrête '+w); assert.equal(await p.locator('.sheet.zoomed').count(),0,'arrêter n agrandit pas');
  await ici('#/carnet/246'); await swipe(340,60,110); await wait(300); assert.equal(await p.textContent('.shead h1'),'Achevé d’imprimer','butée');
  await ici('#/chant/82-santiano'); await swipe(300,180,600); await wait(300); const h=await page(); assert(h>=82&&h<=84,'chant '+h);
  await ici('#/carnet/50'); for(let i=0;i<20;i++) await p.keyboard.down('ArrowRight'); await p.keyboard.up('ArrowRight'); await stop(); assert.equal(await page(),68,'touche maintenue');
  assert.deepEqual(errs,[]); console.log('défilement OK, sept gestes :',v-48,'pages'); await b.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
