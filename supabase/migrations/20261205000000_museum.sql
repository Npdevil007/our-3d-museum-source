create table public.museums (
  id uuid primary key default gen_random_uuid(),
  view_token uuid not null unique default gen_random_uuid(),
  edit_hash text not null,
  title text not null check (char_length(title) between 1 and 80),
  creator text not null default '' check (char_length(creator) <= 100),
  recipient text not null default '' check (char_length(recipient) <= 100),
  note text not null default '' check (char_length(note) <= 1000),
  theme text not null default 'amber' check (theme in ('amber', 'sage')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '360 hours'),
  published boolean not null default false
);
create index museums_by_expiry on public.museums (expires_at);

create table public.museum_uploads (
  id uuid primary key default gen_random_uuid(),
  museum_id uuid not null references public.museums on delete cascade,
  slot smallint not null check (slot between 1 and 15),
  kind text not null check (kind in ('image', 'video')),
  bytes integer not null check (
    bytes > 0 and bytes <= case kind when 'image' then 15000000 else 20000000 end
  ),
  poster_bytes integer not null default 0 check (poster_bytes between 0 and 300000),
  caption text not null default '' check (char_length(caption) <= 250),
  state text not null default 'pending' check (state in ('pending', 'ready', 'discarded')),
  created_at timestamptz not null default now(),
  check ((kind = 'video') = (poster_bytes > 0))
);
create unique index one_ready_item_per_slot on public.museum_uploads(museum_id, slot) where state = 'ready';
create unique index one_upload_in_progress_per_slot on public.museum_uploads(museum_id, slot) where state = 'pending';
create index uploads_by_museum on public.museum_uploads(museum_id);

create schema museum_private;
revoke all on schema museum_private from public, anon, authenticated;
grant usage on schema museum_private to service_role;
create table museum_private.settings (
  name text primary key,
  secret text not null
);
revoke all on museum_private.settings from public, anon, authenticated;
grant select on museum_private.settings to service_role;
insert into museum_private.settings (name, secret)
values
  ('rate', gen_random_uuid()::text || gen_random_uuid()::text),
  ('maintenance', gen_random_uuid()::text || gen_random_uuid()::text);

create function public.museum_authorize_maintenance(p_token text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(
    (select sha256(convert_to(secret, 'UTF8')) = sha256(convert_to(p_token, 'UTF8'))
     from museum_private.settings where name = 'maintenance'),
    false
  );
$$;
revoke execute on function public.museum_authorize_maintenance(text) from public, anon, authenticated;
grant execute on function public.museum_authorize_maintenance(text) to service_role;

create table public.museum_rate_limits (
  scope text not null,
  ip_hash text not null,
  bucket timestamptz not null,
  hits integer not null,
  primary key (scope, ip_hash, bucket)
);

alter table public.museums enable row level security;
alter table public.museum_uploads enable row level security;
alter table public.museum_rate_limits enable row level security;
revoke all on public.museums, public.museum_uploads, public.museum_rate_limits from anon, authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('museum-media', 'museum-media', false, 20000000, array['image/webp', 'video/mp4']);

create function public.museum_rate(p_scope text, p_ip text, p_limit integer)
returns boolean language sql set search_path = '' as $$
  insert into public.museum_rate_limits as rates
    select p_scope, encode(sha256(convert_to(secret || ':' || p_ip, 'UTF8')), 'hex'), date_trunc('hour', now()), 1
    from museum_private.settings where name = 'rate'
  on conflict (scope, ip_hash, bucket) do update set hits = rates.hits + 1
  returning hits <= p_limit;
$$;

create function public.museum_reserve(
  p_museum uuid, p_hash text, p_slot smallint, p_kind text, p_bytes integer, p_poster integer, p_caption text
) returns uuid language plpgsql set search_path = '' as $$
declare
  upload_id uuid;
begin
  perform pg_advisory_xact_lock(41850027);
  perform 1 from public.museums
    where id = p_museum and edit_hash = p_hash and expires_at > clock_timestamp() for update;
  if not found then raise exception 'EDIT_DENIED'; end if;

  if p_kind = 'video' and (
    select count(distinct slot) from public.museum_uploads
    where museum_id = p_museum and slot <> p_slot and kind = 'video' and state in ('ready', 'pending')
  ) >= 5 then raise exception 'VIDEO_LIMIT'; end if;

  if (select coalesce(sum(bytes + poster_bytes), 0) from public.museum_uploads)
    + p_bytes + p_poster > 750000000 then raise exception 'STORAGE_FULL'; end if;

  insert into public.museum_uploads(museum_id, slot, kind, bytes, poster_bytes, caption)
  values (p_museum, p_slot, p_kind, p_bytes, p_poster, p_caption)
  returning id into upload_id;
  return upload_id;
end;
$$;

create function public.museum_finish(p_museum uuid, p_hash text, p_upload uuid)
returns void language plpgsql set search_path = '' as $$
declare
  target_slot smallint;
begin
  perform 1 from public.museums
    where id = p_museum and edit_hash = p_hash and expires_at > clock_timestamp() for update;
  if not found then raise exception 'EDIT_DENIED'; end if;

  select slot into target_slot from public.museum_uploads
  where id = p_upload and museum_id = p_museum and state = 'pending' for update;
  if not found then raise exception 'UPLOAD_NOT_PENDING'; end if;

  update public.museum_uploads set state = 'discarded'
    where museum_id = p_museum and slot = target_slot and state = 'ready';
  update public.museum_uploads set state = 'ready' where id = p_upload;
end;
$$;

create function public.museum_item(
  p_museum uuid, p_hash text, p_slot smallint, p_caption text, p_remove boolean
) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.museums
    where id = p_museum and edit_hash = p_hash and expires_at > clock_timestamp() for update;
  if not found then raise exception 'EDIT_DENIED'; end if;
  update public.museum_uploads
    set caption = case when p_remove then caption else p_caption end,
        state = case when p_remove then 'discarded' else 'ready' end
    where museum_id = p_museum and slot = p_slot and state = 'ready';
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
end;
$$;

revoke execute on function public.museum_rate(text,text,integer) from public, anon, authenticated;
revoke execute on function public.museum_reserve(uuid,text,smallint,text,integer,integer,text) from public, anon, authenticated;
revoke execute on function public.museum_finish(uuid,text,uuid) from public, anon, authenticated;
revoke execute on function public.museum_item(uuid,text,smallint,text,boolean) from public, anon, authenticated;
grant execute on function public.museum_rate(text,text,integer) to service_role;
grant execute on function public.museum_reserve(uuid,text,smallint,text,integer,integer,text) to service_role;
grant execute on function public.museum_finish(uuid,text,uuid) to service_role;
grant execute on function public.museum_item(uuid,text,smallint,text,boolean) to service_role;

grant select, insert, update, delete on public.museums, public.museum_uploads, public.museum_rate_limits to service_role;

create function public.museum_move(p_museum uuid, p_hash text, p_from smallint, p_to smallint)
returns void language plpgsql set search_path = '' as $$
declare
  source_id uuid;
  target_id uuid;
begin
  perform 1 from public.museums
    where id = p_museum and edit_hash = p_hash and expires_at > clock_timestamp() for update;
  if not found then raise exception 'EDIT_DENIED'; end if;
  if p_to not between 1 and 15 or p_to = p_from then raise exception 'INVALID_SLOT'; end if;
  if exists (select from public.museum_uploads
    where museum_id = p_museum and slot in (p_from, p_to) and state = 'pending')
  then raise exception 'UPLOAD_IN_PROGRESS'; end if;
  select id into source_id from public.museum_uploads
    where museum_id = p_museum and slot = p_from and state = 'ready';
  if source_id is null then raise exception 'ITEM_NOT_FOUND'; end if;
  select id into target_id from public.museum_uploads
    where museum_id = p_museum and slot = p_to and state = 'ready';
  update public.museum_uploads set state = 'discarded' where id = source_id;
  update public.museum_uploads set slot = p_from where id = target_id;
  update public.museum_uploads set slot = p_to, state = 'ready' where id = source_id;
end;
$$;
revoke execute on function public.museum_move(uuid,text,smallint,smallint) from public, anon, authenticated;
grant execute on function public.museum_move(uuid,text,smallint,smallint) to service_role;
