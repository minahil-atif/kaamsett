-- Add the booking status RPC against verified bookings columns.
-- Uses invoker permissions and leaves existing grants and RLS policies intact.

create or replace function public.update_booking_status(
    p_booking_id uuid,
    p_new_status text
)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
    v_role text;
    v_current_status text;
    v_updated_rows integer;
begin
    if auth.uid() is null then
        raise exception 'Sign in before updating a booking.'
            using errcode = '28000';
    end if;

    select p.role
    into v_role
    from public.profiles p
    where p.id = auth.uid();

    if v_role is distinct from 'technician' then
        raise exception 'Only technician accounts can update bookings.'
            using errcode = '42501';
    end if;

    select b.status
    into v_current_status
    from public.bookings b
    where b.id = p_booking_id
        and b.technician_id = auth.uid()
    for update;

    if not found then
        raise exception 'This booking is not assigned to your account.'
            using errcode = '42501';
    end if;

    if not (
        (v_current_status = 'pending' and p_new_status = 'confirmed')
        or (v_current_status = 'confirmed' and p_new_status = 'completed')
    ) then
        raise exception 'This booking cannot transition to that status.'
            using errcode = '22023';
    end if;

    update public.bookings
    set status = p_new_status
    where id = p_booking_id
        and technician_id = auth.uid();

    get diagnostics v_updated_rows = row_count;
    if v_updated_rows <> 1 then
        raise exception 'The booking status could not be updated under the current database policies.'
            using errcode = '42501';
    end if;
end;
$$;

revoke all on function public.update_booking_status(uuid, text) from public, anon;
grant execute on function public.update_booking_status(uuid, text) to authenticated;

notify pgrst, 'reload schema';
