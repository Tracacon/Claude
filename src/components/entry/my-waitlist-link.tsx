"use client";
import {useSyncExternalStore} from "react";
import {usePathname,Link} from "@/i18n/navigation";
import {useSearchParams} from "next/navigation";
import {useTranslations} from "next-intl";
import {subscribeWaitlists,waitlistLinks,waitlistHref,type WaitlistLink} from "@/lib/waitlist-links";

const snapshot=()=>{try{return JSON.stringify(waitlistLinks(localStorage));}catch{return "[]"}};
const server=()=>"[]";
export function MyWaitlistLink(){
 const raw=useSyncExternalStore(subscribeWaitlists,snapshot,server), pathname=usePathname(),params=useSearchParams(),t=useTranslations("WaitlistAccess");
 if(pathname.startsWith("/team")||params.get("bildschirm")==="1"||params.get("park")==="1")return null;
 const links=(JSON.parse(raw) as WaitlistLink[]).filter(v=>{
  const [path,q]=waitlistHref(v).split("?");
  if(path!==pathname)return true;
  const target=new URLSearchParams(q??"");
  return ["tageskasse","probe","vonKasse"].some(key=>(target.get(key)??"")!==(params.get(key)??""))||params.get("live")==="1";
 });
 if(!links.length)return null;
 return <nav aria-label={t("myWaitlist")} className="mx-auto w-full max-w-5xl px-4 pb-2" data-testid="my-waitlist-link">
  <div className="flex flex-wrap gap-2">{links.map(v=><Link className="btn-primary min-h-11 text-sm" key={`${v.event}:${v.rehearsal}:${v.lane}`} href={waitlistHref(v)}>
   {t("myWaitlist")} · {t(v.lane==="entry"||v.paid?"entry":"desk")}{v.rehearsal?" · "+t("practice"):""}
  </Link>)}</div>
 </nav>;
}
