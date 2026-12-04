import { z } from 'zod';
import { auctionAction, auctionReady, autoPayDebt, buyProperty, changeBuilding, changeMortgage, declareBankruptcy, declineProperty, drawCard, endTurn, payJailFine, proposeTrade, resolveAuction, respondToTrade, reviewTrade, roll, secureRandomInt, sellSetBuildings, settleDebt, tradeAcceptanceAllowed, useJailCard, type GameState } from '../game/turns.ts';
import { stepBot } from '../game/bot.ts';
import { auctionBotOffer, maxAuctionBid } from '../game/auction.ts';
import { maxBoardSpaces } from '../game/board-geometry.ts';

const id = z.string().min(1).max(100);
const card = z.object({ deckId: id, cardId: id }).strict();
const trade = z.object({ to: id, giveCash: z.number().int().min(0).max(1000000), receiveCash: z.number().int().min(0).max(1000000), giveProperties: z.array(id).max(maxBoardSpaces), receiveProperties: z.array(id).max(maxBoardSpaces), giveCards: z.array(card).max(20), receiveCards: z.array(card).max(20) }).strict();
const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal(['roll', 'buy', 'decline', 'end', 'draw', 'pay-jail', 'settle-debt', 'bankrupt', 'concede']) }),
  z.strictObject({ type: z.literal('use-jail-card'), index: z.number().int().min(0).max(19) }),
  z.strictObject({ type: z.literal('building'), spaceId: id, delta: z.union([z.literal(1), z.literal(-1)]) }),
  z.strictObject({ type: z.literal('sell-set'), setId: id }),
  z.strictObject({ type: z.literal('mortgage'), spaceId: id, mortgage: z.boolean() }),
  z.strictObject({ type: z.literal('auction'), bid: z.number().int().min(1).max(maxAuctionBid).nullable(), auctionId: z.string().uuid().optional() }),
  z.strictObject({ type: z.literal('auction-ready'), auctionId: z.string().uuid() }),
  z.strictObject({ type: z.literal('propose-trade'), offer: trade }),
  z.strictObject({ type: z.literal('respond-trade'), accept: z.boolean() }),
  z.strictObject({ type: z.literal('review-trade'), tradeId: z.string().uuid(), active: z.boolean() }),
]);

export const parseGameCommand = (input: unknown) => commandSchema.parse(input);

export function applyCommand(state: GameState, actor: string, input: unknown, randomInt: (max: number) => number = secureRandomInt, now: number = Date.now()): GameState {
  const player = state.players.find((item) => item.id === actor);
  if (!player || player.isBot || player.bankrupt) throw new Error('Player is not allowed to act.');
  const command = parseGameCommand(input);
  return autoPayDebt(runCommand(state, actor, command, randomInt, now), randomInt);
}

function runCommand(state: GameState, actor: string, command: z.infer<typeof commandSchema>, randomInt: (max: number) => number, now: number) {
  switch (command.type) {
    case 'roll': {
      const ready = state.phase === 'end' && state.doubles > 0 && !state.players[state.current].inJail ? endTurn(state, actor) : state;
      return roll(ready, actor, [randomInt(6) + 1, randomInt(6) + 1], randomInt);
    }
    case 'buy': return buyProperty(state, actor);
    case 'decline': return declineProperty(state, actor, now);
    case 'end': return endTurn(state, actor);
    case 'draw': return drawCard(state, actor, randomInt);
    case 'pay-jail': return payJailFine(state, actor);
    case 'settle-debt': return settleDebt(state, actor, randomInt);
    case 'bankrupt': return declareBankruptcy(state, actor, now);
    case 'concede': return declareBankruptcy(state, actor, now, true);
    case 'use-jail-card': return useJailCard(state, actor, command.index);
    case 'building': return changeBuilding(state, actor, command.spaceId, command.delta);
    case 'sell-set': return sellSetBuildings(state, actor, command.setId);
    case 'mortgage': return changeMortgage(state, actor, command.spaceId, command.mortgage);
    case 'auction': {
      if (command.auctionId !== state.auction?.id) throw new Error('This auction has ended.');
      return auctionAction(state, actor, command.bid, now);
    }
    case 'auction-ready': return auctionReady(state, command.auctionId, [actor], now);
    case 'propose-trade': return proposeTrade(state, actor, command.offer);
    case 'respond-trade': return respondToTrade(state, actor, command.accept);
    case 'review-trade': return reviewTrade(state, actor, command.tradeId, command.active);
  }
}

export function advanceBots(state: GameState, randomInt: (max: number) => number = secureRandomInt, limit = 1, now: number = Date.now()): GameState {
  const paid = autoPayDebt(state, randomInt);
  if (paid !== state) return paid;
  let next = state;
  for (let count = 0; count < limit; count++) {
    if (next.phase === 'finished') return next;
    if (next.auction?.id) {
      const settled = resolveAuction(next, now);
      if (settled !== next) return settled;
      if (next.auction.waiting) return next;
      if (now < next.auction.botBidAt) return next;
      const offer = auctionBotOffer(next);
      return offer ? auctionAction(next, offer.actor, offer.bid, now) : next;
    }
    const botRecipient = next.trade && tradeAcceptanceAllowed(next) && next.players.find((player) => player.id === next.trade!.to)?.isBot ? next.trade.to : undefined;
    const actor = botRecipient ?? (next.phase === 'debt' ? next.debt?.playerId : next.phase === 'auction' ? next.auction?.turn : next.phase === 'trade' ? next.trade?.to : next.players[next.current]?.id);
    if (!actor || !next.players.find((player) => player.id === actor)?.isBot) return next;
    const advanced = stepBot(next, actor, randomInt, now);
    if (!advanced) throw new Error('Bot could not act.');
    next = autoPayDebt(advanced, randomInt);
  }
  // Publish each bot decision so clients can show its roll, movement and card draw.
  return next;
}

/** Never send the pre-shuffled deck order to any player. */
export function publicGameState(state: GameState): Omit<GameState, 'deckOrder'> {
  const { deckOrder: _secret, ...visible } = state;
  return visible;
}
