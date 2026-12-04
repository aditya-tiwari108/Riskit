import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const host = '10000000-0000-4000-8000-000000000001';
const guest = '10000000-0000-4000-8000-000000000002';
const outsider = '10000000-0000-4000-8000-000000000003';
const roomId = '20000000-0000-4000-8000-000000000001';
const roomFixture = (id: string) => ({ id, hostId: host, inviteHash: 'secret-hash', status: 'lobby', version: 0, settings: { privateRoom: true, maxPlayers: 2 }, map: {}, state: null, seats: [{ id: '40000000-0000-4000-8000-000000000001', userId: host, name: 'Host', isBot: false, away: undefined as boolean | undefined }] });

async function initializeRooms(db: PGlite) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${host}'), ('${guest}'), ('${outsider}');`);
  await db.exec(readFileSync('supabase/schemas/rooms.sql', 'utf8'));
}

it('enforces room privacy and atomic join/version checks in PostgreSQL', async () => {
  const db = new PGlite();
  const requestId = '30000000-0000-4000-8000-000000000001';
  try {
    await initializeRooms(db);
    const room = roomFixture(roomId);
    await db.exec('set role service_role');
    await db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify(room)]);
    const listing = await db.query<{ rooms: unknown[] }>('select public.riskit_list_public_rooms() as rooms');
    expect(listing.rows[0].rooms).toEqual([]);
    await expect(db.query('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4)', [roomId, guest, 'Guest', 'wrong'])).rejects.toThrow();
    const joined = await db.query<{ room: typeof room }>('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4) as room', [roomId, guest, 'Guest', 'secret-hash']);
    const lobbyUpdate = { ...joined.rows[0].room, settings: { privateRoom: false, maxPlayers: 3 }, version: 2 };
    const lobbySave = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 1, JSON.stringify(lobbyUpdate), '30000000-0000-4000-8000-000000000003']);
    expect(lobbySave.rows[0].result).toBe('saved');
    await expect(db.query('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid)', [roomId, 2, JSON.stringify({ ...lobbyUpdate, status: 'playing', settings: room.settings, version: 3 }), '30000000-0000-4000-8000-000000000004'])).rejects.toThrow('Invalid room update');
    const next = { ...lobbyUpdate, status: 'playing', version: 3 };
    const save = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 2, JSON.stringify(next), requestId]);
    expect(save.rows[0].result).toBe('saved');
    const duplicate = await db.query<{ result: string }>('select public.riskit_save_room($1::uuid,$2,$3::jsonb,$4::uuid) as result', [roomId, 2, JSON.stringify(next), requestId]);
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
    await expect(db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, guest])).rejects.toThrow();
    await db.exec('reset role; set role service_role');
    await expect(db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, outsider])).rejects.toThrow();
    await db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, host]);
    const paused = await db.query<{ room: typeof room }>('select room from public.riskit_rooms where id=$1::uuid', [roomId]);
    expect(paused.rows[0].room.seats[0].away).toBe(true);
    expect(paused.rows[0].room.seats[1].away).toBeUndefined();
    const returned = await db.query<{ room: typeof room }>('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4) as room', [roomId, host, 'Host', 'secret-hash']);
    expect(returned.rows[0].room.seats[0].id).toBe(room.seats[0].id);
    expect(returned.rows[0].room.seats[0].away).toBeUndefined();
    await db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, guest]);
    await db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, host]);
    await db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, host]);
    expect((await db.query('select id from public.riskit_rooms where id=$1::uuid', [roomId])).rows).toHaveLength(0);
    expect((await db.query('select room_id from public.riskit_members where room_id=$1::uuid', [roomId])).rows).toHaveLength(0);
    expect((await db.query('select room_id from public.riskit_updates where room_id=$1::uuid', [roomId])).rows).toHaveLength(0);
  } finally { await db.close(); }
}, 30000);

it('reopens a finished room and lets previously departed players join again', async () => {
  const db = new PGlite();
  try {
    await initializeRooms(db);
    await db.exec(readFileSync('supabase/migrations/20261204184500_rematch_membership.sql', 'utf8'));
    await db.exec('set role service_role');
    const initial = roomFixture(roomId);
    await db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify(initial)]);
    const join = () => db.query<{ room: typeof initial }>('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4) as room', [roomId, guest, 'Guest', 'secret-hash']);
    const seated = (await join()).rows[0].room;
    const save = (version: number, room: object) => db.query<{ result: string }>(
      'select public.riskit_save_room($1::uuid,$2,$3::jsonb,gen_random_uuid()) as result', [roomId, version, JSON.stringify(room)],
    );
    const active = { ...seated, status: 'playing', state: { phase: 'roll' }, version: 2 };
    expect((await save(1, active)).rows[0].result).toBe('saved');
    await expect(save(2, { ...seated, version: 3 })).rejects.toThrow('Invalid rematch');
    expect((await save(2, { ...active, state: { phase: 'finished' }, version: 3 })).rows[0].result).toBe('saved');
    await db.query('select public.riskit_leave_room($1::uuid,$2::uuid)', [roomId, guest]);
    expect((await save(4, { ...initial, version: 5 })).rows[0].result).toBe('saved');
    const returned = (await join()).rows[0].room;
    expect(returned.seats).toHaveLength(2);
    expect(returned.seats[1].id).not.toBe(seated.seats[1].id);
    expect(returned.seats[0].id).toBe(initial.seats[0].id);
  } finally { await db.close(); }
}, 30000);

it('recycles one oldest unused room per creation and protects active games', async () => {
  const db = new PGlite();
  const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const create = (n: number) => db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify(roomFixture(id(n)))]);
  try {
    await initializeRooms(db);
    await db.exec(readFileSync('supabase/migrations/20261204062300_room_lifecycle.sql', 'utf8'));
    await db.exec('set role service_role');
    for (let n = 1; n <= 10; n++) {
      await create(n);
      await db.query("update public.riskit_rooms set created_at = now() - $2::integer * interval '1 minute' where id = $1::uuid", [id(n), 30 - n]);
    }
    await db.query('select public.riskit_join_room($1::uuid,$2::uuid,$3,$4)', [id(1), guest, 'Guest', 'secret-hash']);
    await db.query(`update public.riskit_rooms set room = jsonb_set(room, '{status}', '"playing"') where id=$1::uuid`, [id(2)]);
    await create(11);
    const after = (await db.query<{ id: string }>('select id from public.riskit_rooms order by id')).rows.map((row) => row.id);
    expect(after).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 11].map(id));
    await db.exec(`update public.riskit_rooms set room = jsonb_set(room, '{status}', '"playing"'), updated_at = now()`);
    await expect(create(12)).rejects.toThrow('No inactive room to recycle');
    expect((await db.query('select id from public.riskit_rooms')).rows).toHaveLength(10);
  } finally { await db.close(); }
}, 30000);

it('expires closed rooms after the grace period and keeps rooms with an open tab', async () => {
  const db = new PGlite();
  const untracked = '20000000-0000-4000-8000-000000000002';
  const first = '30000000-0000-4000-8000-000000000001';
  const second = '30000000-0000-4000-8000-000000000002';
  const track = (connection: string, closed: boolean) => db.query('select public.riskit_track_room_connection($1::uuid,$2::uuid,$3::uuid,$4)', [roomId, host, connection, closed]);
  const expire = async () => (await db.query<{ count: number }>('select public.riskit_expire_closed_rooms() as count')).rows[0].count;
  const age = (minutes: number) => db.query("update public.riskit_rooms set updated_at = now() - $2::integer * interval '1 minute' where id = $1::uuid", [roomId, minutes]);
  try {
    await initializeRooms(db);
    const migration = readFileSync('supabase/migrations/20261204063500_closed_room_cleanup.sql', 'utf8');
    await db.exec(migration.split('create extension if not exists pg_cron')[0]);
    await db.exec('set role service_role');
    for (const id of [roomId, untracked]) await db.query('select public.riskit_create_room($1::jsonb)', [JSON.stringify(roomFixture(id))]);
    await track(first, true);
    await track(first, false); // Reordered delivery cannot reopen the old tab.
    await age(14);
    expect(await expire()).toBe(0);
    await track(second, false);
    await age(16);
    expect(await expire()).toBe(0);
    await track(second, true);
    expect(await expire()).toBe(0);
    await age(16);
    expect(await expire()).toBe(1);
    expect((await db.query('select id from public.riskit_rooms')).rows).toEqual([{ id: untracked }]);
    expect((await db.query('select room_id from public.riskit_room_connections')).rows).toHaveLength(0);
  } finally { await db.close(); }
}, 30000);
