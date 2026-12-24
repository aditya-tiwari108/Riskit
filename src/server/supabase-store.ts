import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublicRoom, RoomStore, StoredRoom } from './rooms';
import { RoomCreationLimit, RoomIdConflict } from './rooms.ts';

/** Service-role client only. Never import or instantiate this adapter in browser code. */
export class SupabaseRoomStore implements RoomStore {
  constructor(private readonly db: SupabaseClient) {}

  async create(room: StoredRoom) {
    const { error } = await this.db.rpc('riskit_create_room', { p_room: room });
    if (error?.code === '23505') throw new RoomIdConflict();
    if (error?.code === 'P0001' && error.message === 'No inactive room to recycle') throw new RoomCreationLimit();
    if (error?.code === 'P0001' && error.message === 'Room creation limit reached') throw new RoomCreationLimit('daily');
    if (error) throw new Error('Could not create the room.');
  }

  async load(id: string): Promise<StoredRoom | null> {
    const { data, error } = await this.db.from('riskit_rooms').select('room').eq('id', id).maybeSingle();
    if (error) throw new Error('Could not load the room.');
    return data ? data.room as StoredRoom : null;
  }

  async listPublic(): Promise<PublicRoom[]> {
    const { data, error } = await this.db.rpc('riskit_list_public_rooms');
    if (error) throw new Error('Could not list rooms.');
    return data as PublicRoom[];
  }

  async join(id: string, userId: string, name: string, inviteHash: string | null): Promise<StoredRoom> {
    const { data, error } = await this.db.rpc('riskit_join_room', { p_room_id: id, p_user_id: userId, p_name: name, p_invite_hash: inviteHash });
    if (error || !data) throw new Error('Room unavailable or invitation invalid.');
    return data as StoredRoom;
  }
  async leaveRoom(id: string, userId: string): Promise<void> {
    const { error } = await this.db.rpc('riskit_leave_room', { p_room_id: id, p_user_id: userId });
    if (error) throw new Error('Could not leave the room.');
  }

  async trackConnection(id: string, userId: string, connectionId: string, closed: boolean): Promise<void> {
    const { error } = await this.db.rpc('riskit_track_room_connection', { p_room_id: id, p_user_id: userId, p_connection_id: connectionId, p_closed: closed });
    if (error) throw new Error('Could not update the room connection.');
  }

  async hasRequest(id: string, requestId: string) {
    const { data, error } = await this.db.from('riskit_requests').select('request_id')
      .eq('room_id', id).eq('request_id', requestId).maybeSingle();
    if (error) throw new Error('Could not verify the previous request.');
    return Boolean(data);
  }

  async compareAndSwap(id: string, expectedVersion: number, next: StoredRoom, requestId: string): Promise<'saved' | 'conflict' | 'duplicate'> {
    const { data, error } = await this.db.rpc('riskit_save_room', { p_room_id: id, p_expected_version: expectedVersion, p_room: next, p_request_id: requestId });
    if (error || !['saved', 'conflict', 'duplicate'].includes(data)) throw new Error('Could not save the room.');
    return data;
  }
}
