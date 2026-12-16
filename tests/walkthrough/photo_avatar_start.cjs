/* eslint-disable @typescript-eslint/no-require-imports -- standalone browser test */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE || "miniflare");
const {build}=require("esbuild");
const {chromium,webkit,devices}=require("playwright");
const sharp=require("sharp");

(async()=>{
  const root=path.resolve(__dirname,"../../public/rundgang-das-k");
  const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp"};
  const assets={};
  for(const name of fs.readdirSync(root,{recursive:true})){
    if(name.startsWith("vendor/")||!types[path.extname(name)])continue;
    assets["/rundgang-das-k/"+name]={mime:types[path.extname(name)],payload:fs.readFileSync(path.join(root,name)).toString("base64")};
  }
  const [built,photo,art]=await Promise.all([
    build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],
      define:{TOUR_FIXTURE_ASSETS:JSON.stringify(assets)},write:false}),
    sharp({create:{width:550,height:600,channels:3,background:"#b77a65"}}).jpeg().toBuffer(),
    (async()=>{
      // Realistisch groß wie Nano Banana (1024x1280, Rauschen/Textur), grüner Hintergrund
      const w=1024,h=1280,raw=Buffer.alloc(w*h*3);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=(y*w+x)*3,n=(x*7+y*13+((x*y)%17))%24;
        let c=[0,255,0];
        const dx=x-512,dy=y-380;
        if(dx*dx+dy*dy<260*260)c=[225-n,174-n,128-n];
        else if(x>300&&x<724&&y>640&&y<1000)c=[106+n,57+n,190-n];
        else if(((x>300&&x<500)||(x>524&&x<724))&&y>=1000&&y<1160)c=[21+n,29+n,43+n];
        raw[i]=c[0];raw[i+1]=c[1];raw[i+2]=c[2];
      }
      return sharp(raw,{raw:{width:w,height:h,channels:3}}).png().toBuffer();
    })(),
  ]);
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({https:true,modules:true,script:built.outputFiles[0].text,
    compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},
    bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  let browser,safari;
  try{
    const origin=(await mf.ready).origin;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:["--no-sandbox","--ignore-certificate-errors","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    safari=await webkit.launch();
    const account=origin+"/api/rundgang/figur-konto?termin=11111111-1111-4111-8111-111111111111";
    const file={name:"synthetic.jpg",mimeType:"image/jpeg",buffer:photo};
    for(const device of [{viewport:{width:1280,height:840}},devices["Pixel 7"],{...devices["iPhone 13"],safari:true}]){
      const {safari:useSafari,...contextOptions}=device;
      console.log("Gerät:",contextOptions.userAgent||"Desktop",useSafari?"(WebKit)":"(Chromium)");
      const ctx=await (useSafari?safari:browser).newContext({...contextOptions,ignoreHTTPSErrors:true});
      await ctx.addCookies([{name:"tour-fixture",value:"dealer",url:origin}]);
      const before=(await (await ctx.request.get(account)).json()).picture??null;
      let uploads=0,saves=0,reject=true;
      await ctx.route(url=>url.pathname==="/api/rundgang/figur",route=>{
        if(route.request().method()==="GET")return route.fulfill({json:{artEnabled:true}});
        uploads++;
        return route.fulfill({json:{image:art.toString("base64")}});
      });
      await ctx.route("**/api/rundgang/figur-konto?*",route=>{
        if(route.request().method()==="POST"){
          saves++;
          if(reject){reject=false;return route.fulfill({status:503});}
        }
        return route.continue();
      });
      const page=await ctx.newPage(), pictures=[];
      page.on("websocket",ws=>ws.on("framereceived",({payload})=>{
        const msg=JSON.parse(payload);
        if(msg.type==="hello")pictures.push(msg.picture);
      }));
      await page.goto(origin+"/event");
      await page.getByRole("link",{name:"Messe in 3D erkunden"}).click();
      const game=page.frameLocator("iframe"), dialog=game.getByRole("dialog",{name:"Meine Legetrick-Figur"});
      const start=game.getByRole("button",{name:"Gemeinsam starten"});
      await game.getByRole("button",{name:/Meine Figur|Figur ändern/}).click();
      const dimensions=await dialog.evaluate(el=>{
        const buttons=[...el.querySelectorAll(".avatar-photo-choices button, .avatar-action-buttons button")];
        return {width:el.clientWidth,scrollWidth:el.scrollWidth,heights:buttons.map(b=>b.getBoundingClientRect().height),
          confirmBottom:el.querySelector("#avatar-confirm").getBoundingClientRect().bottom,viewport:innerHeight};
      });
      assert.ok(dimensions.scrollWidth<=dimensions.width+1,"the creator must fit its viewport");
      assert.ok(dimensions.heights.every(height=>height>=44),"all primary actions are touch-sized");
      assert.ok(dimensions.confirmBottom<=dimensions.viewport,"adopt stays in view");
      assert.equal(await dialog.locator("#avatar-manual").evaluate(el=>el.open),false,"manual tools are progressively disclosed");
      const choose=dialog.getByRole("button",{name:"Foto auswählen"});
      assert.equal(await choose.isDisabled(),true,"photo submission starts disabled without consent");
      await dialog.getByRole("checkbox",{name:/Ich erlaube die Auswertung/}).check();
      await dialog.locator(".avatar-photo-choices button:not(:disabled)").first().waitFor();
      assert.equal(await choose.isEnabled(),true,"photo selection is enabled after consent");
      await dialog.locator(".avatar-photo input[type=file]:not([capture])").setInputFiles(file);
      await dialog.getByAltText("Neu erstellter Entwurf aus deinem Foto").waitFor();
      assert.equal(saves,0,"preview must not publish the image");
      await dialog.locator('#avatar-photo-status[data-state="ok"]').waitFor();
      assert.equal(await dialog.evaluate(el=>{
        const status=el.querySelector("#avatar-photo-status").getBoundingClientRect();
        const footer=el.querySelector("#avatar-actions").getBoundingClientRect();
        return status.bottom<=footer.top+1;
      }),true,"the sticky footer must not cover the result status");
      const confirm=dialog.getByRole("button",{name:"Figur übernehmen"});
      assert.match(await dialog.locator("#avatar-share-hint").innerText(),/für andere sichtbar/);
      await confirm.click();
      // Speicherfehler: man kommt trotzdem in den Rundgang und sieht den Fehlercode.
      await start.waitFor({state:"hidden"});
      await game.locator("#toast").getByText(/FOTO-SPEICHERN 503/).waitFor({timeout:5000});
      assert.ok(pictures.every(p=>!p||p===before),"failed save must not publish a picture in the shared room");
      await page.reload();
      await game.getByRole("button",{name:/Meine Figur|Figur ändern/}).click();
      await dialog.getByRole("checkbox",{name:/Ich erlaube die Auswertung/}).check();
      await dialog.locator(".avatar-photo input[type=file]:not([capture])").setInputFiles(file);
      await dialog.getByAltText("Neu erstellter Entwurf aus deinem Foto").waitFor();
      const ack=page.waitForResponse(r=>r.url()===account && r.request().method()==="POST" && r.ok());
      await dialog.getByRole("button",{name:"Figur übernehmen"}).click();
      const {picture}=await (await ack).json();
      assert.match(picture,/^\/api\/rundgang\/figurbild\/[0-9a-f-]{36}$/);
      await dialog.waitFor({state:"hidden"});
      await start.waitFor({state:"hidden"});
      await game.getByRole("button",{name:"Kamera",pressed:true}).waitFor();
      await game.getByText("Du bist Schwaben TCG").waitFor({state:"attached"});
      assert.equal(pictures.at(-1),picture,"room connection with the newly saved figure");
      const saved=await (await ctx.request.get(account)).json();
      assert.equal(saved.picture,picture);
      assert.equal((await ctx.request.get(origin+picture)).status(),200);
      // Reload may retry the existing local draft once before the second deliberate save.
      assert.ok(saves===2||saves===3,"two confirmed clicks and at most one recovery request");
      assert.equal(uploads,2);
      await ctx.close();
    }
    console.log("OK: Desktop und mobile Ansicht: Vorschau, Speicherfehler, Wiederholung, gespeicherte Figur im gemeinsamen Raum und sichtbare Kameraansicht.");
  }finally{await browser?.close();await safari?.close();await mf.dispose();}
})().catch(err=>{console.error(err);process.exitCode=1;});
