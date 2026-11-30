import type { BoardMap, GameSettings } from './types';
import { buildingChangeError, mortgageError, mortgageValue, rentFor, unmortgageCost, type Holdings } from './economy';
import { validateMap } from './validate-map';

export type Player = { id: string; name: string; cash: number; position: number; inJail: boolean; jailTurns: number; bankrupt: boolean; jailCards: { deckId: string; cardId: string }[] };
export type TurnPhase = 'roll' | 'buy' | 'end' | 'debt' | 'card' | 'auction' | 'payments' | 'jail-move' | 'jail-release' | 'finished';
export type Debt = { playerId: string; creditorId: string | null; amount: number; reason: string; resume: TurnPhase; toVacation: boolean };
export type Payment = { playerId: string; creditorId: string; amount: number };
export type Auction = { bidders: string[]; turn: string; highestBidder: string | null; bid: number };
export type GameState = {
  map: BoardMap; settings: GameSettings; players: Player[]; holdings: Holdings;
  current: number; phase: TurnPhase; doubles: number; dice: [number, number] | null;
  pendingSpace: string | null; pendingDeck: string | null; debt: Debt | null; auction: Auction | null; vacationPot: number;
  deckOrder: Record<string, string[]>;
  paymentQueue: Payment[];
  log: string[];
};

/** The random source runs on the server. It returns a uniform integer in [0, max). */
export function secureRandomInt(max: number): number {
  if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000) throw new Error('Invalid random range.');
  const limit = Math.floor(0x100000000 / max) * max;
  const sample = new Uint32Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return sample[0] % max;
}
export function shuffle<T>(values: T[], randomInt: (max: number) => number = secureRandomInt): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new Error('Invalid random source.');
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function newGame(map: BoardMap, settings: GameSettings, players: Array<{ id: string; name: string }>, randomInt: (max: number) => number = secureRandomInt): GameState {
  if (validateMap(map).length) throw new Error('The map is not valid.');
  if (!Number.isInteger(settings.maxPlayers) || settings.maxPlayers < 2 || settings.maxPlayers > 8 || !Number.isSafeInteger(settings.startingCash) || settings.startingCash < 0 || settings.startingCash > 1000000) throw new Error('Invalid game settings.');
  if (players.length < 2 || players.length > settings.maxPlayers || new Set(players.map((p) => p.id)).size !== players.length || players.some((p) => !p.id.trim() || !p.name.trim() || p.name.length > 30)) throw new Error('Invalid player list.');
  return {
    map: structuredClone(map), settings: structuredClone(settings),
    players: (settings.randomizeOrder ? shuffle(players, randomInt) : players).map((player) => ({ ...player, cash: settings.startingCash, position: 0, inJail: false, jailTurns: 0, bankrupt: false, jailCards: [] })),
    holdings: Object.fromEntries(map.spaces.filter((space) => 'price' in space).map((space) => [space.id, { owner: null, buildings: 0, mortgaged: false }])),
    current: 0, phase: 'roll', doubles: 0, dice: null, pendingSpace: null, pendingDeck: null, debt: null, auction: null, vacationPot: 0, deckOrder: Object.fromEntries(map.decks.map((deck) => [deck.id, shuffle(deck.cards.map((card) => card.id), randomInt)])), paymentQueue: [], log: [],
  };
}

const currentPlayer = (state: GameState) => state.players[state.current];
function assertActor(state: GameState, actor: string, phase: TurnPhase) {
  if (state.phase !== phase || currentPlayer(state).id !== actor || currentPlayer(state).bankrupt) throw new Error('This action is not available.');
}
function sendToJail(state: GameState, player: Player) {
  player.position = state.map.spaces.findIndex((space) => space.type === 'jail');
  player.inJail = true; player.jailTurns = 0; state.doubles = 0; state.phase = 'end';
  state.log.push(`${player.name} went to jail.`);
}
function charge(state: GameState, player: Player, amount: number, creditorId: string | null, reason: string, toVacation: boolean) {
  if (player.cash < amount) { state.debt = { playerId: player.id, creditorId, amount, reason, resume: state.phase, toVacation }; state.phase = 'debt'; return; }
  player.cash -= amount;
  if (creditorId) { const creditor = state.players.find((item) => item.id === creditorId); if (!creditor) throw new Error('Creditor not found.'); creditor.cash += amount; }
  else if (toVacation && state.settings.vacationCash) state.vacationPot += amount;
  state.log.push(`${player.name} paid $${amount} ${reason}.`);
}

function land(next: GameState, player: Player, diceTotal: number) {
  const space = next.map.spaces[player.position]; next.phase = 'end';
  next.log.push(`${player.name} landed on ${space.name}.`);
  if ('price' in space) {
    const holding = next.holdings[space.id];
    if (!holding.owner) { next.phase = 'buy'; next.pendingSpace = space.id; }
    else if (holding.owner !== player.id) {
      const owner = next.players.find((p) => p.id === holding.owner);
      if (!owner) throw new Error('Property owner not found.');
      const rent = rentFor(next.map, next.settings, next.holdings, space, diceTotal, owner.inJail);
      if (rent) charge(next, player, rent, owner.id, `in rent to ${owner.name}`, false);
    }
  } else if (space.type === 'tax') charge(next, player, space.amount, null, 'in tax', true);
  else if (space.type === 'go-to-jail') sendToJail(next, player);
  else if (space.type === 'parking' && next.settings.vacationCash) { player.cash += next.vacationPot; next.log.push(`${player.name} collected $${next.vacationPot} from Vacation.`); next.vacationPot = 0; }
  else if (space.type === 'card') { next.pendingDeck = space.deckId; next.phase = 'card'; }
}

function moveAndLand(next: GameState, player: Player, dice: [number, number]) {
  const destination = player.position + dice[0] + dice[1];
  if (destination >= next.map.spaces.length) { player.cash += next.map.salary; next.log.push(`${player.name} passed Start and collected $${next.map.salary}.`); }
  player.position = destination % next.map.spaces.length;
  land(next, player, dice[0] + dice[1]);
}

/** Dice must be generated by the trusted server; callers must never accept client-supplied dice. */
export function roll(state: GameState, actor: string, dice: [number, number]): GameState {
  assertActor(state, actor, 'roll');
  if (!dice.every((die) => Number.isInteger(die) && die >= 1 && die <= 6)) throw new Error('Invalid dice.');
  const next = structuredClone(state); const player = currentPlayer(next); const doubles = dice[0] === dice[1];
  next.dice = dice; next.log.push(`${player.name} rolled ${dice[0]} and ${dice[1]}.`);
  if (player.inJail) {
    if (doubles) { player.inJail = false; player.jailTurns = 0; next.doubles = 0; }
    else {
      player.jailTurns++;
      if (player.jailTurns < 3) { next.phase = 'end'; return next; }
      next.phase = 'jail-move'; charge(next, player, 50, null, 'to leave jail', true);
      if (next.debt !== null) return next;
      player.inJail = false; player.jailTurns = 0;
    }
  } else {
    next.doubles = doubles ? next.doubles + 1 : 0;
    if (next.doubles === 3) { sendToJail(next, player); return next; }
  }
  moveAndLand(next, player, dice);
  return next;
}

/** Settle an outstanding payment after the player has raised enough cash. */
export function settleDebt(state: GameState, actor: string): GameState {
  if (state.phase !== 'debt' || !state.debt || state.debt.playerId !== actor) throw new Error('No debt is owed by this player.');
  const next = structuredClone(state); const debt = next.debt!;
  const player = next.players.find((item) => item.id === actor)!;
  if (player.cash < debt.amount) throw new Error('Not enough cash to settle the debt.');
  next.debt = null; next.phase = debt.resume;
  charge(next, player, debt.amount, debt.creditorId, debt.reason, debt.toVacation);
  if (debt.resume === 'jail-move') {
    if (!next.dice) throw new Error('Missing jail roll.');
    player.inJail = false; player.jailTurns = 0; moveAndLand(next, player, next.dice);
  }
  if (debt.resume === 'jail-release') { player.inJail = false; player.jailTurns = 0; next.phase = 'roll'; }
  if (debt.resume === 'payments') processPayments(next);
  return next;
}

function processPayments(state: GameState) {
  state.phase = 'payments';
  while (state.paymentQueue.length) {
    const payment = state.paymentQueue.shift()!;
    const player = state.players.find((item) => item.id === payment.playerId);
    if (!player || player.bankrupt) continue;
    charge(state, player, payment.amount, payment.creditorId, 'to another player', false);
    if (state.debt) return;
  }
  state.phase = 'end';
}

/** Draw the next server-shuffled card, applying its effect to the game. */
export function drawCard(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'card');
  const next = structuredClone(state); const player = currentPlayer(next); const deckId = next.pendingDeck;
  const deck = next.map.decks.find((item) => item.id === deckId); const order = deckId ? next.deckOrder[deckId] : null;
  if (!deck || !order) throw new Error('Card deck not found.');
  next.pendingDeck = null; next.phase = 'end';
  const cardId = order.shift();
  if (!cardId) { next.log.push(`No cards are available in ${deck.name}.`); return next; }
  const card = deck.cards.find((item) => item.id === cardId);
  if (!card) throw new Error('Card not found.');
  next.log.push(`${player.name} drew: ${card.text}`);
  const effect = card.effect;
  if (effect.type === 'get-out-of-jail') player.jailCards.push({ deckId: deck.id, cardId });
  else order.push(cardId);
  if (effect.type === 'collect') player.cash += effect.amount;
  else if (effect.type === 'pay') charge(next, player, effect.amount, null, 'to the bank', true);
  else if (effect.type === 'go-to-jail') sendToJail(next, player);
  else if (effect.type === 'repairs') {
    const amount = Object.values(next.holdings).filter((holding) => holding.owner === player.id).reduce((sum, holding) => sum + (holding.buildings === 5 ? effect.hotel : holding.buildings * effect.house), 0);
    charge(next, player, amount, null, 'for repairs', true);
  } else if (effect.type === 'move-to') {
    const destination = next.map.spaces.findIndex((space) => space.id === effect.spaceId);
    if (destination < 0) throw new Error('Card destination not found.');
    if (effect.collectStart && destination <= player.position) player.cash += next.map.salary;
    player.position = destination; land(next, player, next.dice ? next.dice[0] + next.dice[1] : 0);
  } else if (effect.type === 'move-by') {
    const raw = player.position + effect.spaces;
    if (effect.spaces > 0) player.cash += Math.floor(raw / next.map.spaces.length) * next.map.salary;
    player.position = ((raw % next.map.spaces.length) + next.map.spaces.length) % next.map.spaces.length;
    land(next, player, next.dice ? next.dice[0] + next.dice[1] : 0);
  } else if (effect.type === 'pay-each' || effect.type === 'collect-from-each') {
    next.paymentQueue = next.players.filter((other) => other.id !== actor && !other.bankrupt).map((other) => effect.type === 'pay-each' ? { playerId: actor, creditorId: other.id, amount: effect.amount } : { playerId: other.id, creditorId: actor, amount: effect.amount });
    processPayments(next);
  }
  return next;
}

export function payJailFine(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'roll');
  if (!currentPlayer(state).inJail) throw new Error('You are not in jail.');
  const next = structuredClone(state); const player = currentPlayer(next);
  next.phase = 'jail-release'; charge(next, player, 50, null, 'to leave jail', true);
  if (!next.debt) { player.inJail = false; player.jailTurns = 0; next.phase = 'roll'; }
  return next;
}

export function useJailCard(state: GameState, actor: string, index: number): GameState {
  assertActor(state, actor, 'roll');
  const next = structuredClone(state); const player = currentPlayer(next);
  if (!player.inJail || !Number.isInteger(index) || !player.jailCards[index]) throw new Error('A jail card cannot be used.');
  const [card] = player.jailCards.splice(index, 1); next.deckOrder[card.deckId].push(card.cardId);
  player.inJail = false; player.jailTurns = 0; next.log.push(`${player.name} used a jail card.`);
  return next;
}

export function buyProperty(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'buy'); const next = structuredClone(state); const player = currentPlayer(next);
  const space = next.map.spaces.find((item) => item.id === next.pendingSpace);
  if (!space || !('price' in space) || next.holdings[space.id]?.owner || player.cash < space.price) throw new Error('Property cannot be purchased.');
  player.cash -= space.price; next.holdings[space.id].owner = actor; next.pendingSpace = null; next.phase = 'end';
  next.log.push(`${player.name} bought ${space.name} for $${space.price}.`); return next;
}

export function declineProperty(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'buy'); const next = structuredClone(state);
  next.phase = next.settings.auction ? 'auction' : 'end';
  if (!next.settings.auction) next.pendingSpace = null;
  else {
    const bidders = next.players.filter((player) => !player.bankrupt).map((player) => player.id);
    next.auction = { bidders, turn: actor, highestBidder: null, bid: 0 };
  }
  return next;
}

function advanceAuction(state: GameState, actor: string) {
  const auction = state.auction!;
  if (!auction.bidders.length || (auction.highestBidder && auction.bidders.length === 1)) {
    if (auction.highestBidder) {
      const winner = state.players.find((player) => player.id === auction.highestBidder)!;
      winner.cash -= auction.bid;
      state.holdings[state.pendingSpace!].owner = winner.id;
      state.log.push(`${winner.name} won the auction for $${auction.bid}.`);
    } else state.log.push('The auction ended without a buyer.');
    state.auction = null; state.pendingSpace = null; state.phase = 'end'; return;
  }
  const order = state.players.map((player) => player.id);
  let index = order.indexOf(actor);
  do { index = (index + 1) % order.length; } while (!auction.bidders.includes(order[index]) || order[index] === auction.highestBidder);
  auction.turn = order[index];
}

export function auctionAction(state: GameState, actor: string, bid: number | null): GameState {
  if (state.phase !== 'auction' || !state.auction || state.auction.turn !== actor) throw new Error('It is not your auction turn.');
  const next = structuredClone(state); const auction = next.auction!;
  const player = next.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  if (bid === null) auction.bidders = auction.bidders.filter((id) => id !== actor);
  else {
    if (!Number.isSafeInteger(bid) || bid <= auction.bid || bid > player.cash) throw new Error('Bid must exceed the current bid and fit your cash.');
    auction.bid = bid; auction.highestBidder = actor;
    next.log.push(`${player.name} bid $${bid}.`);
  }
  advanceAuction(next, actor); return next;
}

export function changeBuilding(state: GameState, actor: string, spaceId: string, delta: 1 | -1): GameState {
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' ? state.debt?.playerId !== actor : currentPlayer(state).id !== actor)) throw new Error('You cannot manage buildings now.');
  const player = state.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  const error = buildingChangeError(state.map, state.settings, state.holdings, actor, spaceId, delta, player.cash);
  if (error) throw new Error(error);
  const levels = Object.values(state.holdings).map((holding) => holding.buildings);
  const housesInUse = levels.reduce((sum, level) => sum + (level < 5 ? level : 0), 0);
  const hotelsInUse = levels.filter((level) => level === 5).length;
  const level = state.holdings[spaceId].buildings;
  if (delta === 1 && level < 4 && housesInUse >= 32) throw new Error('The bank has no houses available.');
  if (delta === 1 && level === 4 && hotelsInUse >= 12) throw new Error('The bank has no hotels available.');
  if (delta === -1 && level === 5 && housesInUse > 28) throw new Error('The bank needs four available houses to sell this hotel.');
  const next = structuredClone(state); const space = next.map.spaces.find((item) => item.id === spaceId);
  if (!space || space.type !== 'property') throw new Error('Property not found.');
  const cost = next.map.sets.find((set) => set.id === space.setId)!.houseCost;
  next.holdings[spaceId].buildings += delta;
  next.players.find((item) => item.id === actor)!.cash += delta === 1 ? -cost : Math.floor(cost / 2);
  return next;
}

export function changeMortgage(state: GameState, actor: string, spaceId: string, mortgage: boolean): GameState {
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' ? state.debt?.playerId !== actor : currentPlayer(state).id !== actor)) throw new Error('You cannot manage mortgages now.');
  const player = state.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  const error = mortgageError(state.map, state.settings, state.holdings, actor, spaceId, mortgage, player.cash);
  if (error) throw new Error(error);
  const next = structuredClone(state); const space = next.map.spaces.find((item) => item.id === spaceId);
  if (!space || !('price' in space)) throw new Error('Property not found.');
  next.holdings[spaceId].mortgaged = mortgage;
  next.players.find((item) => item.id === actor)!.cash += mortgage ? mortgageValue(space.price) : -unmortgageCost(space.price);
  return next;
}

export function endTurn(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'end'); const next = structuredClone(state); const player = currentPlayer(next);
  if (next.doubles > 0 && !player.inJail) next.phase = 'roll';
  else { do { next.current = (next.current + 1) % next.players.length; } while (next.players[next.current].bankrupt); next.doubles = 0; next.phase = 'roll'; }
  next.dice = null; return next;
}
