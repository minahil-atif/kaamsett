-- Auth-only repair for the existing KAAMSET database.
-- Uses only the verified profiles columns: id, full_name, city, and role.
-- Does not create tables, add columns, or alter existing service records.

create or replace function public.kaamset_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
    profile_role text := coalesce(new.raw_user_meta_data ->> 'role', 'customer');
    profile_name text := trim(coalesce(
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name',
        ''
    ));
    profile_city text := trim(coalesce(new.raw_user_meta_data ->> 'city', ''));
begin
    if new.raw_user_meta_data ->> 'kaamset_app' is distinct from 'kaamset' then
        return new;
    end if;

    if profile_role not in ('customer', 'technician') then
        raise exception 'Choose a valid account type.';
    end if;
    if length(profile_name) not between 1 and 120
        or length(profile_city) not between 1 and 100 then
        raise exception 'Full name must be 1-120 characters and city must be 1-100 characters.';
    end if;

    insert into public.profiles (id, full_name, city, role)
    values (new.id, profile_name, profile_city, profile_role)
    on conflict (id) do nothing;
    return new;
end;
$$;

do $$
begin
    if not exists (
        select 1
        from pg_catalog.pg_trigger
        where tgrelid = 'auth.users'::regclass
            and tgname = 'kaamset_create_profile_after_signup'
            and not tgisinternal
    ) then
        execute 'create trigger kaamset_create_profile_after_signup
            after insert on auth.users
            for each row execute function public.kaamset_create_profile_for_new_user()';
    end if;
end;
$$;

insert into public.profiles (id, full_name, city, role)
select
    u.id,
    trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')),
    trim(u.raw_user_meta_data ->> 'city'),
    coalesce(nullif(u.raw_user_meta_data ->> 'role', ''), 'customer')
from auth.users u
where not exists (
    select 1 from public.profiles p where p.id = u.id
)
and length(trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'))) between 1 and 120
and length(trim(coalesce(u.raw_user_meta_data ->> 'city', ''))) between 1 and 100
and coalesce(nullif(u.raw_user_meta_data ->> 'role', ''), 'customer') in ('customer', 'technician')
on conflict (id) do nothing;

alter table public.profiles enable row level security;
grant select (id, full_name, city, role) on public.profiles to authenticated;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'profiles'
            and policyname = 'kaamset_users_read_own_profile'
    ) then
        execute 'create policy kaamset_users_read_own_profile
            on public.profiles for select to authenticated
            using (id = auth.uid())';
    end if;
end;
$$;
