import "server-only";
import { after } from "next/server";
import { buildPushPayload, type PushSubscription } from "@block65/webcrypto-web-push";
import { getTranslations } from "next-intl/server";
import { VAPID_PUBLIC_KEY } from "@/lib/push-shared";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { entryRange } from "@/lib/entry-wait";

/**
 * Mitteilungen aufs Handy (Web Push). Der geheime Schlüssel liegt als Cloudflare-Geheimnis VAPID_PRIVATE_KEY.
 * Fehlt er, passiert einfach nichts – die Benachrichtigungen in der App funktionieren trotzdem.
 */

type Sub = { endpoint: string; p256dh: string; auth: string };
type Item = {
  kind: "follow" | "follow_request" | "follow_accepted" | "like" | "comment" | "trade_interest" | "search_match" | "card_like" | "binder_like" | "kasse_request" | "kasse_answer";
  kasse_event?: string | null;
  kasse_status?: string | null;
  actor: string;
  binder_id?: string | null;
  binder_name?: string | null;
  binder_owner_nickname?: string | null;
  post_id: string | null;
  comment: string | null;
  listing_id?: string | null;
  listing_title?: string | null;
  search_query?: string | null;
};
type Message = { title: string; body: string; url: string; tag: string };

export function isPushConfigured() {
  return hasServiceKey() && Boolean(process.env.VAPID_PRIVATE_KEY);
}

function vapid() {
  return {
    subject: process.env.VAPID_SUBJECT ?? "https://tracacon.de",
    publicKey: VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY as string,
  };
}

async function deliver(subs: Sub[], messages: Message[], ttl = 60 * 60 * 24) {
  const db = serviceClient();
  for (const s of subs) {
    const subscription: PushSubscription = { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } };
    for (const m of messages) {
      try {
        const payload = await buildPushPayload({ data: JSON.stringify(m), options: { ttl, urgency: "normal", topic: m.tag.slice(0, 32) } }, subscription, vapid());
        const res = await fetch(s.endpoint, { ...payload, signal: AbortSignal.timeout(10_000) });
        if (res.status === 404 || res.status === 410) {
          // Gerät gibt es nicht mehr (z. B. App gelöscht)
          await db.rpc("drop_push_subscription", { p_endpoint: s.endpoint });
          break;
        }
        if (!res.ok) console.warn("Push", res.status, new URL(s.endpoint).host);
      } catch (e) {
        console.warn("Push fehlgeschlagen", e instanceof Error ? e.message : e);
      }
    }
  }
}

async function messagesFor(items: Item[], locale: string): Promise<Message[]> {
  const t = await getTranslations({ locale: locale === "en" ? "en" : "de", namespace: "Push" });
  if (items.length > 3) {
    return [{ title: t("title"), body: t("many", { count: items.length }), url: "/aktivitaet", tag: "aktivitaet" }];
  }
  return items.map((i) => {
    const url =
      i.kind === "trade_interest" && i.listing_id ? `/marktplatz/${i.listing_id}#tauschinteresse`
      : (i.kind === "search_match" || i.kind === "card_like") && i.listing_id ? `/marktplatz/${i.listing_id}`
      : i.kind === "binder_like" && i.binder_id && i.binder_owner_nickname ? `/u/${i.binder_owner_nickname}/binder/${i.binder_id}`
      : i.post_id ? `/p/${i.post_id}${i.kind === "comment" ? "#kommentare" : ""}`
      : i.kind === "follow_request" || i.kind === "kasse_request" || i.kind === "kasse_answer" ? "/aktivitaet"
      : `/u/${i.actor}`;
    const body =
      i.kind === "follow" ? t("follow", { nickname: i.actor })
      : i.kind === "follow_request" ? t("followRequest", { nickname: i.actor })
      : i.kind === "follow_accepted" ? t("followAccepted", { nickname: i.actor })
      : i.kind === "like" ? t("like", { nickname: i.actor })
      : i.kind === "trade_interest" ? t("tradeInterest", { nickname: i.actor, title: i.listing_title ?? "" })
      : i.kind === "card_like" ? t("cardLike", { nickname: i.actor, title: i.listing_title ?? "" })
      : i.kind === "binder_like" ? t("binderLike", { nickname: i.actor, name: i.binder_name ?? "" })
      : i.kind === "kasse_request" ? t("kasseRequest", { nickname: i.actor, event: i.kasse_event ?? "" })
      : i.kind === "kasse_answer" ? t(i.kasse_status === "denied" ? "kasseDenied" : "kasseApproved", { event: i.kasse_event ?? "" })
      : i.kind === "search_match" ? t("searchMatch", { nickname: i.actor, title: i.listing_title ?? "", query: i.search_query ?? "" })
      : t("comment", { nickname: i.actor, text: i.comment ?? "" });
    return { title: t("title"), body, url, tag: i.kind === "search_match" && i.listing_id ? `suche-${i.listing_id}` : `${i.kind}-${i.actor}` };
  });
}

async function sendTo(ids: string[]) {
  const db = serviceClient();
  for (const id of ids) {
    const { data, error } = await db.rpc("claim_push", { p_user: id });
    if (error) {
      console.error("claim_push", error.message);
      continue;
    }
    const r = data as { items: Item[]; subscriptions: Sub[]; locale: string | null };
    if (r.items.length === 0 || r.subscriptions.length === 0) continue;
    await deliver(r.subscriptions, await messagesFor(r.items, r.locale ?? "de"));
  }
}

/** Neue Benachrichtigungen dieser Personen aufs Handy schicken – im Hintergrund, nach der Antwort. */
export function pushNotify(...userIds: (string | null | undefined)[]) {
  if (!isPushConfigured()) return;
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
  if (ids.length > 0) after(() => sendTo(ids));
}

/** Test-Mitteilung an die eigenen Geräte. Gibt die Zahl der Geräte zurück. */
export async function pushTest(userId: string): Promise<number> {
  if (!isPushConfigured()) return -1;
  const { data, error } = await serviceClient().rpc("push_targets", { p_user: userId });
  if (error) throw new Error(error.message);
  const r = data as { subscriptions: Sub[]; locale: string | null };
  const t = await getTranslations({ locale: r.locale === "en" ? "en" : "de", namespace: "Push" });
  await deliver(r.subscriptions, [{ title: t("title"), body: t("test"), url: "/aktivitaet", tag: "test" }]);
  return r.subscriptions.length;
}

/** Nach Like oder Kommentar: die Person benachrichtigen, der der Beitrag gehört. */
export function pushNotifyPostAuthor(postId: string) {
  if (!isPushConfigured()) return;
  after(async () => {
    const { data } = await serviceClient().from("posts").select("author_id").eq("id", postId).maybeSingle<{ author_id: string }>();
    if (data?.author_id) await sendTo([data.author_id]);
  });
}

/**
 * Nach dem Speichern eines Inserats: Personen, deren Suchauftrag gerade gepasst hat, aufs Handy benachrichtigen.
 * Die Benachrichtigungen selbst legt die Datenbank an (Auslöser listings_search_match).
 */
export function pushSearchMatches(listingId: string) {
  if (!isPushConfigured()) return;
  after(async () => {
    const { data, error } = await serviceClient().rpc("search_match_recipients", { p_listing: listingId });
    if (error) {
      console.error("search_match_recipients", error.message);
      return;
    }
    const ids = (data as string[] | null) ?? [];
    if (ids.length > 0) await sendTo(ids);
  });
}

/** Freiwillige, kurzlebige Warteplatz-Benachrichtigungen. Keine Pushs für die Probe. */
export function pushDeskWait(event: string) {
  if (!isPushConfigured()) return;
  after(async () => {
    try {
      const db = serviceClient();
      const { data, error } = await db.rpc("desk_wait_push_claim", { p_event: event });
      if (error || !Array.isArray(data)) return; // Migration/Feature fehlt: alter Kassenablauf bleibt bestehen.
      for (const item of data as {owner:string;number:number;kind:"soon"|"called"}[]) {
        const { data: targets, error: targetError }=await db.rpc("push_targets",{p_user:item.owner});
        if(targetError||!targets)continue;
        const r=targets as {locale:string|null;subscriptions:Sub[]};
        const t=await getTranslations({locale:r.locale==='en'?'en':'de',namespace:'DeskWait'});
        await deliver(r.subscriptions,[{title:t('pushTitle',{number:item.number}),body:t(item.kind==='called'?'pushCalled':'pushSoon'),url:`/einlass/${event}?tageskasse=1`,tag:`desk-${event.slice(0,8)}-${item.number}`}],120);
      }
    } catch { /* Ein Rückruf ist Zusatz; Kasse und Monitor arbeiten unverändert weiter. */ }
  });
}

/** Nur freigegebene, individuell zugeordnete E-Plätze; kein Probe-Push. */
export function pushEntryWait(event:string){if(!isPushConfigured())return;after(async()=>{try{const db=serviceClient();const {data,error}=await db.rpc('entry_wait_push_claim',{p_event:event});if(error||!Array.isArray(data))return;for(const item of data as {owner:string;from:number|null;to:number|null;desk:boolean;kind:'called'|'soon'}[]){const {data:targets}=await db.rpc('push_targets',{p_user:item.owner});if(!targets)continue;const r=targets as {locale:string|null;subscriptions:Sub[]};const en=r.locale==='en',range=entryRange(item.from,item.to),place=range?`${range}: `:'';await deliver(r.subscriptions,[{title:en?'Tracacon · Entry waiting list':'Tracacon · Einlass-Warteliste',body:item.kind==='called'?(en?`${place}check your entry status`:`${place}prüfe deinen Einlassstatus`):(en?'Please get ready for your entry call.':'Mach dich bereit für den nächsten Einlassaufruf.'),url:`/einlass/${event}${item.desk?'?tageskasse=1':''}`,tag:`entry-${event.slice(0,8)}-${item.from}`}],120);}}catch{/* Monitor und Ticketprüfung funktionieren weiter. */}});}
