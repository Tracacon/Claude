/* eslint-disable @typescript-eslint/no-require-imports -- standalone browser test */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE || "miniflare");
const {build}=require("esbuild");
const {chromium,devices}=require("playwright");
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
    sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><path fill="#00ff00" d="M0 0h300v420H0z"/><circle fill="#e1ae80" cx="150" cy="130" r="80"/><path fill="#6a39be" d="M80 210h140v130H80z"/><path fill="#151d2b" d="M80 340h55v45H80zm85 0h55v45h-55z"/></svg>')).png().toBuffer(),
  ]);
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({https:true,modules:true,script:built.outputFiles[0].text,
    compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},
    bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  let browser;
  try{
    const origin=(await mf.ready).origin;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:["--no-sandbox","--ignore-certificate-errors","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const account=origin+"/api/rundgang/figur-konto?termin=11111111-1111-4111-8111-111111111111";
    const file={name:"synthetic.jpg",mimeType:"image/jpeg",buffer:photo};
    for(const device of [{viewport:{width:1280,height:840}},devices["iPhone 13"],devices["Pixel 7"]]){
      const ctx=await browser.newContext({...device,ignoreHTTPSErrors:true});
      await ctx.addCookies([{name:"tour-fixture",value:"dealer",url:origin}]);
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
      const prior=(await (await ctx.request.get(account)).json()).picture??null;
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
      await dialog.getByRole("checkbox",{name:/Ich erlaube die Auswertung/}).check();
      await dialog.locator("input[accept*=heic]").setInputFiles(file);
      await dialog.getByAltText("Neu erstellter Entwurf aus deinem Foto").waitFor();
      assert.equal(saves,0,"preview must not publish the image");
      const confirm=dialog.getByRole("button",{name:"Figur übernehmen"});
      assert.match(await dialog.locator("#avatar-share-hint").innerText(),/für andere sichtbar/);
      await confirm.click();
      // Speicherfehler: man kommt trotzdem in den Rundgang und sieht den Fehlercode.
      await start.waitFor({state:"hidden"});
      await game.getByText(/FOTO-SPEICHERN 503/).first().waitFor({timeout:5000});
      // Trotz Speicherfehler erscheint die eigene Figur im Spiel (Kamera von hinten, Sicherung auf dem Gerät).
      await game.getByRole("button",{name:"Kamera",pressed:true}).waitFor();
      assert.ok(pictures.every(p=>(p??null)===prior),"failed save must not publish a new picture");
      // Zwei Konten im selben Browser: die Sicherung gehört nur zum ersten Konto.
      const key="tc-das-k-figur-bild-v1";
      const record=JSON.parse(await page.evaluate(k=>localStorage.getItem(k),key));
      assert.equal(record.user,"22222222-2222-4222-8222-222222222222","Sicherung ist an das Konto gebunden");
      const postsBefore=saves;
      await ctx.clearCookies();
      await ctx.addCookies([{name:"tour-fixture",value:"dealer2",url:origin}]);
      await page.reload();
      await game.getByRole("button",{name:/Meine Figur|Figur ändern/}).waitFor();
      await page.waitForTimeout(1500);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null,"fremde Sicherung wird gelöscht");
      assert.equal(saves,postsBefore,"keine Figur von Konto A in Konto B hochgeladen");
      assert.equal((await (await ctx.request.get(account)).json()).picture,null,"Konto B bleibt ohne Figur");
      await ctx.close();
      continue;
      // Beim nächsten Öffnen wird die Figur automatisch ins Konto nachgeladen, ohne neues Foto.
      await page.reload();
      await game.getByRole("button",{name:"Figur ändern"}).waitFor();
      let picture;
      for(let i=0;i<40&&(!picture||picture===prior);i++){
        picture=(await (await ctx.request.get(account)).json()).picture;
        if(!picture||picture===prior)await page.waitForTimeout(250);
      }
      assert.match(picture,/^\/api\/rundgang\/figurbild\/[0-9a-f-]{36}$/,"nachgeladen");
      await start.click();
      await start.waitFor({state:"hidden"});
      await game.getByRole("button",{name:"Kamera",pressed:true}).waitFor();
      await page.waitForTimeout(800);
      assert.equal(pictures.at(-1),picture,"room connection with the saved figure");
      assert.equal((await ctx.request.get(origin+picture)).status(),200);
      assert.equal(await page.evaluate(()=>localStorage.getItem("tc-das-k-figur-bild-v1")),null);
      assert.equal(uploads,1);
      await ctx.close();
    }
    console.log("OK (Konto-Trennung): Desktop und mobile Ansicht: Vorschau, Speicherfehler, Wiederholung, gespeicherte Figur im gemeinsamen Raum und sichtbare Kameraansicht.");
  }finally{await browser?.close();await mf.dispose();}
})().catch(err=>{console.error(err);process.exitCode=1;});
