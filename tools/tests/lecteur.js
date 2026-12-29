// Lecteur, avec un faux YouTube : publicité, son coupé, message perdu, piste refusée. Même prérequis que e2e.js.
const { chromium } = require('playwright'); const assert = require('assert');
const FAUX = `window.F={state:5,muted:true,refus:[],quiet:false,ad:false};
window.YT={PlayerState:{ENDED:0,PLAYING:1,PAUSED:2},Player:function(id,o){var ev=o.events,me=this;F.set=function(s){F.state=s;if(!F.quiet)ev.onStateChange({data:s})};
me.getPlayerState=()=>F.state;me.isMuted=()=>F.muted;me.unMute=()=>{F.muted=false};me.getVolume=()=>100;me.setVolume=()=>{};me.getDuration=()=>100;me.getCurrentTime=()=>1;me.seekTo=()=>{};
me.cueVideoById=v=>{F.id=v;F.set(-1);F.cue=true;setTimeout(()=>{F.cue=false;F.set(5)},F.lent||0)};me.loadVideoById=v=>{F.id=v;if(F.rate){F.rate--;setTimeout(()=>ev.onError({data:5}),20);return}if(F.refus.includes(v)){setTimeout(()=>ev.onError({data:150}),50);return}F.set(-1);if(!F.ad)setTimeout(()=>F.set(1),100)};me.playVideo=()=>{if(F.cue){ev.onError({data:5});return}me.loadVideoById(F.id)};me.pauseVideo=()=>F.set(2);me.stopVideo=()=>{F.arret=true;F.set(5)};
setTimeout(()=>ev.onReady(),50)}};window.onYouTubeIframeAPIReady();`;
(async () => {
  const b = await chromium.launch(); const U = 'http://localhost:8765/';
  const open = async (h) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    await p.route(/youtube|ytimg/, (r) => /iframe_api/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', body: FAUX }) : r.abort());
    await p.goto(U + '#/chant/' + h); await p.waitForFunction(() => window.F && F.id); return p; };
  const label = (p) => p.getAttribute('#p-play', 'aria-label'), vue = (p) => p.evaluate(() => document.getElementById('video').classList.contains('on'));
  await Promise.all([
    (async () => { const p = await open('82-santiano'); await p.click('#p-play'); await p.waitForTimeout(400); assert.equal(await label(p), 'Mettre en pause'); assert.equal(await p.evaluate(() => F.muted), false, 'son rétabli');
      await p.waitForTimeout(2600); assert.equal(await vue(p), false, 'vidéo cachée en lecture'); await p.click('#p-play'); await p.waitForTimeout(3000); assert.equal(await vue(p), false, 'pause : rien ne s ouvre'); assert.deepEqual(p.errs, []); })(),
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.ad = true; }); await p.click('#p-play'); await p.waitForTimeout(3000); assert.equal(await vue(p), false, 'publicité jamais affichée'); assert((await p.textContent('#toast')).includes('publicité')); assert.equal(await p.getAttribute('#p-play','aria-busy'),'true','roue');
      await p.click('#p-play'); await p.waitForTimeout(100); await p.click('#p-play'); await p.waitForTimeout(700); assert(await p.evaluate(() => F.arret), 'on peut arrêter la publicité'); assert.equal(await p.getAttribute('#p-play','aria-busy'),'false');
      await p.evaluate(() => { F.ad = false; }); await p.click('#p-play'); await p.waitForTimeout(700); assert.equal(await label(p), 'Mettre en pause', 'relance'); assert.equal(await vue(p), false); assert.deepEqual(p.errs, []); })(),
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.quiet = true; }); await p.click('#p-play'); await p.waitForTimeout(1200); assert.equal(await label(p), 'Mettre en pause', 'message perdu'); })(),
    (async () => { const p = await open('41-vagabonde'); const v = await p.evaluate(() => { F.refus.push(F.id); return F.id; }); await p.click('#p-play'); await p.waitForTimeout(700); assert.notEqual(await p.evaluate(() => F.id), v, 'piste de secours'); assert.equal(await label(p), 'Mettre en pause'); })(),
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.lent = 600; location.hash = '#/chant/10-chant-de-la-promesse'; }); await p.waitForTimeout(150); await p.click('#p-play'); await p.waitForTimeout(1100); assert.equal(await label(p), 'Mettre en pause', 'appui pendant la préparation'); })(),
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.rate = 2; }); await p.click('#p-play'); await p.waitForTimeout(1500); assert.equal(await label(p), 'Mettre en pause', 'erreur passagère'); })(),
    (async () => { // un chant qui a un MP3 le joue sans passer par YouTube ; annexe « 143 bis »
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      const n = 8000 * 3, wav = Buffer.alloc(44 + n); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(n, 40); wav.fill(128, 44);
      await p.route(/youtube|ytimg/, (r) => /iframe_api/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', body: FAUX }) : r.abort());
      await p.route(/data\/audio\/essai\.mp3/, (r) => r.fulfill({ contentType: 'audio/wav', body: wav }));
      await p.route(/carnet-data\.js/, async (r) => { const x = await r.fetch(); r.fulfill({ response: x, body: await x.text() + `;(function(){var S=CARNET.songs,i=S.findLastIndex(function(s){return s.base<=143});S.splice(i+1,0,{id:'143-bis-essai',page:'143 bis',base:143,annexe:true,title:'Essai',section:S[i].section,html:'<div class="cols"><div class="verse nonum">La la</div></div>',text:'La la',mp3:'data/audio/essai.mp3'})})()` }); });
      await p.goto(U + '#/chants'); await p.fill('#q', '143 bis'); assert.equal(await p.textContent('#list .row b'), 'Essai'); await p.press('#q', 'Enter'); await p.waitForTimeout(300);
      assert((await p.textContent('.shead p')).includes('Page 143 bis')); await p.click('#p-play'); await p.waitForTimeout(700); assert.equal(await label(p), 'Mettre en pause', 'mp3 en lecture'); assert(await p.isHidden('#p-yt'));
      await p.waitForTimeout(700); assert.notEqual(await p.textContent('#p-dur'), '–:––', 'durée'); await p.click('#p-play'); await p.waitForTimeout(300); assert((await label(p)).startsWith('Écouter'), 'mp3 en pause');
      await p.evaluate(() => { location.hash = '#/chant/82-santiano'; }); await p.waitForTimeout(400); await p.click('#p-play'); await p.waitForTimeout(500); assert.equal(await label(p), 'Mettre en pause', 'retour à YouTube'); assert.equal(await p.evaluate(() => F.state), 1);
      await p.evaluate(() => { location.hash = '#/carnet/143-bis-essai'; }); await p.waitForTimeout(300); assert((await p.textContent('.page')).includes('ajouté après l’impression')); assert.deepEqual(errs, []); })(),
  ]);
  console.log('lecteur OK'); await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
