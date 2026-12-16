-- RPCs for the original technician-offer, customer-acceptance, and booking flow.
-- These use the existing profiles, service_requests, quotes, and bookings tables.
-- Invoker permissions ensure the live grants and RLS policies remain enforced.

create or replace function public.create_technician_quote(
    p_request_id uuid,
    p_labor numeric,
    p_material numeric,
    p_available_date date,
    p_available_time text,
    p_service_area text,
    p_requirements text,
    p_message text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
    v_role text;
    v_city text;
    v_specialty text;
    v_request_city text;
    v_request_category text;
    v_request_status text;
    v_quote public.quotes;
    v_total numeric;
begin
    if auth.uid() is null then
        raise exception 'Sign in before sending a quotation.'
            using errcode = '28000';
    end if;
    if p_request_id is null then
        raise exception 'Select a service request.'
            using errcode = '22023';
    end if;

    select p.role, p.city
    into v_role, v_city
    from public.profiles p
    where p.id = auth.uid();

    if v_role is distinct from 'technician' then
        raise exception 'Only technician accounts can send quotations.'
            using errcode = '42501';
    end if;

    v_specialty := auth.jwt() -> 'user_metadata' ->> 'specialty';
    if nullif(v_specialty, '') is null then
        raise exception 'Choose a service specialty before sending a quotation.'
            using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

    select r.city, r.category, r.status
    into v_request_city, v_request_category, v_request_status
    from public.service_requests r
    where r.id = p_request_id;

    if not found
        or v_request_status is distinct from 'open'
        or lower(v_city) is distinct from lower(v_request_city)
        or lower(v_specialty) is distinct from lower(v_request_category) then
        raise exception 'This request is not open for your city and specialty.'
            using errcode = '42501';
    end if;

    if p_labor is null or p_material is null
        or p_labor < 0 or p_material < 0
        or p_labor > 9999999999.99 or p_material > 9999999999.99
        or round(p_labor, 2) <> p_labor
        or round(p_material, 2) <> p_material then
        raise exception 'Enter valid quotation amounts with at most two decimal places.'
            using errcode = '22023';
    end if;

    v_total := p_labor + p_material;
    if v_total > 9999999999.99 then
        raise exception 'The quotation total is too large.'
            using errcode = '22023';
    end if;

    if p_available_date is null or p_available_date < current_date
        or coalesce(lower(trim(p_available_time)), '') not in ('morning', 'afternoon', 'evening')
        or length(trim(coalesce(p_service_area, ''))) not between 1 and 100
        or length(trim(coalesce(p_requirements, ''))) not between 1 and 500
        or length(coalesce(p_message, '')) > 500 then
        raise exception 'Complete the quotation availability and service details.'
            using errcode = '22023';
    end if;

    insert into public.quotes (
        request_id,
        technician_id,
        labor,
        material,
        total,
        offer_status,
        available_date,
        available_time,
        service_area,
        requirements,
        message
    )
    values (
        p_request_id,
        auth.uid(),
        p_labor,
        p_material,
        v_total,
        'offered',
        p_available_date,
        lower(trim(p_available_time)),
        trim(p_service_area),
        trim(p_requirements),
        coalesce(trim(p_message), '')
    )
    returning * into v_quote;

    return to_jsonb(v_quote);
end;
$$;

create or replace function public.accept_quote(p_quote_id uuid)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
    v_role text;
    v_request_id uuid;
    v_offer_status text;
    v_request_status text;
    v_expected_rows integer;
    v_updated_rows integer;
begin
    if auth.uid() is null then
        raise exception 'Sign in before accepting a quotation.'
            using errcode = '28000';
    end if;

    select p.role into v_role
    from public.profiles p
    where p.id = auth.uid();

    if v_role is distinct from 'customer' then
        raise exception 'Only customer accounts can accept quotations.'
            using errcode = '42501';
    end if;

    select q.request_id
    into v_request_id
    from public.quotes q
    join public.service_requests r on r.id = q.request_id
    where q.id = p_quote_id
        and r.customer_id = auth.uid();

    if not found then
        raise exception 'This quotation does not belong to your account.'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(v_request_id::text, 0));

    select q.offer_status, r.status
    into v_offer_status, v_request_status
    from public.quotes q
    join public.service_requests r on r.id = q.request_id
    where q.id = p_quote_id
        and q.request_id = v_request_id
        and r.customer_id = auth.uid();

    if not found then
        raise exception 'This quotation does not belong to your account.'
            using errcode = '42501';
    end if;

    if v_request_status is distinct from 'open'
        or v_offer_status is distinct from 'offered' then
        raise exception 'This request or quotation has already been resolved.'
            using errcode = '22023';
    end if;

    select count(*) into v_expected_rows
    from public.quotes
    where request_id = v_request_id
        and offer_status = 'offered';

    update public.quotes
    set offer_status = case
        when id = p_quote_id then 'accepted'
        else 'not_selected'
    end
    where request_id = v_request_id
        and offer_status = 'offered';

    get diagnostics v_updated_rows = row_count;
    if v_updated_rows < 1 or v_updated_rows <> v_expected_rows then
        raise exception 'All quotations could not be updated under the current database policies.'
            using errcode = '42501';
    end if;

    update public.service_requests
    set status = 'in_progress'
    where id = v_request_id
        and customer_id = auth.uid();

    get diagnostics v_updated_rows = row_count;
    if v_updated_rows <> 1 then
        raise exception 'The request status could not be updated under the current database policies.'
            using errcode = '42501';
    end if;
end;
$$;

create or replace function public.create_booking_from_quote(
    p_quote_id uuid,
    p_scheduled_date date
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
    v_role text;
    v_request_id uuid;
    v_technician_id uuid;
    v_booking public.bookings;
begin
    if auth.uid() is null then
        raise exception 'Sign in before creating a booking.'
            using errcode = '28000';
    end if;

    select p.role into v_role
    from public.profiles p
    where p.id = auth.uid();

    if v_role is distinct from 'customer' then
        raise exception 'Only customer accounts can create bookings.'
            using errcode = '42501';
    end if;

    if p_scheduled_date is null or p_scheduled_date < current_date then
        raise exception 'Choose today or a future booking date.'
            using errcode = '22023';
    end if;

    select q.request_id
    into v_request_id
    from public.quotes q
    join public.service_requests r on r.id = q.request_id
    where q.id = p_quote_id
        and r.customer_id = auth.uid();

    if not found then
        raise exception 'Select an accepted quotation from your request.'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(v_request_id::text, 0));

    select q.technician_id
    into v_technician_id
    from public.quotes q
    join public.service_requests r on r.id = q.request_id
    where q.id = p_quote_id
        and q.request_id = v_request_id
        and q.offer_status = 'accepted'
        and r.status = 'in_progress'
        and r.customer_id = auth.uid();

    if not found then
        raise exception 'Select an accepted quotation from your request.'
            using errcode = '42501';
    end if;

    if exists (
        select 1
        from public.bookings b
        where b.request_id = v_request_id
    ) then
        raise exception 'A booking already exists for this request.'
            using errcode = '23505';
    end if;

    insert into public.bookings (
        request_id,
        customer_id,
        technician_id,
        scheduled_date,
        status
    )
    values (
        v_request_id,
        auth.uid(),
        v_technician_id,
        p_scheduled_date,
        'pending'
    )
    returning * into v_booking;

    return to_jsonb(v_booking);
end;
$$;

revoke all on function public.create_technician_quote(
    uuid, numeric, numeric, date, text, text, text, text
) from public, anon;
revoke all on function public.accept_quote(uuid) from public, anon;
revoke all on function public.create_booking_from_quote(uuid, date) from public, anon;

grant execute on function public.create_technician_quote(
    uuid, numeric, numeric, date, text, text, text, text
) to authenticated;
grant execute on function public.accept_quote(uuid) to authenticated;
grant execute on function public.create_booking_from_quote(uuid, date) to authenticated;

notify pgrst, 'reload schema';
