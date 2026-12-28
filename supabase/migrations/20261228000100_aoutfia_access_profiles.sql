-- Accès réservé au backend : les clients anon/authenticated n'ont aucun droit direct.
create table if not exists public.aoutfia_access_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'banned')),
  email_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.aoutfia_access_profiles enable row level security;
revoke all on table public.aoutfia_access_profiles from public, anon, authenticated;
-- Seul le backend serveur opère sur ces profils avec une clé secrète.
grant all on table public.aoutfia_access_profiles to service_role;

create or replace function public.aoutfia_sync_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.aoutfia_access_profiles (
    user_id,
    email,
    status,
    email_verified_at,
    created_at,
    updated_at
  ) values (
    new.id,
    coalesce(new.email, ''),
    'pending',
    new.email_confirmed_at,
    coalesce(new.created_at, now()),
    now()
  )
  on conflict (user_id) do update set
    email = excluded.email,
    email_verified_at = excluded.email_verified_at,
    updated_at = now();

  return new;
end;
$$;

revoke all on function public.aoutfia_sync_auth_profile() from public, anon, authenticated;

drop trigger if exists aoutfia_sync_auth_profile on auth.users;
create trigger aoutfia_sync_auth_profile
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.aoutfia_sync_auth_profile();
