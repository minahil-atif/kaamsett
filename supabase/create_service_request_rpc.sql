-- Create the complaint RPC against the verified live service_requests columns.
-- Uses invoker permissions so existing grants and RLS policies remain enforced.

create or replace function public.create_service_request(
    p_ai_confidence_score integer,
    p_ai_predicted_category text,
    p_ai_urgency_level text,
    p_category text,
    p_city text,
    p_description text,
    p_exact_address text,
    p_neighborhood_area text,
    p_preferred_date date,
    p_preferred_time_slot text,
    p_title text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
    v_request public.service_requests;
begin
    if auth.uid() is null then
        raise exception 'Sign in before creating a service request.'
            using errcode = '28000';
    end if;

    if not exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
            and p.role = 'customer'
    ) then
        raise exception 'A customer profile is required to create a service request.'
            using errcode = '42501';
    end if;

    if nullif(trim(p_title), '') is null
        or nullif(trim(p_description), '') is null
        or nullif(trim(p_city), '') is null
        or nullif(trim(p_neighborhood_area), '') is null
        or nullif(trim(p_exact_address), '') is null then
        raise exception 'Complete all service request fields.'
            using errcode = '22023';
    end if;

    if p_ai_confidence_score is null
        or p_ai_confidence_score not between 0 and 100 then
        raise exception 'Confidence score must be between 0 and 100.'
            using errcode = '22023';
    end if;

    if coalesce(p_ai_urgency_level, '') not in ('low', 'medium', 'high') then
        raise exception 'Choose a valid urgency level.'
            using errcode = '22023';
    end if;

    if coalesce(p_category, '') not in (
        'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
    ) or coalesce(p_ai_predicted_category, '') not in (
        'Electrician', 'Plumber', 'AC Repair', 'Carpenter', 'Painter', 'Appliance Repair'
    ) then
        raise exception 'Choose a valid service category.'
            using errcode = '22023';
    end if;

    if coalesce(lower(trim(p_preferred_time_slot)), '') not in (
        'morning', 'afternoon', 'evening'
    ) then
        raise exception 'Choose a valid preferred time slot.'
            using errcode = '22023';
    end if;

    if p_preferred_date is null or p_preferred_date < current_date then
        raise exception 'Choose today or a future preferred date.'
            using errcode = '22023';
    end if;

    insert into public.service_requests (
        customer_id,
        title,
        description,
        category,
        city,
        status,
        preferred_date,
        preferred_time_slot,
        neighborhood_area,
        exact_address,
        ai_predicted_category,
        ai_confidence_score,
        ai_urgency_level
    )
    values (
        auth.uid(),
        trim(p_title),
        trim(p_description),
        p_category,
        trim(p_city),
        'open',
        p_preferred_date,
        lower(trim(p_preferred_time_slot)),
        trim(p_neighborhood_area),
        trim(p_exact_address),
        p_ai_predicted_category,
        p_ai_confidence_score,
        p_ai_urgency_level
    )
    returning * into v_request;

    return to_jsonb(v_request);
end;
$$;

revoke all on function public.create_service_request(
    integer, text, text, text, text, text, text, text, date, text, text
) from public, anon;
grant execute on function public.create_service_request(
    integer, text, text, text, text, text, text, text, date, text, text
) to authenticated;

notify pgrst, 'reload schema';
