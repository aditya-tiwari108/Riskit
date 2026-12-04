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

revoke all on function public.riskit_track_room_connection(uuid, uuid, uuid, boolean), public.riskit_expire_closed_rooms() from public, anon, authenticated;
grant execute on function public.riskit_track_room_connection(uuid, uuid, uuid, boolean), public.riskit_expire_closed_rooms() to service_role;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('riskit-expire-closed-rooms', '*/5 * * * *', 'select public.riskit_expire_closed_rooms();');

notify pgrst, 'reload schema';
