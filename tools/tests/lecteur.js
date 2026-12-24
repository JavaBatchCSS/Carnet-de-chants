// Lecteur, avec un faux YouTube : publicité, son coupé, message perdu, piste refusée. Même prérequis que e2e.js.
const { chromium } = require('playwright'); const assert = require('assert');
const FAUX = `window.F={state:5,muted:true,refus:[],quiet:false,ad:false};
window.YT={PlayerState:{ENDED:0,PLAYING:1,PAUSED:2},Player:function(id,o){var ev=o.events,me=this;F.set=function(s){F.state=s;if(!F.quiet)ev.onStateChange({data:s})};
me.getPlayerState=()=>F.state;me.isMuted=()=>F.muted;me.unMute=()=>{F.muted=false};me.getVolume=()=>100;me.setVolume=()=>{};me.getDuration=()=>100;me.getCurrentTime=()=>1;me.seekTo=()=>{};
me.cueVideoById=v=>{F.id=v;F.set(5)};me.loadVideoById=v=>{F.id=v;if(F.refus.includes(v)){setTimeout(()=>ev.onError({data:150}),50);return}F.set(-1);if(!F.ad)setTimeout(()=>F.set(1),100)};me.playVideo=()=>me.loadVideoById(F.id);me.pauseVideo=()=>F.set(2);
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
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.ad = true; }); await p.click('#p-play'); await p.waitForTimeout(3000); assert(await vue(p), 'publicité visible'); assert((await p.textContent('#toast')).includes('Publicité'));
      const r = await p.evaluate(() => { const v = document.getElementById('video').getBoundingClientRect(), q = document.getElementById('player').getBoundingClientRect(); return v.left >= 0 && v.right <= innerWidth && v.top >= 0 && v.bottom <= q.top + 1; }); assert(r, 'vidéo entière à l écran');
      await p.evaluate(() => F.set(1)); await p.waitForTimeout(800); assert.equal(await vue(p), false, 'rangée après la publicité'); assert.deepEqual(p.errs, []); })(),
    (async () => { const p = await open('82-santiano'); await p.evaluate(() => { F.quiet = true; }); await p.click('#p-play'); await p.waitForTimeout(1200); assert.equal(await label(p), 'Mettre en pause', 'message perdu'); })(),
    (async () => { const p = await open('41-vagabonde'); const v = await p.evaluate(() => { F.refus.push(F.id); return F.id; }); await p.click('#p-play'); await p.waitForTimeout(700); assert.notEqual(await p.evaluate(() => F.id), v, 'piste de secours'); assert.equal(await label(p), 'Mettre en pause'); })(),
  ]);
  console.log('lecteur OK'); await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
