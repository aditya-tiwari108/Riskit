const alphabet = '23456789abcdefghijkmnpqrstuvwxyz';

export function newRoomCode(randomInt: (max: number) => number): string {
  return Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

export function normalizeRoomCode(value: string): string | null {
  const code = value.trim().toLowerCase();
  return code.length === 8 && [...code].every((character) => alphabet.includes(character)) ? code : null;
}

export function roomCodeFromPath(pathname: string): string | null {
  const match = /^\/join\/([^/]+)\/?$/.exec(pathname);
  return match ? normalizeRoomCode(match[1]) : null;
}
