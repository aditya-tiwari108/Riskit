import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

it('enforces room privacy and atomic join/version checks in PostgreSQL', async () => {
  const db = new PGlite();
  const host = '10000000-0000-4000-8000-000000000001';
  const guest = '10000000-0000-4000-8000-000000000002';
  const outsider = '10000000-0000-4000-8000-000000000003';
  const roomId = '20000000-0000-4000-8000-000000000001';
  const requestId = '30000000-0000-4000-8000-000000000001';
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${host}'), ('${guest}'), ('${outsider}');`);
    await db.exec(readFileSync('supabase/schemas/rooms.sql', 'utf8'));
    const room = { id: roomId, hostId: host, inviteHash: 'secret-hash', status: 'lobby', version: 0, settings: { privateRoom: true, maxPlayers: 2 }, map: {}, state: null, seats: [{ id: '40000000-0000-4000-8000-000000000001', userId: host, name: 'Host', isBot: false }] };
    await db.exec('set role service_role');
    await db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify(room)]);
    const listing = await db.query<{ rooms: unknown[] }>('select public.riskit_list_public_rooms() as rooms');
    expect(listing.rows[0].rooms).toEqual([]);
    await expect(db.query('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4)', [roomId, guest, 'Guest', 'wrong'])).rejects.toThrow();
    const joined = await db.query<{ room: typeof room }>('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4) as room', [roomId, guest, 'Guest', 'secret-hash']);
    const next = { ...joined.rows[0].room, status: 'playing', version: 2 };
    const save = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 1, JSON.stringify(next), requestId]);
    expect(save.rows[0].result).toBe('saved');
    const duplicate = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 1, JSON.stringify(next), requestId]);
    expect(duplicate.rows[0].result).toBe('duplicate');
    const conflict = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 1, JSON.stringify(next), '30000000-0000-4000-8000-000000000002']);
    expect(conflict.rows[0].result).toBe('conflict');
    const otherRoomId = '20000000-0000-4000-8000-000000000002';
    await db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify({ ...room, id: otherRoomId })]);
    await db.query('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4)', [otherRoomId, guest, 'Guest', 'secret-hash']);
    await db.query('select public.riskit_leave_lobby($1::uuid,$2::uuid)', [otherRoomId, host]);
    const transferred = await db.query<{ room: { hostId: string } }>('select room from public.riskit_rooms where id=$1::uuid', [otherRoomId]);
    expect(transferred.rows[0].room.hostId).toBe(guest);
    await db.exec('reset role; set role authenticated');
    await db.exec(`set request.jwt.claim.sub = '${guest}'`);
    expect((await db.query('select * from public.riskit_updates')).rows).toHaveLength(2);
    await expect(db.query('select * from public.riskit_rooms')).rejects.toThrow();
    await db.exec(`set request.jwt.claim.sub = '${outsider}'`);
    expect((await db.query('select * from public.riskit_updates')).rows).toHaveLength(0);
    await expect(db.query('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4)', [roomId, outsider, 'Outsider', 'secret-hash'])).rejects.toThrow();
  } finally { await db.close(); }
}, 30000);
