create function public.museum_reserve_empty(
  p_museum uuid, p_hash text, p_slot smallint, p_kind text, p_bytes integer, p_poster integer, p_caption text
) returns uuid language plpgsql set search_path = '' as $$
begin
  -- Match the lock order used by museum_reserve before checking the slot.
  perform pg_advisory_xact_lock(41850027);
  perform 1 from public.museums
    where id = p_museum and edit_hash = p_hash and expires_at > clock_timestamp() for update;
  if not found then raise exception 'EDIT_DENIED'; end if;

  if exists (
    select from public.museum_uploads where museum_id = p_museum and slot = p_slot and state = 'ready'
  ) then
    raise exception 'FRAME_OCCUPIED';
  end if;

  return public.museum_reserve(p_museum, p_hash, p_slot, p_kind, p_bytes, p_poster, p_caption);
end;
$$;
revoke execute on function public.museum_reserve_empty(uuid,text,smallint,text,integer,integer,text) from public, anon, authenticated;
grant execute on function public.museum_reserve_empty(uuid,text,smallint,text,integer,integer,text) to service_role;
