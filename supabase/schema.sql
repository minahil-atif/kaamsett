-- Fresh-install draft only. Do not run against the existing KAAMSET Supabase
-- project: its verified schema differs (including profiles.specialty and
-- service_requests.assigned_technician_id). Use auth_repair.sql for the
-- narrow authentication repair; reconcile the remaining services only after
-- reviewing the existing database schema and RLS policies.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null check (length(full_name) between 1 and 120),
    city text not null check (length(city) between 1 and 100),
    role text not null check (role in ('customer', 'technician')),
    specialty text,
    created_at timestamptz not null default now(),
    constraint technician_specialty_required check (
        (role = 'technician' and specialty is not null and specialty in (
            'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
        )) or (role = 'customer' and coalesce(specialty, '') = '')
    )
);

create table if not exists public.service_requests (
    id uuid primary key default gen_random_uuid(),
    customer_id uuid not null references public.profiles (id) on delete cascade,
    assigned_technician_id uuid references public.profiles (id) on delete set null,
    customer_name text not null,
    title text not null check (length(title) between 1 and 100),
    description text not null check (length(description) between 1 and 1000),
    category text not null check (category in (
        'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
    )),
    ai_predicted_category text not null,
    ai_confidence_score integer not null check (ai_confidence_score between 0 and 100),
    ai_urgency_level text not null check (ai_urgency_level in ('low', 'medium', 'high')),
    city text not null check (length(city) between 1 and 100),
    neighborhood_area text not null check (length(neighborhood_area) between 1 and 100),
    preferred_date date not null,
    preferred_time_slot text not null check (preferred_time_slot in ('morning', 'afternoon', 'evening')),
    status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.complaint_addresses (
    service_request_id uuid primary key references public.service_requests (id) on delete cascade,
    customer_id uuid not null references public.profiles (id) on delete cascade,
    exact_address text not null check (length(exact_address) between 1 and 500)
);

create table if not exists public.technician_offers (
    id uuid primary key default gen_random_uuid(),
    service_request_id uuid not null references public.service_requests (id) on delete cascade,
    technician_id uuid not null references public.profiles (id) on delete cascade,
    technician_name text not null,
    technician_specialty text not null,
    technician_city text not null,
    price integer not null check (price > 0),
    service_area text not null check (length(service_area) between 1 and 100),
    available_date date not null,
    available_time text not null check (available_time in ('morning', 'afternoon', 'evening')),
    requirements text not null check (length(requirements) between 1 and 500),
    message text not null default '' check (length(message) <= 500),
    status text not null default 'offered' check (status in ('offered', 'accepted', 'not_selected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (service_request_id, technician_id)
);

create table if not exists public.quotations (
    id uuid primary key default gen_random_uuid(),
    service_request_id uuid not null references public.service_requests (id) on delete cascade,
    technician_id uuid not null references public.profiles (id) on delete cascade,
    labor numeric(12, 2) not null check (labor >= 0),
    material numeric(12, 2) not null check (material >= 0),
    total numeric(12, 2) not null check (total = labor + material),
    status text not null default 'offered' check (status in ('offered', 'accepted', 'declined')),
    created_at timestamptz not null default now()
);

create table if not exists public.bookings (
    id uuid primary key default gen_random_uuid(),
    service_request_id uuid not null unique references public.service_requests (id) on delete cascade,
    customer_id uuid not null references public.profiles (id) on delete cascade,
    technician_id uuid not null references public.profiles (id) on delete cascade,
    preferred_date date not null,
    service_address text not null check (length(service_address) between 1 and 500),
    status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
    created_at timestamptz not null default now()
);

create index if not exists service_requests_matching_idx
    on public.service_requests (status, city, category, created_at desc);
create index if not exists technician_offers_request_idx
    on public.technician_offers (service_request_id, status);
create index if not exists quotations_request_idx
    on public.quotations (service_request_id, created_at desc);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    profile_role text := coalesce(new.raw_user_meta_data ->> 'role', 'customer');
    profile_specialty text := coalesce(new.raw_user_meta_data ->> 'specialty', '');
begin
    if profile_role not in ('customer', 'technician') then
        raise exception 'Choose a valid account type.';
    end if;
    if profile_role = 'technician' and profile_specialty not in (
        'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
    ) then
        raise exception 'Choose a valid technician specialty.';
    end if;
    insert into public.profiles (id, full_name, city, role, specialty)
    values (
        new.id,
        trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
        trim(coalesce(new.raw_user_meta_data ->> 'city', '')),
        profile_role,
        case when profile_role = 'technician' then profile_specialty else '' end
    );
    return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
    after insert on auth.users
    for each row execute procedure public.create_profile_for_new_user();

insert into public.profiles (id, full_name, city, role, specialty)
select
    u.id,
    trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')),
    trim(u.raw_user_meta_data ->> 'city'),
    u.raw_user_meta_data ->> 'role',
    case
        when u.raw_user_meta_data ->> 'role' = 'technician'
            then u.raw_user_meta_data ->> 'specialty'
        else ''
    end
from auth.users u
where not exists (
    select 1 from public.profiles p where p.id = u.id
)
and length(trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'))) between 1 and 120
and length(trim(coalesce(u.raw_user_meta_data ->> 'city', ''))) between 1 and 100
and (
    (
        u.raw_user_meta_data ->> 'role' = 'customer'
        and coalesce(u.raw_user_meta_data ->> 'specialty', '') = ''
    )
    or (
        u.raw_user_meta_data ->> 'role' = 'technician'
        and u.raw_user_meta_data ->> 'specialty' in (
            'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
        )
    )
)
on conflict (id) do nothing;

create or replace function public.create_service_request(
    p_title text,
    p_description text,
    p_category text,
    p_ai_predicted_category text,
    p_ai_confidence_score integer,
    p_ai_urgency_level text,
    p_city text,
    p_neighborhood_area text,
    p_exact_address text,
    p_preferred_date date,
    p_preferred_time_slot text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user public.profiles%rowtype;
    v_request public.service_requests%rowtype;
begin
    select * into v_user from public.profiles where id = auth.uid();
    if not found or v_user.role <> 'customer' then
        raise exception 'Only customer accounts can submit a request.';
    end if;
    if p_preferred_date < current_date then
        raise exception 'Choose today or a future service date.';
    end if;

    insert into public.service_requests (
        customer_id, customer_name, title, description, category,
        ai_predicted_category, ai_confidence_score, ai_urgency_level,
        city, neighborhood_area, preferred_date, preferred_time_slot
    ) values (
        auth.uid(), v_user.full_name, trim(p_title), trim(p_description), p_category,
        p_ai_predicted_category, p_ai_confidence_score, p_ai_urgency_level,
        trim(p_city), trim(p_neighborhood_area), p_preferred_date, p_preferred_time_slot
    ) returning * into v_request;

    insert into public.complaint_addresses (service_request_id, customer_id, exact_address)
    values (v_request.id, auth.uid(), trim(p_exact_address));
    return to_jsonb(v_request);
end;
$$;

create or replace function public.accept_technician_offer(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_offer public.technician_offers%rowtype;
    v_request public.service_requests%rowtype;
begin
    select * into v_offer
    from public.technician_offers
    where id = p_offer_id;
    if not found then
        raise exception 'This technician offer is not available.';
    end if;

    select * into v_request
    from public.service_requests
    where id = v_offer.service_request_id
    for update;
    if not found or v_request.customer_id <> auth.uid() then
        raise exception 'This offer does not belong to your account.';
    end if;
    if v_request.status <> 'open' or v_offer.status <> 'offered' then
        raise exception 'This request has already been resolved.';
    end if;

    update public.technician_offers
    set status = case when id = p_offer_id then 'accepted' else 'not_selected' end,
        updated_at = now()
    where service_request_id = v_request.id;
    update public.service_requests
    set status = 'in_progress',
        assigned_technician_id = v_offer.technician_id,
        updated_at = now()
    where id = v_request.id;
end;
$$;

create or replace function public.update_booking_status(p_booking_id uuid, p_new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_booking public.bookings%rowtype;
    v_role text;
begin
    select role into v_role from public.profiles where id = auth.uid();
    if v_role <> 'technician' then
        raise exception 'Only technician accounts can update bookings.';
    end if;

    select * into v_booking
    from public.bookings
    where id = p_booking_id and technician_id = auth.uid()
    for update;
    if not found then
        raise exception 'This booking is not assigned to your account.';
    end if;

    if not (
        (v_booking.status = 'pending' and p_new_status = 'confirmed')
        or (v_booking.status = 'confirmed' and p_new_status = 'completed')
    ) then
        raise exception 'This booking cannot transition to that status.';
    end if;

    update public.bookings
    set status = p_new_status
    where id = p_booking_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.service_requests enable row level security;
alter table public.complaint_addresses enable row level security;
alter table public.technician_offers enable row level security;
alter table public.quotations enable row level security;
alter table public.bookings enable row level security;

drop policy if exists "Authenticated users can view service profiles" on public.profiles;
create policy "Authenticated users can view service profiles"
    on public.profiles for select to authenticated using (true);
drop policy if exists "Technicians can update their specialty" on public.profiles;
create policy "Technicians can update their specialty"
    on public.profiles for update to authenticated
    using (id = auth.uid() and role = 'technician')
    with check (id = auth.uid() and role = 'technician');

drop policy if exists "Customers and matching technicians view requests" on public.service_requests;
create policy "Customers and matching technicians view requests"
    on public.service_requests for select to authenticated
    using (
        customer_id = auth.uid()
        or assigned_technician_id = auth.uid()
        or (
            status = 'open'
            and exists (
                select 1 from public.profiles p
                where p.id = auth.uid()
                    and p.role = 'technician'
                    and lower(p.city) = lower(service_requests.city)
                    and lower(p.specialty) = lower(service_requests.category)
            )
        )
    );

drop policy if exists "Customer and assigned technician view service address" on public.complaint_addresses;
create policy "Customer and assigned technician view service address"
    on public.complaint_addresses for select to authenticated
    using (
        customer_id = auth.uid()
        or exists (
            select 1 from public.service_requests r
            where r.id = complaint_addresses.service_request_id
                and r.assigned_technician_id = auth.uid()
        )
    );

drop policy if exists "Customers and offer owners view offers" on public.technician_offers;
create policy "Customers and offer owners view offers"
    on public.technician_offers for select to authenticated
    using (
        technician_id = auth.uid()
        or exists (
            select 1 from public.service_requests r
            where r.id = technician_offers.service_request_id
                and r.customer_id = auth.uid()
        )
    );
drop policy if exists "Matching technicians send offers" on public.technician_offers;
create policy "Matching technicians send offers"
    on public.technician_offers for insert to authenticated
    with check (
        technician_id = auth.uid()
        and exists (
            select 1 from public.profiles p
            join public.service_requests r on r.id = technician_offers.service_request_id
            where p.id = auth.uid()
                and p.role = 'technician'
                and r.status = 'open'
                and lower(p.city) = lower(r.city)
                and lower(p.specialty) = lower(r.category)
                and technician_offers.technician_name = p.full_name
                and technician_offers.technician_city = p.city
                and technician_offers.technician_specialty = p.specialty
        )
    );
drop policy if exists "Technicians update their open offers" on public.technician_offers;
create policy "Technicians update their open offers"
    on public.technician_offers for update to authenticated
    using (
        technician_id = auth.uid() and status = 'offered'
        and exists (
            select 1 from public.service_requests r
            where r.id = technician_offers.service_request_id and r.status = 'open'
        )
    )
    with check (
        technician_id = auth.uid() and status = 'offered'
        and exists (
            select 1 from public.profiles p
            join public.service_requests r on r.id = technician_offers.service_request_id
            where p.id = auth.uid()
                and p.role = 'technician'
                and r.status = 'open'
                and lower(p.city) = lower(r.city)
                and lower(p.specialty) = lower(r.category)
                and technician_offers.technician_name = p.full_name
                and technician_offers.technician_city = p.city
                and technician_offers.technician_specialty = p.specialty
        )
    );

drop policy if exists "Request participants view quotations" on public.quotations;
create policy "Request participants view quotations"
    on public.quotations for select to authenticated
    using (
        technician_id = auth.uid()
        or exists (
            select 1 from public.service_requests r
            where r.id = quotations.service_request_id
                and (r.customer_id = auth.uid() or r.assigned_technician_id = auth.uid())
        )
    );
drop policy if exists "Assigned technicians create quotations" on public.quotations;
create policy "Assigned technicians create quotations"
    on public.quotations for insert to authenticated
    with check (
        technician_id = auth.uid()
        and exists (
            select 1 from public.service_requests r
            where r.id = quotations.service_request_id
                and r.assigned_technician_id = auth.uid()
                and r.status = 'in_progress'
        )
    );

drop policy if exists "Booking participants view bookings" on public.bookings;
create policy "Booking participants view bookings"
    on public.bookings for select to authenticated
    using (customer_id = auth.uid() or technician_id = auth.uid());
drop policy if exists "Customers book their selected technician" on public.bookings;
create policy "Customers book their selected technician"
    on public.bookings for insert to authenticated
    with check (
        customer_id = auth.uid()
        and exists (
            select 1 from public.service_requests r
            where r.id = bookings.service_request_id
                and r.customer_id = auth.uid()
                and r.assigned_technician_id = bookings.technician_id
                and r.status = 'in_progress'
        )
    );

revoke all on public.profiles, public.service_requests, public.complaint_addresses,
    public.technician_offers, public.quotations, public.bookings from anon, authenticated;
grant usage on schema public to authenticated;
grant select on public.profiles, public.service_requests, public.complaint_addresses,
    public.technician_offers, public.quotations, public.bookings to authenticated;
grant update (specialty) on public.profiles to authenticated;
grant insert, update on public.technician_offers to authenticated;
grant insert on public.quotations, public.bookings to authenticated;
grant execute on function public.create_service_request(
    text, text, text, text, integer, text, text, text, text, date, text
) to authenticated;
grant execute on function public.accept_technician_offer(uuid) to authenticated;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.create_service_request(
    text, text, text, text, integer, text, text, text, text, date, text
) from public, anon;
revoke all on function public.accept_technician_offer(uuid) from public, anon;
revoke all on function public.update_booking_status(uuid, text) from public, anon;
grant execute on function public.update_booking_status(uuid, text) to authenticated;

