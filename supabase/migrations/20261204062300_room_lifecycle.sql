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
  if waiting then delete from public.riskit_members where room_id = p_room_id and user_id = p_user_id; end if;
  update public.riskit_rooms set room = current_room, host_id = (current_room->>'hostId')::uuid, version = current_version + 1, updated_at = now() where id = p_room_id;
  update public.riskit_updates set version = current_version + 1, updated_at = now() where room_id = p_room_id;
end;
$$;

create or replace function public.riskit_leave_lobby(p_room_id uuid, p_user_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select public.riskit_leave_room(p_room_id, p_user_id);
$$;

revoke all on function public.riskit_leave_lobby(uuid, uuid), public.riskit_leave_room(uuid, uuid) from public, anon, authenticated;
grant execute on function public.riskit_leave_lobby(uuid, uuid), public.riskit_leave_room(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
