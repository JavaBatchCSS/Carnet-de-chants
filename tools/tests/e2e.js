// Essai de bout en bout. Prérequis : npm i -g playwright ; puis, à la racine : python3 -m http.server 8765 &  node tools/tests/e2e.js
const { chromium } = require('playwright'); const assert=require('assert');
(async () => {
  const b = await chromium.launch(); 
  for (const [n,v] of [['pc',{width:1366,height:800}],['tel',{width:390,height:844}],['mini',{width:320,height:568}]]) {
    const c = await b.newContext({viewport:v, permissions:['clipboard-read','clipboard-write']}); const p = await c.newPage();
    const errs=[]; p.on('pageerror',e=>errs.push(e.message));
    await p.route(/youtube|ytimg|googlevideo|fonts\./, r=>r.abort());
    const U='http://localhost:8765/'; const W=()=>p.waitForTimeout(250);
    await p.goto(U); await W();
    await p.fill('#q','promesse'); assert((await p.textContent('#list .row b')).includes('promesse'),'recherche titre');
    await p.fill('#q','fameux trois mats'); assert((await p.textContent('#list')).includes('Santiano'),'recherche paroles');
    await p.fill('#q','82'); assert.equal(await p.textContent('#list .row b'),'Santiano');
    await p.press('#q','Enter'); await W(); assert.equal(await p.textContent('.shead h1'),'Santiano');
    assert(await p.isVisible('#player'),'lecteur présent');
    for (const m of ['carnet','partition','histoire','paroles']) { await p.click(`[data-mode=${m}]`); await W(); assert.equal(await p.getAttribute(`[data-mode=${m}]`,'aria-selected'),'true',m); 
      const over = await p.evaluate(()=>document.querySelector('.view').scrollWidth - document.querySelector('.view').clientWidth); assert(over<=1,n+' déborde en '+m+' '+over);
      if(m==='carnet') assert(await p.evaluate(()=>{const i=document.querySelector('.sheet img');return i.complete&&i.naturalWidth>0}),'image page'); }
    await p.click('[data-act=fav]'); await p.goto(U+'#/favoris'); await W(); assert.equal(await p.locator('#list .row').count(),1,'favoris');
    await p.goto(U+'#/verifier'); await W(); assert.equal(await p.locator('.check').count(),10,'pistes à confirmer');
    await p.click('.check [data-act=bad]'); await p.fill('.check input','https://youtu.be/abcdefghijk'); await p.press('.check input','Tab'); await W();
    await p.click('[data-act=report]'); assert((await p.inputValue('#report')).includes('mauvaise'),'rapport');
    await p.goto(U+'?p=10'); await W(); assert.equal(await p.textContent('.shead h1'),'Chant de la promesse','ancien lien ?p=');
    await p.goto(U+'#page-31'); await p.reload(); await W(); assert.equal(await p.textContent('.shead h1'),'Youkaïdi','ancien lien #page-');
    if (n!=='pc') { await p.click('.back'); await W(); assert(await p.isVisible('#list'),'retour liste'); }
    // hors connexion
    await p.goto(U); await p.evaluate(()=>navigator.serviceWorker.ready); await p.reload(); await W();
    await c.setOffline(true); await p.goto(U+'#/chant/10-chant-de-la-promesse'); await p.reload(); await p.waitForTimeout(600);
    assert.equal(await p.textContent('.shead h1'),'Chant de la promesse','hors connexion');
    await c.setOffline(false);
    assert.deepEqual(errs,[],n); console.log(n,'OK'); await c.close();
  }
  await b.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
