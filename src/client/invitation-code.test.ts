import { describe, expect, it } from 'vitest';
import { decodeInvitation, encodeInvitation, parseInvitationHash } from './invitation-code';

describe('compact invitations', () => {
  const roomId = 'd6d98c61-9cb3-4b41-92c5-7991139023f6';
  it.each(['0123456789abcdef01234567', '0123456789abcdef0123456789abcdef0123456789abcdef'])('round trips new and existing secrets', (secret) => {
    const encoded = encodeInvitation(roomId, secret);
    expect(decodeInvitation(encoded)).toEqual({ roomId, secret });
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded.length).toBeLessThan(roomId.length + secret.length);
  });
  it('rejects malformed codes', () => {
    expect(decodeInvitation('not-valid!')).toBeNull();
    expect(decodeInvitation('AAAA')).toBeNull();
  });
  it('accepts both compact and previously shared links', () => {
    const secret = '0123456789abcdef0123456789abcdef0123456789abcdef';
    expect(parseInvitationHash(`#room=${roomId}&invite=${secret}`)).toEqual({ roomId, secret });
    expect(parseInvitationHash(`#r=${encodeInvitation(roomId, secret)}`)).toEqual({ roomId, secret });
    expect(parseInvitationHash('#room=invalid&invite=bad')).toBeNull();
  });
});
