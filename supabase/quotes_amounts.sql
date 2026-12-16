-- Add priced-quotation fields to the existing public.quotes table.
-- Preserves existing rows and leaves all grants and RLS policies unchanged.

alter table public.quotes
    add column if not exists labor numeric(12, 2),
    add column if not exists material numeric(12, 2),
    add column if not exists total numeric(12, 2),
    add column if not exists offer_status text,
    add column if not exists available_date date,
    add column if not exists available_time text,
    add column if not exists service_area text,
    add column if not exists requirements text,
    add column if not exists message text;

do $$
begin
    if not exists (
        select 1
        from pg_catalog.pg_constraint
        where conrelid = 'public.quotes'::regclass
            and conname = 'kaamset_quotes_amounts_valid'
    ) then
        alter table public.quotes
            add constraint kaamset_quotes_amounts_valid
            check (
                (labor is null and material is null and total is null)
                or (
                    labor is not null
                    and material is not null
                    and total is not null
                    and labor >= 0
                    and material >= 0
                    and total = labor + material
                )
            );
    end if;
end;
$$;

do $$
begin
    if not exists (
        select 1
        from pg_catalog.pg_constraint
        where conrelid = 'public.quotes'::regclass
            and conname = 'kaamset_quote_offer_fields_valid'
    ) then
        alter table public.quotes
            add constraint kaamset_quote_offer_fields_valid
            check (
                (
                    offer_status is null
                    and available_date is null
                    and available_time is null
                    and service_area is null
                    and requirements is null
                    and message is null
                )
                or (
                    offer_status is not null
                    and offer_status in ('offered', 'accepted', 'not_selected')
                    and available_date is not null
                    and available_time is not null
                    and available_time in ('morning', 'afternoon', 'evening')
                    and service_area is not null
                    and length(trim(service_area)) between 1 and 100
                    and requirements is not null
                    and length(trim(requirements)) between 1 and 500
                    and (message is null or length(message) <= 500)
                )
            );
    end if;
end;
$$;

create index if not exists kaamset_quotes_request_offer_idx
    on public.quotes (request_id, offer_status, created_at desc);
create index if not exists kaamset_quotes_technician_idx
    on public.quotes (technician_id, created_at desc);

notify pgrst, 'reload schema';
