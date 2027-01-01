import {notFound} from 'next/navigation';
import {setRequestLocale,getTranslations} from 'next-intl/server';
import {requireRole} from '@/lib/auth';
import {getEvent} from '@/lib/events';
import {Link} from '@/i18n/navigation';
import {StaffStation} from '@/components/entry/staff-station';
import {EntryWaitScanner} from '@/components/entry/entry-wait-scanner';
export const metadata={robots:{index:false,follow:false}};
export default async function ScannerPage({params,searchParams}:PageProps<'/[locale]/team/einlass/[id]/warteliste'>){const {locale,id}=await params;setRequestLocale(locale);const {role}=await requireRole('team','admin');const e=await getEvent(id);if(!e?.published)notFound();const rehearsal=(await searchParams).probe==='1';const t=await getTranslations('EntryWait');return <div className="mx-auto max-w-xl space-y-3"><Link className="link" href={role==="admin"?`/team/einlass/${id}${rehearsal?"?probe=1":""}`:"/team/einlass"}>← {t(role==="admin"?"backToControl":"back")}</Link><h1 className="text-xl font-bold">{e.name}{rehearsal?' · PROBE':''}</h1><StaffStation event={id} rehearsal={rehearsal} lane="entry"/><EntryWaitScanner event={id} rehearsal={rehearsal}/></div>}
