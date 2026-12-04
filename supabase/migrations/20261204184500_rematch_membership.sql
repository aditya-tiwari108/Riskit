-- Keep returning players and room memberships in sync when a finished match reopens.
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
