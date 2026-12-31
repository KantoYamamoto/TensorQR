import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const base = process.env.LOCAL_URL || "http://127.0.0.1:8080/";
const url = new URL("research.html",base).href;
for (const engine of [chromium,webkit]) {
  const browser = await engine.launch(engine===chromium?{channel:"chrome"}:{});
  try {
    const page = await browser.newPage({viewport:{width:1260,height:960}});
    const errors = [];
    page.on("pageerror", e=>{errors.push(e.message); console.error(e.message);});
    page.on("console", m=>{if(m.type()==="error") console.error(m.text().slice(0,180));});
    page.setDefaultTimeout(10000);
    const waitText = (selector,value)=>page.waitForFunction(([k,v])=>document.querySelector(k)?.textContent.includes(v),[selector,value]);
    const shot = async name=>{
      if(process.env.SNAPSHOTS) await page.screenshot({path:".work/research-"+engine.name()+"-"+name+".png"});
    };
    await page.goto(url);
    await waitText("#answer","Banana");
    await waitText("#accuracy","88.67%");
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    await page.context().setOffline(true);
    await shot("home");
    const noOverflow = async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const download = async id=>{
      const [dl]=await Promise.all([page.waitForEvent("download"),page.click(id)]);
      return readFileSync(await dl.path());
    };
    const banana = await download("#download");
    assert.equal((await download("#csv")).toString().trim().split("\n").length,238);
    await page.click("#zoom"); await page.click("#enlarged button");
    await page.click("#next"); await waitText("#size","V18-M");
    await page.click("#previous"); await waitText("#size","V19-M");
    await page.click('[data-target="mug"]'); await waitText("#accuracy","80.86%");
    const mug = await download("#download");
    await page.click("#samples button:nth-child(3)");
    await waitText("#answer","Mug");
    await page.click('[data-target="hotdog"]'); await waitText("#accuracy","89.75%");
    await page.click('[data-target="food"]'); await waitText("#accuracy","77.86%");
    const food = await download("#download");
    await waitText("#classifier","493 chars");
    await page.click("#samples button:nth-child(7)");
    await waitText("#answer","Curry");
    await page.goto(url+"#banana/compact/20");
    await waitText("#note","size and predictions stayed the same");
    await page.goto(url+"#mug/compact/11");
    await waitText("#note","shorter encoding");
    await page.goto(url+"#hotdog/refit/20");
    await waitText("#note","Final fit · V1 uses 32 × 32 px");
    await page.goto(url+"#hotdog/fine/20");
    await waitText("#note","First fit · V1 uses 32 × 32 px");
    await page.goto(url+"#mug/revised/5");
    await waitText("#size","V16-M");
    for(const width of [320,375,390,431,481,600,768,1280]){
      await page.setViewportSize({width,height:850});
      await noOverflow();
      assert.ok(await page.locator("header .brand").evaluate(brand => brand.scrollWidth <= brand.clientWidth),
        "Logo must fit beside the navigation at " + width + " px");
      if(width===375) { await page.evaluate(()=>window.scrollTo(0,0));await shot("mobile"); }
    }
    for(const [buffer,label] of [[food,"Food & drink"],[banana,"Banana"],[mug,"Mug"]]){
      const [fc] = await Promise.all([page.waitForEvent("filechooser"),page.click("#scan")]);
      await fc.setFiles({name:"test.png",mimeType:"image/png",buffer});
      await waitText("#classifier","Scanned QR · "+label);
      const size = (await page.innerText("#size")).split(" · ").at(-1);
      assert.ok((await page.innerText("#classifier")).endsWith(size));
      assert.equal(await page.innerText("#warning"),"");
    }
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,"mediaDevices",{value:{async getUserMedia(){
        const canvas=document.createElement("canvas");canvas.width=canvas.height=640;
        const ctx=canvas.getContext("2d");
        window.frame=async src=>{
          const img=new Image();img.src=src;await img.decode();
          clearInterval(window.timer);
          window.timer=setInterval(()=>ctx.drawImage(img,0,0,640,640),90);
        };
        window.videoFeed=canvas.captureStream(7);
        return window.videoFeed;
      }}});
    });
    await page.reload();
    await page.click("#camera");
    await page.waitForFunction(()=>window.frame);
    const frame=buf=>page.evaluate(b=>window.frame("data:image/png;base64,"+b),buf.toString("base64"));
    await frame(banana); await waitText("#classifier","Scanned QR · Banana");
    await frame(readFileSync("docs/research/banana.png")); await waitText("#answer","Banana");
    await frame(mug); await waitText("#classifier","Scanned QR · Mug");
    await frame(food); await waitText("#classifier","Scanned QR · Food & drink");
    await page.click("#camera");
    assert.equal(await page.evaluate(()=>window.videoFeed.getTracks()[0].readyState),"ended");
    await page.goto(new URL("playground.html",base).href);
    await page.click('header a[href="research.html"]');
    await waitText("#accuracy","88.67%");
    assert.deepEqual(errors,[]);
    console.log(engine.name(),"Research · offline reload, graph, QR, CSV, samples, simulated camera OK");
  } finally {await browser.close();}
}
