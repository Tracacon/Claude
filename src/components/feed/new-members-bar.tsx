import { getTranslations } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { Link } from "@/i18n/navigation";
import type { MiniProfile } from "@/lib/notifications";

/** Keine Zeitangaben oder Anwesenheit: hier geht es nur ums Kennenlernen. */
export async function NewMembersBar({ people, loggedIn }: { people: MiniProfile[]; loggedIn: boolean }) {
  const t = await getTranslations("CommunityWelcome");

  return (
    <section aria-labelledby="community-welcome" className="card space-y-3 border-brand/25 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="community-welcome" className="font-display text-xl font-extrabold uppercase leading-tight">
          {t("title")}
        </h2>
        <Link href={loggedIn ? "/suche" : "/registrieren"} className="rounded-lg border border-brand/40 px-2.5 py-1.5 text-sm font-bold text-brand-ink hover:bg-brand/10">
          {t(loggedIn ? "discover" : "join")}
        </Link>
      </div>
      {people.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {people.map((person) => (
            <li key={person.id} className="max-w-full">
              <Link href={`/u/${person.nickname}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-night-2 px-2 py-1 text-xs font-semibold hover:border-brand/50">
                <Avatar userId={person.id} avatarId={person.avatar_id} nickname={person.nickname} size="2xs" />
                <span className="truncate">@{person.nickname}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-cream/70">{t("empty")}</p>
      )}
    </section>
  );
}
