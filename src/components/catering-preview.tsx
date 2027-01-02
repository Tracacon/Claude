import { Link } from "@/i18n/navigation";
import { NYCS_CATERING_EVENT, type MenuPreviewGroup } from "@/lib/catering-preview";

export function CateringEntryCard({locale,nycs=false}:{locale:string;nycs?:boolean}) {
  const de=locale==="de";
  return <Link href="/haendler/catering" data-testid="catering-entry" className="card block border-brand-ink/50 bg-brand/10">
    <strong className="block text-lg">{de?"Speisekarte & Stand-Catering":"Menu & stand catering"} →</strong>
    <span className="text-sm">{nycs?(de?"New Year Cardshow · 03.01. · Speisekarte jetzt ansehen. Bestellungen frühestens ab 10 Uhr nach Freigabe durch das Catering-Team.":"New Year Cardshow · 3 January · See the menu now. Orders from 10 am at the earliest once the catering team opens requests."):(de?"Speisekarten und Bestellungen für deinen Messestand ansehen.":"See menus and orders for your fair stand.")}</span>
  </Link>;
}
export function CateringMenuPreview({locale,groups,account=false}:{locale:string;groups:MenuPreviewGroup[];account?:boolean}) {
  const de=locale==="de";
  return <section className="card space-y-3" data-testid="public-catering-menu">
    <h2 className="text-xl">{de?"Speisekarte · Pippis Partyservice":"Menu · Pippis Partyservice"}</h2>
    <p className="text-sm">{de?"New Year Cardshow · 03.01.2027. Die Speisekarte ist für alle sichtbar. Standbestellungen sind nur für freigegebene Händler und frühestens am 03.01. ab 10 Uhr möglich, sobald das Catering-Team die Bestellung freigibt.":"New Year Cardshow · 3 January 2027. The menu is public. Stand orders are for approved dealers only, from 10 am on 3 January at the earliest once the catering team opens requests."}</p>
    {groups.map(group=><div key={group.label} className="space-y-1"><h3 className="font-bold">{group.label}</h3><ul className="space-y-1 text-sm">{group.items.map((item,i)=><li className="border-b border-line pb-1" key={i}>{item}</li>)}</ul></div>)}
    {groups.length===0&&<Link className="link" href={`/termine/${NYCS_CATERING_EVENT}#speisekarte`}>{de?"Speisekarte auf der Eventseite öffnen":"Open the menu on the event page"}</Link>}
    <Link href={`/haendler?messe=${NYCS_CATERING_EVENT}`} className="btn-ghost w-full">{account?(de?"Händlerzugang prüfen":"Check dealer access"):(de?"Als Händler anmelden oder registrieren":"Sign in or register as a dealer")}</Link>
  </section>;
}
