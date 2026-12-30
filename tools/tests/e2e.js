// Essai de bout en bout. Prérequis : npm i -g playwright ; puis, à la racine : python3 -m http.server 8765 &  node tools/tests/e2e.js
const { chromium } = require('playwright'); const assert=require('assert');
(async () => {
  const b = await chromium.launch(); 
  await Promise.all([['pc',{width:1366,height:800}],['tel',{width:390,height:844}],['mini',{width:320,height:568}]].map(async ([n,v]) => {
    const c = await b.newContext({viewport:v, permissions:['clipboard-read','clipboard-write']}); const p = await c.newPage();
    const errs=[]; p.on('pageerror',e=>errs.push(e.message));
    await p.route(/youtube|ytimg|googlevideo|fonts\./, r=>r.abort());
    const U='http://localhost:8765/'; const W=()=>p.waitForTimeout(250);
    await p.goto(U); await W(); assert.equal(await p.locator('.door').count(),0,'pas de page d accueil'); assert(await p.locator('#list .row').count()>200,'on arrive sur la liste');
    // carnet papier : même interface, la page imprimée à la place du texte
    const h1=()=>p.textContent('.shead h1'), hash=()=>p.evaluate(()=>location.hash), tient=()=>p.evaluate(()=>document.querySelector('.sheet').getBoundingClientRect().bottom-document.querySelector('.view').getBoundingClientRect().bottom);
    const image=()=>p.waitForFunction(()=>{const i=document.querySelector('.sheet img');return i&&i.complete&&i.naturalWidth>0&&i.style.width});
    await p.goto(U+'#/carnet'); await W(); assert.equal(await p.locator('#list .row').count(),254,'liste du carnet papier'); if (n==='pc') await image();
    await p.fill('#q','82'); await p.press('#q','Enter'); await W(); await image(); assert.equal(await hash(),'#/carnet/82-santiano'); assert.equal(await h1(),'Santiano');
    assert((await p.getAttribute('.sheet img','src')).endsWith('/84.webp'),'bonne page'); assert(await tient()<=1,'la page tient à l écran '+await tient()); assert(await p.isVisible('#p-play'),'lecteur aussi dans le carnet papier');
    const large=()=>p.evaluate(()=>document.querySelector('.sheet img').offsetWidth); const l0=await large(); await p.click('.sheet'); assert(await large()>l0*1.9,'agrandir'); await p.click('.sheet'); assert.equal(await large(),l0,'réduire');
    await p.goto(U+'#/carnet/84'); await W(); assert.equal(await h1(),'Santiano','ancienne adresse du carnet papier');
    await p.goto(U+'#/carnet/230-un-gai-luron-des-flandres'); await W(); assert.equal(await p.locator('.mates .chip').count(),3,'trois canons sur la page'); await p.click('.mates .chip >> nth=2'); await W(); assert.equal(await h1(),'J’entends les cornemuses');
    await p.keyboard.press('ArrowRight'); await W(); assert.equal(await h1(),'Table alphabétique','tourner la page saute à la page suivante'); await p.keyboard.press('ArrowLeft'); await W(); assert.equal(await h1(),'Le cheval de Thomas');
    if (n!=='pc') { await p.click('.shead [data-act=search]'); await W(); await p.keyboard.type('santiano'); await p.click('#list .row'); await W(); assert.equal(await hash(),'#/carnet/82-santiano','recherche depuis le carnet'); }
    await p.goto(U+'#/chant/230-canons-de-veillee'); await W(); assert.equal(await h1(),'Le cheval de Thomas','ancienne adresse de la page 230');
    await p.goto(U+'#/chants'); await W();
    assert(await p.evaluate(()=>{const a=document.querySelector('.searchbox').getBoundingClientRect(),b=document.querySelector('#list').getBoundingClientRect();return a.bottom<=b.top&&b.top-a.bottom<80&&Math.abs(a.left-b.left)<30}),'recherche juste au-dessus de la liste');
    for (const [faute,titre] of [['santianno','Santiano'],['kergarioux','Kergariou'],['oh ma troupe','Ô ma troupe'],['le danae','La Danaé'],['cavalcde','La Cavalcade'],['youkaidi','Youkaïdi'],['lanksenets','Les Lansquenets'],['silvestric','Silvestrick'],['aurevoir camarade','Au revoir camarade'],['edelweis','L\'Edelweiss']]) { await p.fill('#q',faute); assert.equal(await p.textContent('#list .row b'),titre,'faute de frappe : '+faute); }
    await p.fill('#q','zzzzzz'); assert.equal(await p.locator('#list .row').count(),0); await p.click('#q-clear'); assert.equal(await p.locator('#list .row').count(),231,'effacer');
    await p.fill('#q','promesse'); assert((await p.textContent('#list .row b')).includes('promesse'),'recherche titre');
    await p.fill('#q','fameux trois mats'); assert((await p.textContent('#list')).includes('Santiano'),'recherche paroles');
    await p.fill('#q','82'); assert.equal(await p.textContent('#list .row b'),'Santiano');
    await p.press('#q','Enter'); await W(); assert.equal(await p.textContent('.shead h1'),'Santiano');
    assert(await p.isVisible('#player'),'lecteur présent');
    assert.deepEqual(await p.locator('.seg button').allTextContents(),['Partition','Carnet','Fiche'],'commutateurs');
    for (const m of ['carnet','chant']) { await p.click(`[data-mode=${m}]`); await W(); assert.equal(await p.getAttribute(`[data-mode=${m}]`,'aria-selected'),'true',m); 
      const over = await p.evaluate(()=>document.querySelector('.view').scrollWidth - document.querySelector('.view').clientWidth); assert(over<=1,n+' déborde en '+m+' '+over);
    }
    assert.equal(await hash(),'#/chant/82-santiano'); await p.click('[data-mode=fiche]'); await W(); assert.equal(await p.locator('.fiche .curve rect').count(),10,'intensité sur 10'); assert.equal(await p.locator('.fiche .curve circle').count(),2,'montée et descente'); let envoi=null; await p.route(/script\.google\.com/,r=>{envoi=JSON.parse(r.request().postData());r.fulfill({json:{ok:true},headers:{'access-control-allow-origin':'*'}})}); await p.selectOption('[data-avis="1"]','6'); await p.fill('[data-who=prenom]','Robot'); await p.fill('[data-who=nom]','Essai'); for(let i=0;i<60&&!envoi;i++) await p.waitForTimeout(100); assert(envoi&&envoi.nom==='Essai'&&envoi.prenom==='Robot'&&/^[a-f0-9]{32}$/.test(envoi.appareil)&&Object.values(envoi.a)[0][1]===6,'avis envoyé'); assert.equal(await p.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('carnet.avis')))[0][1]),6,'mon avis est gardé'); await p.selectOption('[data-know]','3'); if (n!=='pc') { await p.click('.shead .back'); await W(); } assert.equal(await p.locator('#list .tags .k3').count(),1,'connu par cœur'); await p.fill('#q',''); await p.selectOption('[data-sort=tone]','drole'); const gais=await p.locator('#list .row').count(); assert(gais>20&&gais<150,'filtre gai '+gais); await p.selectOption('[data-sort=tone]',''); if (n!=='pc') { await p.goto(U+'#/chant/82-santiano'); await W(); await p.click('[data-mode=fiche]'); } await p.selectOption('[data-know]','0'); await p.click('[data-mode=chant]'); await W(); assert.equal(await p.locator('.fiche').count(),0,'retour au chant');
    if (n!=='pc') { await p.click('.shead [data-act=search]'); await W(); assert(await p.isVisible('#q'),'bouton recherche'); assert.equal(await p.evaluate(()=>document.activeElement.id),'q'); await p.goto(U+'#/chant/82-santiano'); await W(); }
    for (const id of ['75-au-trente-et-un-du-mois-d-aout','142-le-roy-renaud','228-hymne-a-la-joie']) { await p.goto(U+'#/chant/'+id); await p.click('[data-mode=chant]'); await p.waitForSelector('#score svg'); await W();
      const d=await p.evaluate(()=>{const b=document.getElementById('score').getBoundingClientRect();return Math.max(...[...document.querySelectorAll('#score svg *')].filter(e=>e.getBBox).map(e=>e.getBoundingClientRect().right))-b.right}); assert(d<=0,n+' partition coupée '+id+' '+d); assert(await p.locator('#score .abcjs-lyric').count()>20,'paroles sous les notes '+id); }
    await p.goto(U+'#/chant/82-santiano'); await p.click('[data-mode=chant]'); await W();
    await p.click('[data-act=fav]'); await p.goto(U+'#/favoris'); await W(); assert.equal(await p.locator('#list .row').count(),1,'favoris');
    await p.goto(U+'#/verifier'); await W(); assert.equal(await p.locator('.check').count(),require('../../data/audio-a-confirmer.json').pistes.length,'pistes à confirmer');
    assert(await p.evaluate(()=>{const v=document.querySelector('.view');return v.scrollWidth-v.clientWidth})<=1,'vérification déborde');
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
  }));
  await b.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
