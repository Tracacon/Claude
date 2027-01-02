import {beforeAll,expect,it} from "vitest";
import {createDb,uid} from "./helpers";
import {readFileSync} from "node:fs";
let t:Awaited<ReturnType<typeof createDb>>;
const admin=uid(99001), dealer=uid(99002), other=uid(99003), cat=uid(99004), visitor=uid(99005);
const event=uid(99101), event2=uid(99102);
const path1=event+"/"+uid(99201)+".jpg",path2=event+"/"+uid(99202)+".jpg",otherPath=event2+"/"+uid(99203)+".jpg";
let item:string;
const rpc=async<T=unknown>(who:string|null,sql:string,args:unknown[]=[]) =>
 (await t.as<{r:T}>(who,`select public.${sql} as r`,args)).rows[0].r;
const upload=(who:string,path:string)=>t.as(who,"insert into storage.objects(bucket_id,name) values('catering-photos',$1)",[path]);
const read=(who:string|null,path:string)=>t.as(who,"select name from storage.objects where bucket_id='catering-photos' and name=$1",[path]);
const edit=(who:string,id:string|null,action:string,path:string|null,desc="Echte Beschreibung",ev=event,newId:string|null=id?null:crypto.randomUUID())=>
 rpc<string>(who,"catering_admin_item_v2($1,$2,'Testprodukt','food',390,true,$3,$4,$5,$6)",[ev,id,desc,action,path,newId]);
beforeAll(async()=>{
 t=await createDb();
 for(const [id,n] of [[admin,"BossPhoto"],[dealer,"DealerPhoto"],[other,"OtherPhoto"],[cat,"CatPhoto"],[visitor,"VisitorPhoto"]])await t.member(id,n);
 await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
 await t.db.query("update public.profiles set role='team' where id=$1",[cat]);
 for(const [id,n] of [[event,99101],[event2,99102]])await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,$2,'Testmesse',now()-interval '1 hour',now()+interval '5 hours',true)",[id,n]);
 await t.db.query("insert into public.dealer_approvals(user_id,event_id,name,status,source) values ($1,$2,'Dealer','approved','booking'),($3,$4,'Other','approved','booking')",[dealer,event,other,event2]);
 await rpc(admin,"catering_admin_staff($1,$2,true)",[event,cat]);
});

it("admin setup loads approved dealers directly and keeps photo capability after the catch-up script",async()=>{
 const opts=await rpc<{dealers:{id:string;name:string;stands:number[]}[]}>(admin,"catering_admin_get($1)",[event]);
 expect(opts.dealers).toEqual([{id:dealer,name:"Dealer",stands:[]}]);
 await expect(rpc(dealer,"catering_admin_get($1)",[event])).rejects.toThrow(/forbidden/);
 // Reproduce re-running the base function from the published combined SQL, without activating the real NYCS.
 const catchup=readFileSync("supabase/nachholen/nycs-messebetrieb-komplett.sql","utf8");
 const definition=catchup.match(/create or replace function public\.catering_get\([\s\S]*?end;\$\$;/i)?.[0];
 expect(definition).toBeTruthy();
 await t.db.exec(definition!);
 expect(await rpc(admin,"catering_get($1,true)",[event])).toMatchObject({photo_supported:true,menu:[]});
 // Restore the exact production migration after probing the catch-up definition.
 await t.db.exec(readFileSync("supabase/migrations/20270102095742_catering_restore_product_photos_and_dealer_approval.sql","utf8"));
});

it("private JPEG storage, only admins can upload scoped objects",async()=>{
 expect((await t.db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='catering-photos'")).rows[0]).toEqual({public:false,file_size_limit:524288,allowed_mime_types:["image/jpeg"]});
 await expect(upload(dealer,path1)).rejects.toThrow(/row-level security/);
 await expect(upload(cat,path1)).rejects.toThrow(/row-level security/);
 await expect(upload(admin,event+"/../foo.jpg")).rejects.toThrow(/row-level security/);
 await upload(admin,path1);await upload(admin,path2);await upload(admin,otherPath);
 expect((await read(dealer,path1)).rows).toEqual([]);
});
it("admin creates real product metadata with a private event photo; wrong event or missing photo denied",async()=>{
 await expect(edit(dealer,null,"replace",path1)).rejects.toThrow(/forbidden/);
 await expect(edit(admin,null,"replace",otherPath)).rejects.toThrow(/invalid_photo/);
 await expect(edit(admin,null,"replace",event+"/"+uid(99300)+".jpg")).rejects.toThrow(/invalid_photo/);
 await expect(edit(admin,null,"keep",null,"x".repeat(301))).rejects.toThrow(/invalid_description/);
 item=await edit(admin,null,"replace",path1);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({photo_supported:true,menu:[{id:item,description:"Echte Beschreibung",photo_path:path1,price_cents:390}]});
 expect(await rpc(dealer,"catering_photo_path($1,$2)",[event,item])).toBe(path1);
 expect((await read(dealer,path1)).rows).toEqual([{name:path1}]);
 expect((await read(cat,path1)).rows).toEqual([{name:path1}]);
 expect((await read(other,path1)).rows).toEqual([]);
 expect((await read(visitor,path1)).rows).toEqual([]);
 await expect(rpc(other,"catering_photo_path($1,$2)",[event,item])).rejects.toThrow(/forbidden/);
 await expect(rpc(null,"catering_photo_path($1,$2)",[event,item])).rejects.toThrow(/permission denied/);
 expect(await rpc(other,"catering_photo_path($1,$2)",[event2,item])).toBeNull();
});
it("text-only edits, including legacy clients, retain photo; referenced object cannot be deleted",async()=>{
 expect(await edit(admin,item,"keep",null,"Neue Beschreibung")).toBe(item);
 await rpc(admin,"catering_admin_item($1,$2,'Aktueller Name','food',420,true)",[event,item]);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({menu:[{photo_path:path1,price_cents:420,description:"Neue Beschreibung"}]});
 await t.as(admin,"delete from storage.objects where bucket_id='catering-photos' and name=$1",[path1]);
 expect((await read(dealer,path1)).rows).toEqual([{name:path1}]);
});
it("replacement and removal immediately revoke old dealer access; cannot remove another event's menu",async()=>{
 await expect(edit(admin,item,"remove",null,"",event2)).rejects.toThrow(/invalid_item/);
 expect(await edit(admin,item,"replace",path2)).toBe(item);
 expect((await read(dealer,path1)).rows).toEqual([]);
 expect((await read(dealer,path2)).rows).toEqual([{name:path2}]);
 await t.as(admin,"delete from storage.objects where bucket_id='catering-photos' and name=$1",[path1]);
 expect((await read(admin,path1)).rows).toEqual([]);
 expect(await edit(admin,item,"remove",null)).toBe(item);
 expect((await read(dealer,path2)).rows).toEqual([]);
 expect(await rpc(dealer,"catering_photo_path($1,$2)",[event,item])).toBeNull();
 await t.db.exec(readFileSync("supabase/migrations/20270101110000_catering_product_photos.sql","utf8"));
});
it("unavailable products cannot be ordered again; Cat still sees original order name, price and quantity",async()=>{
 await rpc(admin,"catering_admin_stands($1,$2,'{12}')",[event,dealer]);
 await rpc(admin,"catering_admin_config($1,true,10)",[event]);
 const payload=JSON.stringify([{id:item,qty:2,price_cents:390}]);
 const key=crypto.randomUUID();
 const id=await rpc(dealer,"catering_request($1,12,$2,$3)",[event,key,payload]);
 expect(await rpc(dealer,"catering_request($1,12,$2,$3)",[event,key,payload])).toBe(id);
 await rpc(admin,"catering_admin_item($1,$2,'Umbenannt','food',500,false)",[event,item]);
 await expect(rpc(dealer,"catering_request($1,12,$2,$3)",[event,crypto.randomUUID(),payload])).rejects.toThrow(/menu_changed/);
 expect(await rpc(cat,"catering_get($1,true)",[event])).toMatchObject({orders:[{id,total_cents:780,items:[{name:"Testprodukt",qty:2,price_cents:390}]}]});
});

it("lost create response retry uses the same product UUID, never creates a duplicate or writes across events",async()=>{
 const stableId=crypto.randomUUID();
 expect(await edit(admin,null,"keep",null,"Erste Eingabe",event,stableId)).toBe(stableId);
 expect(await edit(admin,null,"keep",null,"Korrektur",event,stableId)).toBe(stableId);
 expect((await t.db.query("select count(*)::int as n from public.catering_menu where id=$1",[stableId])).rows).toEqual([{n:1}]);
 expect((await t.db.query("select description from public.catering_menu where id=$1",[stableId])).rows).toEqual([{description:"Korrektur"}]);
 await expect(edit(admin,null,"keep",null,"Fremde Messe",event2,stableId)).rejects.toThrow(/invalid_item/);
 expect((await t.db.query("select event_id from public.catering_menu where id=$1",[stableId])).rows).toEqual([{event_id:event}]);
});
