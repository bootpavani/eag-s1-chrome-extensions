// Usage: node capture.js <output-folder>
const path=require('path');
const {chromium}=require('playwright');
const ext=path.resolve(__dirname,'../../play-break-buddy'), out=path.resolve(process.argv[2]||'cap');
require('fs').mkdirSync(out,{recursive:true});
const SITE=`<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:Poppins,system-ui,sans-serif;background:#f5f3ff;color:#1e1b4b}
header{background:#6d28d9;color:#fff;padding:18px 40px;display:flex;align-items:center;justify-content:space-between}
header b{font-size:26px} nav span{margin-left:24px;opacity:.9}
.hero{padding:28px 40px 6px} .hero h2{margin:0;font-size:28px} .hero p{margin:6px 0 0;color:#6b7280}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;padding:20px 40px}
.c{border-radius:18px;height:200px;display:flex;flex-direction:column;justify-content:flex-end;padding:16px;color:#fff;font-weight:600;font-size:18px;box-shadow:0 6px 20px rgba(0,0,0,.08)}
.c i{font-style:normal;font-size:64px;flex:1;display:flex;align-items:center;justify-content:center}
</style></head><body><header><b>🎮 Fun Games Hub</b><nav><span>Games</span><span>Puzzles</span><span>Videos</span></nav></header>
<div class="hero"><h2>Keep playing!</h2><p>Over 500 free games to play right now</p></div>
<div class="grid">
<div class="c" style="background:#f97316"><i>🚀</i>Space Racer</div><div class="c" style="background:#0ea5e9"><i>🐠</i>Ocean Match</div>
<div class="c" style="background:#22c55e"><i>🧩</i>Puzzle Land</div><div class="c" style="background:#ec4899"><i>🦄</i>Unicorn Run</div>
<div class="c" style="background:#eab308"><i>🏎️</i>Kart Rush</div><div class="c" style="background:#8b5cf6"><i>🧙</i>Magic Quest</div>
<div class="c" style="background:#14b8a6"><i>🐸</i>Frog Jump</div><div class="c" style="background:#ef4444"><i>🎯</i>Target Pro</div>
</div></body></html>`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ctx=await chromium.launchPersistentContext('',{headless:true,channel:'chromium',viewport:{width:1280,height:720},deviceScaleFactor:1.5,
   args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]});
 let [sw]=ctx.serviceWorkers(); if(!sw) sw=await ctx.waitForEvent('serviceworker');
 const id=sw.url().split('/')[2];
 await ctx.route('https://fungames.example/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:SITE}));
 const setState=(p)=>sw.evaluate(async(p)=>{const d=await chrome.storage.local.get(['state','settings']);await chrome.storage.local.set({state:{...(d.state||{}),...p.state},settings:{...(d.settings||{}),...p.settings}});},p);
 await setState({state:{usedSec:18*60,today:new Date().toLocaleDateString('en-CA')},settings:{}});
 const page=await ctx.pages()[0]||await ctx.newPage();
 await page.goto('https://fungames.example/'); await sleep(800);
 const shot=(n)=>page.screenshot({path:`${out}/${n}.jpg`,type:'jpeg',quality:92});
 const pop=await ctx.newPage(); await pop.setViewportSize({width:320,height:300});
 const popShot=async(n)=>{await pop.goto(`chrome-extension://${id}/popup.html`);await sleep(400);await pop.screenshot({path:`${out}/${n}.png`,fullPage:true});};
 const popOpen=async(n)=>{await pop.evaluate(()=>{document.getElementById('grown').open=true});await pop.fill('#pin','1234');await pop.click('#unlock');await sleep(300);await pop.screenshot({path:`${out}/${n}.png`,fullPage:true});};
 await page.bringToFront(); await shot('site');
 await popShot('pop_idle');
 await pop.evaluate(()=>new Promise(r=>chrome.runtime.sendMessage({type:'startBreak'},r)));
 await page.bringToFront(); await sleep(1200);
 for(let i=0;i<7;i++){await shot('break_'+i); await sleep(1000-60);}
 await popShot('pop_break'); await page.bringToFront();
 await setState({state:{breakUntil:Date.now()-1000},settings:{}}); await sleep(1500);
 await shot('checkin');
 await page.mouse.click(506,546); await sleep(200); await shot('checkin_friend');
 await page.mouse.move(579,370); await sleep(150); await shot('checkin_hover');
 await page.mouse.click(579,370); await sleep(400); await shot('reward');
 await sleep(2600); await shot('site_after');
 await popShot('pop_stars');
 await setState({state:{},settings:{profile:'little'}});
 await pop.evaluate(()=>new Promise(r=>chrome.runtime.sendMessage({type:'startBreak'},r)));
 await page.bringToFront(); await sleep(1200);
 for(let i=0;i<4;i++){await shot('little_'+i); await sleep(940);}
 await page.mouse.click(640,535); await sleep(200);
 await page.keyboard.type('1234'); await sleep(200); await shot('little_pin');
 await page.keyboard.press('Enter'); await sleep(800); await shot('site_end');
 await popShot('pop_little'); await popOpen('pop_settings');
 await ctx.close();
})().catch(e=>{console.error(e);process.exit(1)});
