/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE || "miniflare");
const {build}=require("esbuild");
const {chromium}=require("playwright");

(async()=>{
  const root=path.resolve(__dirname,"../..");
  const directory=path.join(root,"public/rundgang-das-k");
  const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".webp":"image/webp"};
  const assets={};
  for(const name of fs.readdirSync(directory,{recursive:true})){
    const mime=types[path.extname(name)];
    if(mime)assets["/rundgang-das-k/"+name]={mime,payload:fs.readFileSync(path.join(directory,name)).toString("base64")};
  }
  const built=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],
    define:{TOUR_FIXTURE_ASSETS:JSON.stringify(assets)},write:false});
  const settings={https:true,modules:true,script:built.outputFiles[0].text,compatibilityDate:"2026-07-30",
    durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},
    bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}};
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))(settings));
  let browser;
  try{
    const origin=(await mf.ready).origin;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:["--no-sandbox","--ignore-certificate-errors"]});
    for(const forcePng of [false,true]){
      const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:840}});
      await context.addCookies([{name:"tour-fixture",value:"dealer",url:origin}]);
      if(forcePng) await context.addInitScript(()=>{
        const encode=HTMLCanvasElement.prototype.toDataURL;
        HTMLCanvasElement.prototype.toDataURL=function(type,...args){
          return encode.call(this,type==="image/webp"?"image/png":type,...args);
        };
      });
      const page=await context.newPage();
      const art=await page.evaluate(()=>{
        const cv=document.createElement("canvas");cv.width=420;cv.height=420;
        const g=cv.getContext("2d");g.fillStyle="#00ff00";g.fillRect(0,0,420,420);
        const im=g.getImageData(40,20,340,380);let seed=6571;
        for(let i=0;i<im.data.length;i+=4){
          seed=(Math.imul(seed,1664525)+1013904223)|0;
          im.data[i]=140+(seed>>>25);im.data[i+1]=seed>>>27;im.data[i+2]=(seed>>>16)&255;
        }
        g.putImageData(im,40,20);
        return cv.toDataURL("image/png").split(",")[1];
      });
      await page.route(url=>url.pathname==="/rundgang-das-k/index.html",async route=>{
        const response=await route.fetch();
        await route.fulfill({response,headers:{...response.headers(),
          "content-security-policy":"default-src 'self'; connect-src 'self' wss:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'" }});
      });
      let receivedJpeg=false,decoderLoaded=false;
      page.on("response",response=>{
        if(new URL(response.url()).pathname.endsWith("/vendor/libheif-1.23.7.js")&&response.ok())decoderLoaded=true;
      });
      await page.route(url=>url.pathname==="/api/rundgang/figur",route=>{
        const request=route.request();
        if(request.method()==="POST"){
          const body=request.postDataBuffer();
          receivedJpeg=request.headers()["content-type"]==="image/jpeg"&&body.length<=350_000&&body[0]===0xff&&body[1]===0xd8;
        }
        return route.fulfill({json:request.method()==="POST"?{image:art}:{enabled:true,artEnabled:true}});
      });
      let writes=0;
      page.on("request",r=>{
        if(new URL(r.url()).pathname==="/api/rundgang/figur-konto"&&r.method()==="POST")writes++;
      });
      await page.goto(origin+"/event/rundgang");
      const game=page.frameLocator("iframe");
      await game.getByRole("button",{name:"Meine Figur"}).click();
      const dialog=game.getByRole("dialog",{name:"Meine Legetrick-Figur"});
      await dialog.getByRole("checkbox",{name:/Ich erlaube die Auswertung/}).check();
      const jpeg=await page.frames()[1].evaluate(()=>{
        const cv=document.createElement("canvas");cv.width=180;cv.height=160;
        cv.getContext("2d").fillRect(0,0,180,160);
        return cv.toDataURL("image/jpeg").split(",")[1];
      });
      await dialog.locator('input[accept^="image/*"]').setInputFiles(forcePng?{
        name:"synthetisch.HEIC",mimeType:"application/octet-stream",
        buffer:fs.readFileSync(path.join(__dirname,"fixtures/synthetic-upload.heic")),
      }:{name:"synthetisch.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
      await dialog.getByText("Neue Figur aus deinem Foto.",{exact:false}).waitFor();
      assert.equal(receivedJpeg,true,"the original HEIC is not sent to the server");
      if(forcePng)assert.equal(decoderLoaded,true,"the browser used the same-origin HEIC decoder");
      assert.equal(writes,0,"preview does not save");
      await dialog.getByRole("button",{name:"Figur übernehmen"}).click();
      assert.equal(writes,0,"saving still requires publication consent");
      await dialog.getByRole("checkbox",{name:/Diese Figur darf/}).check();
      const [save]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==="/api/rundgang/figur-konto"&&r.request().method()==="POST"),
        dialog.getByRole("button",{name:"Figur übernehmen"}).click(),
      ]);
      assert.equal(save.status(),200);
      const {picture}=await save.json();
      const actual=await mf.dispatchFetch(origin+picture);
      assert.equal(actual.headers.get("content-type"),forcePng?"image/png":"image/webp");
      assert.equal(actual.headers.get("x-content-type-options"),"nosniff");
      assert.ok((await actual.arrayBuffer()).byteLength<74_250);
      const decoded=await page.frames()[1].evaluate(async src=>{
        const i=new Image();i.src=src;await i.decode();return [i.naturalWidth,i.naturalHeight];
      },picture);
      assert.ok(decoded[0]>=64&&decoded[1]>=64);
      assert.equal(writes,1);
      console.log("OK",forcePng?"HEIC input → JPEG → PNG fallback":"JPEG input → WebP",decoded.join(" × "));
      await context.close();
    }
  }finally{await browser?.close();await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
