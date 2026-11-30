-- Tracacon App: Kummerkasten.
-- Mitglieder schicken Ideen, Fehler und Wünsche. Das Team sieht jede Einsendung mit Namen,
-- markiert sie als angesehen oder erledigt und kann über den Chat nachfragen.
-- Einmal im SQL Editor von Supabase ausführen (nach 20261128050000_schnell_markieren.sql).

create type public.feedback_kind as enum ('idea', 'bug', 'other');
create type public.feedback_status as enum ('new', 'seen', 'done');

create table public.feedback (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  kind       public.feedback_kind not null,
  body       text not null,
  page       text,
  device     text,
  status     public.feedback_status not null default 'new',
  note       text,
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feedback_body_length   check (char_length(btrim(body)) between 3 and 2000),
  constraint feedback_page_length   check (page is null or char_length(page) <= 300),
  constraint feedback_device_length check (device is null or char_length(device) <= 300),
  constraint feedback_note_length   check (note is null or char_length(note) <= 1000)
);

create index feedback_new_idx on public.feedback (created_at) where status = 'new';
create index feedback_author_idx on public.feedback (author_id, created_at desc);

-- Kein direkter Zugriff: Lesen und Schreiben nur über die Funktionen unten
-- (so sieht niemand die interne Team-Notiz außer dem Team).
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

-- Einsendung abschicken (höchstens 10 pro Stunde)
create function public.submit_feedback(
  p_kind public.feedback_kind,
  p_body text,
  p_page text default null,
  p_device text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_me and nickname is not null) then
    raise exception 'profile_incomplete' using errcode = '42501';
  end if;
  if (select count(*) from public.feedback
       where author_id = v_me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.feedback (author_id, kind, body, page, device)
  values (v_me, p_kind, btrim(p_body), nullif(left(btrim(coalesce(p_page, '')), 300), ''), nullif(left(btrim(coalesce(p_device, '')), 300), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- Eigene Einsendungen mit Stand (ohne interne Notiz)
create function public.my_feedback(p_limit int default 20)
returns table (id uuid, kind public.feedback_kind, body text, status public.feedback_status, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.kind, f.body, f.status, f.created_at
    from public.feedback f
   where f.author_id = auth.uid()
   order by f.created_at desc
   limit least(greatest(p_limit, 1), 100);
$$;

-- Fürs Team: offene (neu + angesehen) oder erledigte Einsendungen, neueste zuerst
create function public.list_feedback(p_done boolean default false, p_limit int default 100, p_offset int default 0)
returns table (
  id uuid,
  kind public.feedback_kind,
  body text,
  page text,
  device text,
  status public.feedback_status,
  note text,
  created_at timestamptz,
  updated_at timestamptz,
  author_id uuid,
  author_nickname text,
  author_avatar_id uuid,
  handled_by_nickname text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select f.id, f.kind, f.body, f.page, f.device, f.status, f.note, f.created_at, f.updated_at,
           f.author_id, a.nickname, a.avatar_id, h.nickname,
           count(*) over ()
      from public.feedback f
      left join public.profiles a on a.id = f.author_id
      left join public.profiles h on h.id = f.handled_by
     where (f.status = 'done') = p_done
     order by f.created_at desc
     limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;

-- Zahl der neuen Einsendungen fürs Menü (für alle anderen 0)
create function public.new_feedback_count()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_team() then (select count(*) from public.feedback where status = 'new') else 0 end;
$$;

-- Fürs Team: Stand ändern und optional eine interne Notiz hinterlegen
create function public.set_feedback_status(p_id uuid, p_status public.feedback_status, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.feedback
     set status = p_status,
         note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), note),
         handled_by = auth.uid(),
         updated_at = now()
   where id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.submit_feedback(public.feedback_kind, text, text, text) from public, anon;
grant execute on function public.submit_feedback(public.feedback_kind, text, text, text) to authenticated;
revoke execute on function public.my_feedback(int) from public, anon;
grant execute on function public.my_feedback(int) to authenticated;
revoke execute on function public.list_feedback(boolean, int, int) from public, anon;
grant execute on function public.list_feedback(boolean, int, int) to authenticated;
revoke execute on function public.new_feedback_count() from public, anon;
grant execute on function public.new_feedback_count() to authenticated;
revoke execute on function public.set_feedback_status(uuid, public.feedback_status, text) from public, anon;
grant execute on function public.set_feedback_status(uuid, public.feedback_status, text) to authenticated;
