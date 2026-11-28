-- Fix uuid = text operator mismatch in prevent_duplicate_event_registration trigger function
CREATE OR REPLACE FUNCTION public.prevent_duplicate_event_registration()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  new_event_ids text[];
begin
  -- Extract event IDs (top-level keys) from the new row's cart JSON
  select array_agg(key) into new_event_ids
  from jsonb_object_keys(new.cart) as key;

  if new_event_ids is null then
    return new;
  end if;

  -- Block if already approved for any of these events
  if exists (
    select 1
    from "ConfirmedEvent" ce
    join "SubmittedTransaction" st on st.token = ce.token
    where st.email = new.email
      and ce.id::text = any(new_event_ids)
  ) then
    raise exception 'DUPLICATE_REGISTRATION: already confirmed for one or more events in this cart';
  end if;

  -- Block if a pending (unresolved) submission already covers any of these events
  if exists (
    select 1
    from "SubmittedTransaction" st
    where st.email = new.email
      and st.approved = false
      and st.rejected = false
      and st.cart ?| new_event_ids
  ) then
    raise exception 'DUPLICATE_REGISTRATION: a pending registration already exists for one or more events in this cart';
  end if;

  return new;
end;
$function$;
