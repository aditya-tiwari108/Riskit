import { z } from 'zod';
import { transportModes, type BoardMap } from './types.ts';
import { maxBoardSpaces, minBoardSpaces, validBoardSize } from './board-geometry.ts';

const id = z.string().max(100);
const integer = z.number().int().min(-1000000).max(1000000);
const percent = z.number().int().min(0).max(100);
const flag = z.string().regex(/^[A-Z]{2}$/).optional();
const visual = { flag, tileColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional() };
const space = z.discriminatedUnion('type', [
  z.object({ id, ...visual, type: z.literal(['start', 'jail', 'parking', 'go-to-jail']), name: z.string().max(100) }),
  z.object({ id, ...visual, type: z.literal('property'), name: z.string().max(100), setId: id, price: integer, rent: z.tuple([integer, integer, integer, integer, integer, integer]) }),
  z.object({ id, ...visual, type: z.literal('station'), name: z.string().max(100), price: integer, rents: z.array(integer).min(1).max(40).optional(), mode: z.enum(transportModes).optional() }),
  z.object({ id, ...visual, type: z.literal('utility'), name: z.string().max(100), price: integer, multipliers: z.tuple([integer, integer]).optional() }),
  z.object({ id, ...visual, type: z.literal('rebate'), name: z.string().max(100), amount: integer }),
  z.object({ id, ...visual, type: z.literal('tax'), name: z.string().max(100), amount: integer.optional(), cashRate: z.tuple([percent, percent]).optional() })
    .refine(({ amount, cashRate }) => cashRate ? amount === undefined && cashRate[0] <= cashRate[1] : amount !== undefined),
  z.object({ id, ...visual, type: z.literal('card'), name: z.string().max(100), deckId: id }),
]);
const effect = z.discriminatedUnion('type', [
  z.object({ type: z.literal(['collect', 'pay', 'pay-each', 'collect-from-each']), amount: integer }),
  z.object({ type: z.literal('move-to'), spaceId: id, collectStart: z.boolean() }),
  z.object({ type: z.literal('move-nearest'), target: z.literal(['station', 'utility']), specialRent: z.boolean() }),
  z.object({ type: z.literal('move-by'), spaces: integer }),
  z.object({ type: z.literal('go-to-jail') }), z.object({ type: z.literal('get-out-of-jail') }),
  z.object({ type: z.literal('repairs'), house: integer, hotel: integer }),
]);
const schema = z.object({
  version: z.literal(1), name: z.string().max(100), description: z.string().max(1000),
  theme: z.object({ board: z.string().regex(/^#[0-9a-f]{6}$/i), accent: z.string().regex(/^#[0-9a-f]{6}$/i), tileArt: z.literal('gorakhpur-postcards').optional(), showPropertySets: z.boolean().optional() }),
  startCash: integer, salary: integer,
  spaces: z.array(space).min(minBoardSpaces).max(maxBoardSpaces).refine((spaces) => validBoardSize(spaces.length)),
  sets: z.array(z.object({ id, name: z.string().max(100), color: z.string().regex(/^#[0-9a-f]{6}$/i), houseCost: integer })).max(20),
  decks: z.array(z.object({ id, name: z.string().max(100), cards: z.array(z.object({ id, text: z.string().max(200), effect })).max(100) })).max(10),
});

export function parseMap(value: unknown): BoardMap | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data as BoardMap : null;
}
