-- Erst ausführen, wenn die neue App-Version öffentlich erreichbar ist.
-- Schließt die vorübergehenden Zugänge der bisherigen App-Version.
begin;
revoke all on function public.claim_card_scan() from public, anon, authenticated;

update storage.buckets
set public = false
where id in ('listing-photos', 'post-photos');
commit;
