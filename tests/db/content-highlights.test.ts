import { beforeAll,describe,expect,it } from "vitest";
import { readFileSync } from "node:fs";
import { createDb,uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana=uid(701),ben=uid(702),cem=uid(703);
const pin=(owner:string,kind:string,target:string,title="")=>t.as<{id:string}>(owner,"select public.save_content_highlight($1,$2,$3) as id",[kind,target,title]);
async function card(title:string,status="collection") {
  return (await t.as<{id:string}>(ana,"select public.create_listing($1::jsonb) as id",[JSON.stringify({title,tcg:"pokemon",kind:"single",condition:"near_mint",offer:"trade",handover_event:true,status,photos:[]})])).rows[0].id;
}
async function post(caption:string,audience:string,num:number) {
  const photo=uid(num);
  await t.as(ana,"insert into storage.objects(bucket_id,name,owner_id) values ('post-photos',$1,$2)",[`${ana}/${photo}.jpg`,ana]);
  return (await t.as<{id:string}>(ana,"select public.create_post($1,$2::uuid[],$3) as id",[caption,[photo],audience])).rows[0].id;
}
async function seen(viewer:string|null) {
  return (await t.as<{kind:string;target_id:string;title:string}>(viewer,"select kind,target_id,title from public.profile_highlights_v2('Ana')")).rows;
}
beforeAll(async()=>{
  t=await createDb();
  await t.member(ana,"Ana");await t.member(ben,"Ben");await t.member(cem,"Cem");
  await t.as(ben,"select public.follow_user($1)",[ana]);
});

describe("Inhalte ans Profil heften",()=>{
  it("verweist auf private Inhalte ohne sie anderen zu zeigen und respektiert spätere Änderungen",async()=>{
    const binder=(await t.as<{id:string}>(ana,"select public.save_binder(null,'Privat','red','private') as id")).rows[0].id;
    const secret=await card("Geheimes Schätzchen");
    await t.as(ana,"select public.set_listing_binder($1,$2,null)",[secret,binder]);
    const publicCard=await card("Glurak");
    const listing=await card("Tauschkarte","active");
    const pub=await post("Mein Fund","public",710);
    const followers=await post("Nur Freunde","followers",711);
    await pin(ana,"listing",secret);await pin(ana,"listing",publicCard);await pin(ana,"listing",listing);await pin(ana,"post",pub);await pin(ana,"post",followers);
    const kinds=(await seen(ana)).map(x=>x.kind);
    expect(kinds).toEqual(["card","card","listing","post","post"]);
    expect((await seen(null)).map(x=>x.target_id)).toEqual([publicCard,listing,pub]);
    expect((await seen(cem)).map(x=>x.target_id)).toEqual([publicCard,listing,pub]);
    expect((await seen(ben)).map(x=>x.target_id)).toEqual([publicCard,listing,pub,followers]);
    await expect(pin(ben,"listing",secret)).rejects.toThrow(/not_found/);
    await expect(pin(ben,"post",pub)).rejects.toThrow(/not_found/);
    await expect(t.as(null,"select public.save_content_highlight('post',$1,'')",[pub])).rejects.toThrow(/permission denied/);
    // Title changes never change the underlying caption or listing.
    const first=(await pin(ana,"post",pub,"Mein Highlight")).rows[0].id;
    const again=(await pin(ana,"post",pub)).rows[0].id;
    expect(first).toBe(again);
    expect((await seen(ana)).find(x=>x.target_id===pub)?.title).toBe("Mein Highlight");
    await t.as(ana,"select public.set_listing_binder($1,$2,null)",[publicCard,binder]);
    expect((await seen(null)).map(x=>x.target_id)).toEqual([listing,pub]);
    // Foreign account cannot delete another person's highlight.
    await t.as(ben,"delete from public.profile_highlights where id=$1",[first]);
    expect((await seen(ana)).find(x=>x.target_id===pub)).toBeTruthy();
    await t.as(ana,"delete from public.profile_highlights where id=$1",[first]);
    expect((await seen(ana)).find(x=>x.target_id===pub)).toBeUndefined();
    expect((await t.as(null,"select public.get_post($1)",[pub])).rows[0].get_post).toBeTruthy();
    const candidates=await t.as(ben,"select * from public.my_highlight_candidates('card','')");
    expect(candidates.rows).toEqual([]);
  });
  it("Quellinhalt löschen: Karte und Beitrag verschwinden, anderes Highlight bleibt",async()=>{
    const binder=(await t.as<{id:string}>(ana,"select public.save_binder(null,'Bleibt','red','public') as id")).rows[0].id;
    await t.as(ana,"select public.save_highlight($1,'Bleibt')",[binder]);
    const l=await card("Wird entfernt");
    const p=await post("Wird gelöscht","public",712);
    await pin(ana,"listing",l);await pin(ana,"post",p);
    expect((await seen(cem)).map(x=>x.target_id)).toEqual(expect.arrayContaining([binder,l,p]));
    // Dieselbe Funktion, die das neue Schnellmenü aus #301 verwendet.
    await t.as(ana,"select public.remove_listing($1,'other')",[l]);
    await t.as(ana,"select public.delete_post($1)",[p]);
    const now=await seen(cem);
    expect(now.some(x=>x.target_id===l||x.target_id===p)).toBe(false);
    expect(now.some(x=>x.target_id===binder)).toBe(true);
    expect((await t.as(ana,"select id from public.profile_highlights where listing_id=$1 or post_id=$2",[l,p])).rows).toEqual([]);
  });
  it("Migration kann erneut laufen, alte Binder bleiben verwendbar",async()=>{
    const binder=(await t.as<{id:string}>(ana,"select public.save_binder(null,'Alt','red','public') as id")).rows[0].id;
    await t.as(ana,"select public.save_highlight($1,'Alt')",[binder]);
    expect((await seen(null)).some(x=>x.target_id===binder&&x.kind==="binder")).toBe(true);
    await t.db.exec(readFileSync("supabase/migrations/20261223150000_profil_highlight_inhalte.sql","utf8"));
    expect((await seen(null)).some(x=>x.target_id===binder&&x.kind==="binder")).toBe(true);
  });
});
