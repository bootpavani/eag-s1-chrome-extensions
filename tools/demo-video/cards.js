// Usage: node cards.js <output-folder>
const {chromium}=require('playwright');const out=require('path').resolve(process.argv[2]||'cap');
const base=`<meta charset="utf-8"><style>body{margin:0;width:1920px;height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;
background:linear-gradient(160deg,#fde68a,#86efac 55%,#67e8f9);font-family:Poppins,sans-serif;color:#1f2937;text-align:center}
.fox{font-size:220px;line-height:1} h1{font-size:120px;margin:10px 0 0;letter-spacing:-2px} .tag{font-size:44px;color:#374151;margin:10px 0 0}
.chip{margin-top:44px;background:#fff;border-radius:999px;padding:16px 36px;font-size:30px;box-shadow:0 10px 30px rgba(0,0,0,.1)}
.row{display:flex;gap:60px;align-items:center;margin-top:40px} .step{background:#fff;border-radius:40px;width:340px;padding:40px 20px;box-shadow:0 14px 40px rgba(0,0,0,.12)}
.step i{font-style:normal;font-size:120px;display:block} .step b{display:block;font-size:36px;margin-top:10px} .step span{font-size:26px;color:#6b7280}
.arr{font-size:70px;color:#15803d} h2{font-size:76px;margin:0} code{background:#1f2937;color:#fff;border-radius:14px;padding:6px 18px;font-size:32px}
.inst{margin-top:50px;font-size:34px;display:flex;gap:18px;align-items:center;flex-wrap:wrap;justify-content:center}
</style>`;
const cards={
 title:`${base}<div class="fox">🦊</div><h1>Play Break Buddy</h1><div class="tag">A Chrome extension that gets kids off the screen<br>and playing with friends</div><div class="chip">For kids aged 5 to 12 · Built with Chrome Manifest V3</div>`,
 problem:`${base}<h2>Screen time adds up fast</h2><div class="row">
  <div class="step"><i>⏱️</i><b>Count</b><span>Active screen time<br>for each child</span></div><div class="arr">➜</div>
  <div class="step"><i>🦊</i><b>Nudge</b><span>A friendly play break<br>when time is up</span></div><div class="arr">➜</div>
  <div class="step"><i>⚽</i><b>Reward</b><span>Stars for playing,<br>double with friends</span></div></div>`,
 outro:`${base}<div class="fox">🦊</div><h1>Less scrolling.<br>More playing.</h1>
  <div class="inst"><code>chrome://extensions</code><span>→ Developer mode →</span><code>Load unpacked</code></div>
  <div class="chip">Play Break Buddy · Chrome extension</div>`
};
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});
for(const [k,h] of Object.entries(cards)){await p.setContent(h);await p.waitForTimeout(200);await p.screenshot({path:`${out}/card_${k}.jpg`,type:'jpeg',quality:92});}
await b.close();})();
