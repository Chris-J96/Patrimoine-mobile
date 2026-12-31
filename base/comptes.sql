-- Patrimoine : comptes et coffres chiffrés (à exécuter une fois dans Supabase, éditeur SQL)
-- Le serveur ne reçoit que des données chiffrées par le téléphone : ni positions, ni montants, ni mot de passe réel.

create schema if not exists prive;
revoke all on schema prive from public, anon, authenticated;

create table if not exists public.coffre (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  cle     text not null check (length(cle) <= 4000),       -- clé des données, elle-même chiffrée par le mot de passe
  data    text not null check (length(data) <= 2000000),   -- données chiffrées
  v       integer not null default 1,
  maj     timestamptz not null default now()
);

alter table public.coffre enable row level security;
alter table public.coffre force row level security;
revoke all on public.coffre from anon, authenticated;
grant select, insert, update on public.coffre to authenticated;

drop policy if exists "lire son coffre" on public.coffre;
drop policy if exists "creer son coffre" on public.coffre;
drop policy if exists "modifier son coffre" on public.coffre;
create policy "lire son coffre"     on public.coffre for select to authenticated using ((select auth.uid()) = user_id);
create policy "creer son coffre"    on public.coffre for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "modifier son coffre" on public.coffre for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Inscription sur invitation : sans code valable, aucun compte n'est créé.
create table if not exists prive.invitation (code_sha256 text primary key, reste integer not null default 20 check (reste >= 0));
alter table prive.invitation enable row level security;
revoke all on prive.invitation from public, anon, authenticated;

create or replace function prive.verifier_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update prive.invitation set reste = reste - 1
   where reste > 0
     and code_sha256 = encode(sha256(convert_to(lower(trim(coalesce(new.raw_user_meta_data ->> 'code', ''))), 'UTF8')), 'hex');
  if not found then
    raise exception 'invitation invalide';
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'code';
  return new;
end $$;
revoke all on function prive.verifier_invitation() from public, anon, authenticated;

drop trigger if exists invitation_requise on auth.users;
create trigger invitation_requise before insert on auth.users for each row execute function prive.verifier_invitation();

-- Chacun peut supprimer son compte ; son coffre part avec.
create or replace function public.supprimer_compte() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.supprimer_compte() from public, anon;
grant execute on function public.supprimer_compte() to authenticated;

-- Petit appel régulier de GitHub pour que le projet gratuit ne se mette pas en veille.
create or replace function public.reveil() returns integer language sql stable set search_path = '' as $$ select 1 $$;
grant execute on function public.reveil() to anon, authenticated;

-- Code d'invitation : remplace MON-CODE par le tien avant d'exécuter, puis donne-le aux personnes que tu invites.
-- insert into prive.invitation (code_sha256, reste) values (encode(sha256(convert_to(lower('MON-CODE'), 'UTF8')), 'hex'), 20);
