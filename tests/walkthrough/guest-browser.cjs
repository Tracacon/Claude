/* eslint-disable @typescript-eslint/no-require-imports -- standalone browser fixture */
const fs=require("node:fs"),path=require("node:path"),{Miniflare,convertV4MiniflareOptions}=require("miniflare"),{build}=require("esbuild");
(async()=>{
  const root=path.resolve(__dirname,"../.."),assets={};
  const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".webp":"image/webp"};
  for(const file of fs.readdirSync(path.join(root,"public/rundgang-das-k"),{recursive:true})){
    const mime=types[path.extname(file)];if(mime)assets["/rundgang-das-k/"+file]={mime,payload:fs.readFileSync(path.join(root,"public/rundgang-das-k",file)).toString("base64")};
  }
  const built=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:JSON.stringify(assets)},write:false});
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({modules:true,script:built.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  const origin=(await mf.ready).origin;
  const {spawn}=require("node:child_process");
  const child=spawn("python3",[path.join(__dirname,"guest_browser.py"),origin],{stdio:"inherit",env:process.env});
  try{const code=await new Promise((resolve,reject)=>{child.on("exit",resolve);child.on("error",reject);});process.exitCode=code??1;}
  finally{await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
