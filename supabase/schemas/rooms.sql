-- Server-only room state. Browser roles can read only their membership and a version notification.
create table if not exists public.riskit_rooms (
  id uuid primary key,
  host_id uuid not null references auth.users(id) on delete cascade,
  version bigint not null default 0 check (version >= 0),
  room jsonb not null check (jsonb_typeof(room) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists riskit_rooms_host_created_idx on public.riskit_rooms (host_id, created_at desc);
create index if not exists riskit_rooms_public_lobby_idx on public.riskit_rooms (updated_at desc)
  where room->>'status' = 'lobby' and room->'settings'->>'privateRoom' = 'false';

create table if not exists public.riskit_members (
  room_id uuid not null references public.riskit_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (room_id, user_id)
);
create index if not exists riskit_members_user_idx on public.riskit_members (user_id, room_id);

create table if not exists public.riskit_room_connections (
  room_id uuid not null,
  user_id uuid not null,
  connection_id uuid not null,
  closed_at timestamptz,
  primary key (room_id, user_id, connection_id),
  foreign key (room_id, user_id) references public.riskit_members(room_id, user_id) on delete cascade
);
alter table public.riskit_room_connections enable row level security;
revoke all on public.riskit_room_connections from public, anon, authenticated;
grant select, insert, update, delete on public.riskit_room_connections to service_role;

create table if not exists public.riskit_updates (
  room_id uuid primary key references public.riskit_rooms(id) on delete cascade,
  version bigint not null check (version >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.riskit_requests (
  room_id uuid not null references public.riskit_rooms(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (room_id, request_id)
);

alter table public.riskit_rooms enable row level security;
alter table public.riskit_members enable row level security;
alter table public.riskit_updates enable row level security;
alter table public.riskit_requests enable row level security;

revoke all on public.riskit_rooms, public.riskit_members, public.riskit_updates, public.riskit_requests from public, anon, authenticated;
grant select, insert, update, delete on public.riskit_rooms, public.riskit_members, public.riskit_updates, public.riskit_requests to service_role;
grant select on public.riskit_members, public.riskit_updates to authenticated;

drop policy if exists riskit_members_self on public.riskit_members;
create policy riskit_members_self on public.riskit_members for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists riskit_updates_member on public.riskit_updates;
create policy riskit_updates_member on public.riskit_updates for select to authenticated
  using (exists (select 1 from public.riskit_members m where m.room_id = riskit_updates.room_id and m.user_id = (select auth.uid())));

create or replace function public.riskit_create_room(p_room jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare room_id uuid := (p_room->>'id')::uuid; host uuid := (p_room->>'hostId')::uuid; reusable_room uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(host::text, 0));
  if p_room->>'status' <> 'lobby' or (p_room->>'version')::bigint <> 0 or jsonb_array_length(p_room->'seats') <> 1 or p_room->'seats'->0->>'userId' <> host::text then
    raise exception 'Invalid room';
  end if;
  if exists (select 1 from public.riskit_rooms r where r.host_id = host offset 9 limit 1) then
    select r.id into reusable_room from public.riskit_rooms r
    where r.host_id = host and (
      r.room->'state'->>'phase' = 'finished'
      or r.updated_at <= now() - interval '1 day'
      or (
        (r.room->>'status' = 'lobby' or r.updated_at <= now() - interval '30 minutes')
        and not exists (select 1 from jsonb_array_elements(r.room->'seats') s
          where s->>'userId' is not null and s->>'userId' <> host::text and s->>'away' is distinct from 'true')
      )
    ) order by r.created_at, r.id limit 1 for update;
    if reusable_room is null then raise exception 'No inactive room to recycle'; end if;
    delete from public.riskit_rooms r where r.id = reusable_room;
  end if;
  insert into public.riskit_rooms (id, host_id, room) values (room_id, host, p_room);
  insert into public.riskit_members (room_id, user_id) values (room_id, host);
  insert into public.riskit_updates (room_id, version) values (room_id, 0);
end;
$$;

create or replace function public.riskit_join_room(p_room_id uuid, p_user_id uuid, p_name text, p_invite_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare current_room jsonb; current_version bigint; new_seat jsonb; away_seat text;
begin
  select r.room, r.version into current_room, current_version from public.riskit_rooms r where r.id = p_room_id for update;
  if current_room is null or ((current_room->'settings'->>'privateRoom')::boolean and (p_invite_hash is null or current_room->>'inviteHash' <> p_invite_hash)) then
    raise exception 'Room unavailable';
  end if;
  if exists (select 1 from public.riskit_members m where m.room_id = p_room_id and m.user_id = p_user_id) then
    select (s.ordinality - 1)::text into away_seat
      from jsonb_array_elements(current_room->'seats') with ordinality as s(value, ordinality)
      where s.value->>'userId' = p_user_id::text and s.value->>'away' = 'true';
    if away_seat is null then return current_room; end if;
    current_room := current_room #- array['seats', away_seat, 'away'];
  else
    if current_room->>'status' <> 'lobby' or jsonb_array_length(current_room->'seats') >= (current_room->'settings'->>'maxPlayers')::integer or length(trim(p_name)) not between 1 and 30 then
      raise exception 'Room unavailable';
    end if;
    new_seat := jsonb_build_object('id', gen_random_uuid(), 'userId', p_user_id, 'name', trim(p_name), 'isBot', false);
    current_room := jsonb_set(current_room, '{seats}', (current_room->'seats') || jsonb_build_array(new_seat));
    insert into public.riskit_members (room_id, user_id) values (p_room_id, p_user_id);
  end if;
  current_room := jsonb_set(current_room, '{version}', to_jsonb(current_version + 1));
  update public.riskit_rooms set room = current_room, version = current_version + 1, updated_at = now() where id = p_room_id;
  update public.riskit_updates set version = current_version + 1, updated_at = now() where room_id = p_room_id;
  return current_room;
end;
$$;

create or replace function public.riskit_save_room(p_room_id uuid, p_expected_version bigint, p_room jsonb, p_request_id uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare current_room jsonb; current_version bigint;
begin
  select r.room, r.version into current_room, current_version from public.riskit_rooms r where r.id = p_room_id for update;
  if current_room is null then return 'conflict'; end if;
  if exists (select 1 from public.riskit_requests req where req.room_id = p_room_id and req.request_id = p_request_id) then return 'duplicate'; end if;
  if current_version <> p_expected_version then return 'conflict'; end if;
  if (p_room->>'id')::uuid is distinct from p_room_id or (p_room->>'version')::bigint is distinct from current_version + 1 or p_room->'hostId' is distinct from current_room->'hostId' or p_room->'inviteHash' is distinct from current_room->'inviteHash' then
    raise exception 'Invalid room update';
  end if;
  if (p_room->'settings' is distinct from current_room->'settings' or p_room->'map' is distinct from current_room->'map') and
     (current_room->>'status' <> 'lobby' or p_room->>'status' <> 'lobby' or p_room->'seats' is distinct from current_room->'seats' or p_room->'state' is distinct from current_room->'state') then
    raise exception 'Invalid room update';
  end if;
  if current_room->>'status' = 'playing' and p_room->>'status' = 'lobby' then
    if current_room->'state'->>'phase' is distinct from 'finished' or p_room->'state' is distinct from 'null'::jsonb then
      raise exception 'Invalid rematch';
    end if;
    delete from public.riskit_members m
      where m.room_id = p_room_id
        and m.user_id in (
          select (seat->>'userId')::uuid from jsonb_array_elements(current_room->'seats') seat where seat->>'away' = 'true'
        )
        and not exists (
          select 1 from jsonb_array_elements(p_room->'seats') seat where seat->>'userId' = m.user_id::text
        );
  end if;
  insert into public.riskit_requests (room_id, request_id) values (p_room_id, p_request_id);
  update public.riskit_rooms set room = p_room, version = current_version + 1, updated_at = now() where id = p_room_id;
  update public.riskit_updates set version = current_version + 1, updated_at = now() where room_id = p_room_id;
  return 'saved';
end;
$$;

create or replace function public.riskit_leave_room(p_room_id uuid, p_user_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare current_room jsonb; current_version bigint; remaining jsonb; next_host text; waiting boolean;
begin
  select r.room, r.version into current_room, current_version from public.riskit_rooms r where r.id = p_room_id for update;
  if current_room is null then return; end if;
  if not exists (select 1 from public.riskit_members m where m.room_id = p_room_id and m.user_id = p_user_id) then raise exception 'Room unavailable'; end if;
  waiting := current_room->>'status' = 'lobby';
  select coalesce(jsonb_agg(
    case when item.value->>'userId' = p_user_id::text then item.value || '{"away": true}'::jsonb else item.value end
    order by item.ordinality), '[]'::jsonb) into remaining
    from jsonb_array_elements(current_room->'seats') with ordinality as item(value, ordinality)
    where not waiting or item.value->>'userId' is distinct from p_user_id::text;
  select item.value->>'userId' into next_host from jsonb_array_elements(remaining) with ordinality as item(value, ordinality)
    where item.value->>'userId' is not null and item.value->>'away' is distinct from 'true' order by item.ordinality limit 1;
  if next_host is null then delete from public.riskit_rooms where id = p_room_id; return; end if;
  if remaining = current_room->'seats' then return; end if;
  current_room := jsonb_set(current_room, '{seats}', remaining);
  if waiting and current_room->>'hostId' = p_user_id::text then current_room := jsonb_set(current_room, '{hostId}', to_jsonb(next_host)); end if;
  current_room := jsonb_set(current_room, '{version}', to_jsonb(current_version + 1));
  if waiting then delete from public.riskit_members where room_id = p_room_id and user_id = p_user_id;
  else update public.riskit_room_connections set closed_at = now() where room_id = p_room_id and user_id = p_user_id and closed_at is null;
  end if;
  update public.riskit_rooms set room = current_room, host_id = (current_room->>'hostId')::uuid, version = current_version + 1, updated_at = now() where id = p_room_id;
  update public.riskit_updates set version = current_version + 1, updated_at = now() where room_id = p_room_id;
end;
$$;

create or replace function public.riskit_leave_lobby(p_room_id uuid, p_user_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select public.riskit_leave_room(p_room_id, p_user_id);
$$;

create or replace function public.riskit_list_public_rooms()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', listed.id, 'hostName', listed.room->'seats'->0->>'name',
    'mapName', listed.room->'map'->>'name', 'players', jsonb_array_length(listed.room->'seats'),
    'maxPlayers', (listed.room->'settings'->>'maxPlayers')::integer
  )), '[]'::jsonb)
  from (
    select r.id, r.room from public.riskit_rooms r
    where r.room->>'status' = 'lobby' and r.room->'settings'->>'privateRoom' = 'false'
      and jsonb_array_length(r.room->'seats') < (r.room->'settings'->>'maxPlayers')::integer
      and r.updated_at > now() - interval '1 day'
    order by r.updated_at desc limit 50
  ) listed;
$$;

revoke all on function public.riskit_create_room(jsonb), public.riskit_join_room(uuid, uuid, text, text), public.riskit_save_room(uuid, bigint, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.riskit_create_room(jsonb), public.riskit_join_room(uuid, uuid, text, text), public.riskit_save_room(uuid, bigint, jsonb, uuid) to service_role;
revoke all on function public.riskit_list_public_rooms() from public, anon, authenticated;
grant execute on function public.riskit_list_public_rooms() to service_role;
revoke all on function public.riskit_leave_lobby(uuid, uuid), public.riskit_leave_room(uuid, uuid) from public, anon, authenticated;
grant execute on function public.riskit_leave_lobby(uuid, uuid), public.riskit_leave_room(uuid, uuid) to service_role;

create or replace function public.riskit_track_room_connection(p_room_id uuid, p_user_id uuid, p_connection_id uuid, p_closed boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.riskit_rooms r
    where r.id = p_room_id and exists(select 1 from public.riskit_members m where m.room_id = r.id and m.user_id = p_user_id)
      and exists(select 1 from jsonb_array_elements(r.room->'seats') s where s->>'userId' = p_user_id::text and s->>'away' is distinct from 'true')
    for update;
  if not found then return; end if;

  -- A close may arrive before its open. A late open cannot reopen the same document.
  insert into public.riskit_room_connections as c (room_id, user_id, connection_id, closed_at)
    values (p_room_id, p_user_id, p_connection_id, case when p_closed then now() else null end)
    on conflict (room_id, user_id, connection_id) do update set closed_at = excluded.closed_at
    where p_closed and c.closed_at is null;
  if found then update public.riskit_rooms set updated_at = now() where id = p_room_id; end if;
end;
$$;

create or replace function public.riskit_expire_closed_rooms()
returns integer language sql security invoker set search_path = '' as $$
  with removed as (
    delete from public.riskit_rooms where id in (
      select r.id from public.riskit_rooms r
      where r.updated_at <= now() - interval '15 minutes'
        and exists(select 1 from public.riskit_room_connections c where c.room_id = r.id)
        and (r.updated_at <= now() - interval '1 day' or not exists(
          select 1 from public.riskit_room_connections c where c.room_id = r.id and c.closed_at is null
        ))
      order by r.updated_at, r.id limit 100 for update skip locked
    ) returning id
  ) select count(*)::integer from removed;
$$;

revoke all on function public.riskit_track_room_connection(uuid, uuid, uuid, boolean), public.riskit_expire_closed_rooms() from public, anon, authenticated;
grant execute on function public.riskit_track_room_connection(uuid, uuid, uuid, boolean), public.riskit_expire_closed_rooms() to service_role;

-- Only the version notification is replicated; the secret room state is never broadcast.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'riskit_updates') then
    alter publication supabase_realtime add table public.riskit_updates;
  end if;
end;
$$;
