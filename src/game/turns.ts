import { startPayout, type BoardMap, type GameSettings } from './types.ts';
import { buildingChangeError, mortgageError, mortgageValue, rentFor, unmortgageCost, type Holdings } from './economy.ts';
import { validateMap } from './validate-map.ts';
import { auctionBotDelayMs, auctionExtensionMs, auctionOpeningMs, auctionRaises, auctionReadyMs, auctionStartDelayMs, maxAuctionBid } from './auction.ts';

export type Player = { id: string; name: string; isBot: boolean; lastTradeTurn: number; cash: number; position: number; inJail: boolean; jailTurns: number; onVacation?: boolean; bankrupt: boolean; jailCards: { deckId: string; cardId: string }[] };
export type TurnPhase = 'roll' | 'buy' | 'end' | 'debt' | 'card' | 'auction' | 'trade' | 'payments' | 'jail-move' | 'jail-release' | 'finished';
export type Debt = { playerId: string; creditorId: string | null; amount: number; reason: string; resume: TurnPhase; toVacation: boolean };
export type Payment = { playerId: string; creditorId: string | null; amount: number };
type AuctionBase = { bidders: string[]; highestBidder: string | null; bid: number; reason: 'declined' | 'bankruptcy' };
export type TimedAuction = AuctionBase & {
  id: string; closesAt: number; botBidAt: number; startsAt?: number;
  waiting?: { players: string[]; expiresAt: number };
  recentBids: { playerId: string; amount: number }[]; turn?: never;
};
export type Auction = TimedAuction | (AuctionBase & { id?: never; turn: string });
export type CardDraw = { id: string; playerId: string; deckId: string; cardId: string };
export type TradeOffer = { id?: string; reviewingUntil?: number; from: string; to: string; giveCash: number; receiveCash: number; giveProperties: string[]; receiveProperties: string[]; giveCards: { deckId: string; cardId: string }[]; receiveCards: { deckId: string; cardId: string }[]; resume: TurnPhase };
export type TradeResult = Pick<TradeOffer, 'from' | 'to'> & { status: 'accepted' | 'declined' | 'cancelled' | 'expired' };
export type GameState = {
  map: BoardMap; settings: GameSettings; players: Player[]; holdings: Holdings;
  current: number; phase: TurnPhase; doubles: number; dice: [number, number] | null;
  pendingSpace: string | null; pendingDeck: string | null; debt: Debt | null; auction: Auction | null; vacationPot: number;
  deckOrder: Record<string, string[]>;
  cardDraws?: CardDraw[];
  paymentQueue: Payment[];
  paymentResume: TurnPhase;
  trade: TradeOffer | null;
  lastTrade?: TradeResult;
  liquidationQueue: string[];
  winner: string | null;
  turnSerial: number;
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

export function newGame(map: BoardMap, settings: GameSettings, players: Array<{ id: string; name: string; isBot?: boolean }>, randomInt: (max: number) => number = secureRandomInt): GameState {
  if (validateMap(map).length) throw new Error('The map is not valid.');
  if (!Number.isInteger(settings.maxPlayers) || settings.maxPlayers < 2 || settings.maxPlayers > 8 || !Number.isSafeInteger(settings.startingCash) || settings.startingCash < 0 || settings.startingCash > 1000000) throw new Error('Invalid game settings.');
  const payout = startPayout(map, settings);
  if (!Number.isSafeInteger(payout) || payout < 0 || payout > 1000000) throw new Error('Invalid Start payout.');
  if (players.length < 2 || players.length > settings.maxPlayers || new Set(players.map((p) => p.id)).size !== players.length || players.some((p) => !p.id.trim() || !p.name.trim() || p.name.length > 30)) throw new Error('Invalid player list.');
  if (!settings.allowBots && players.some((player) => player.isBot)) throw new Error('Bots are disabled for this room.');
  return {
    map: structuredClone(map), settings: structuredClone(settings),
    players: (settings.randomizeOrder ? shuffle(players, randomInt) : players).map((player) => ({ ...player, isBot: player.isBot === true, lastTradeTurn: -1, cash: settings.startingCash, position: 0, inJail: false, jailTurns: 0, bankrupt: false, jailCards: [] })),
    holdings: Object.fromEntries(map.spaces.filter((space) => 'price' in space).map((space) => [space.id, { owner: null, buildings: 0, mortgaged: false }])),
    current: 0, phase: 'roll', doubles: 0, dice: null, pendingSpace: null, pendingDeck: null, debt: null, auction: null, vacationPot: 0, deckOrder: Object.fromEntries(map.decks.map((deck) => [deck.id, shuffle(deck.cards.map((card) => card.id), randomInt)])), paymentQueue: [], paymentResume: 'end', trade: null, liquidationQueue: [], winner: null, turnSerial: 0, log: [],
  };
}

type CurrentTurn = Pick<GameState, 'players' | 'current' | 'phase'>;
const currentPlayer = (state: CurrentTurn) => state.players[state.current];
function cloneState<T extends Pick<GameState, 'log'>>(state: T): T {
  const copy = structuredClone(state);
  if (copy.log.length > 100) copy.log = copy.log.slice(-100);
  return copy;
}
function assertActor(state: CurrentTurn, actor: string, phase: TurnPhase) {
  if (state.phase !== phase || currentPlayer(state).id !== actor || currentPlayer(state).bankrupt) throw new Error('This action is not available.');
}
function sendToJail(state: GameState, player: Player) {
  player.position = state.map.spaces.findIndex((space) => space.type === 'jail');
  player.inJail = true; player.jailTurns = 0; state.doubles = 0; state.phase = 'end';
  state.log.push(`${player.name} went to jail.`);
}
function charge(state: GameState, player: Player, amount: number, creditorId: string | null, reason: string, toVacation: boolean) {
  if (player.cash < amount) { state.debt = { playerId: player.id, creditorId, amount, reason, resume: state.phase, toVacation }; state.phase = 'debt'; return; }
  transferPayment(state, player, amount, creditorId, reason, toVacation);
}
function transferPayment(state: GameState, player: Player, amount: number, creditorId: string | null, reason: string, toVacation: boolean) {
  player.cash -= amount;
  if (creditorId) { const creditor = state.players.find((item) => item.id === creditorId); if (!creditor) throw new Error('Creditor not found.'); creditor.cash += amount; }
  else if (toVacation && state.settings.vacationCash) state.vacationPot += amount;
  state.log.push(`${player.name} paid $${amount} ${reason}.`);
}

function land(next: GameState, player: Player, diceTotal: number, randomInt: (max: number) => number, specialRent = false) {
  const space = next.map.spaces[player.position]; next.phase = 'end';
  next.log.push(`${player.name} landed on ${space.name}.`);
  if ('price' in space) {
    const holding = next.holdings[space.id];
    if (!holding.owner) { next.phase = 'buy'; next.pendingSpace = space.id; }
    else if (holding.owner !== player.id) {
      const owner = next.players.find((p) => p.id === holding.owner);
      if (!owner) throw new Error('Property owner not found.');
      let rent = rentFor(next.map, next.settings, next.holdings, space, diceTotal, owner.inJail);
      if (rent && specialRent && space.type === 'station') rent *= 2;
      if (rent && specialRent && space.type === 'utility') rent = diceTotal * 10;
      if (rent) charge(next, player, rent, owner.id, `in rent to ${owner.name}`, false);
    }
  } else if (space.type === 'tax') {
    if (space.cashRate) {
      const [min, max] = space.cashRate;
      const rate = min + (min === max ? 0 : randomInt(max - min + 1));
      charge(next, player, Math.floor(player.cash * rate / 100), null, `in tax (${rate}% of cash)`, true);
    } else charge(next, player, space.amount, null, 'in tax', true);
  }
  else if (space.type === 'rebate') {
    player.cash += space.amount;
    next.log.push(`${player.name} received a $${space.amount} rebate.`);
  }
  else if (space.type === 'go-to-jail') sendToJail(next, player);
  else if (space.type === 'parking') {
    if (next.settings.vacationCash && next.vacationPot > 0) {
      player.cash += next.vacationPot;
      next.log.push(`${player.name} collected $${next.vacationPot} from Vacation.`);
      next.vacationPot = 0;
    }
    if (next.settings.vacationSkipTurn) {
      player.onVacation = true;
      next.doubles = 0;
    }
  }
  else if (space.type === 'card') { next.pendingDeck = space.deckId; next.phase = 'card'; }
}

function moveAndLand(next: GameState, player: Player, dice: [number, number], randomInt: (max: number) => number) {
  const destination = player.position + dice[0] + dice[1];
  payForPassingStart(next, player, Math.floor(destination / next.map.spaces.length));
  player.position = destination % next.map.spaces.length;
  land(next, player, dice[0] + dice[1], randomInt);
}

function payForPassingStart(state: GameState, player: Player, laps = 1) {
  const amount = laps * startPayout(state.map, state.settings);
  if (!amount) return;
  player.cash += amount;
  state.log.push(`${player.name} passed Start and collected $${amount}.`);
}

/** Dice must be generated by the trusted server; callers must never accept client-supplied dice. */
export function roll(state: GameState, actor: string, dice: [number, number], randomInt: (max: number) => number = secureRandomInt): GameState {
  assertActor(state, actor, 'roll');
  if (!dice.every((die) => Number.isInteger(die) && die >= 1 && die <= 6)) throw new Error('Invalid dice.');
  const next = cloneState(state); const player = currentPlayer(next); const doubles = dice[0] === dice[1];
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
  moveAndLand(next, player, dice, randomInt);
  return next;
}

/** Settle an outstanding payment after the player has raised enough cash. */
export function settleDebt(state: GameState, actor: string, randomInt: (max: number) => number = secureRandomInt): GameState {
  if (state.phase !== 'debt' || !state.debt || state.debt.playerId !== actor) throw new Error('No debt is owed by this player.');
  const next = cloneState(state); const debt = next.debt!;
  const player = next.players.find((item) => item.id === actor)!;
  if (player.cash < debt.amount) throw new Error('Not enough cash to settle the debt.');
  next.debt = null; next.phase = debt.resume;
  charge(next, player, debt.amount, debt.creditorId, debt.reason, debt.toVacation);
  if (debt.resume === 'jail-move') {
    if (!next.dice) throw new Error('Missing jail roll.');
    player.inJail = false; player.jailTurns = 0; moveAndLand(next, player, next.dice, randomInt);
  }
  if (debt.resume === 'jail-release') { player.inJail = false; player.jailTurns = 0; next.phase = 'roll'; }
  if (debt.resume === 'payments') processPayments(next);
  return next;
}

/** Apply whatever the debtor can pay, including cash raised from sales, mortgages, and trades. */
export function autoPayDebt(state: GameState, randomInt: (max: number) => number = secureRandomInt): GameState {
  let next = state;
  while (next.phase === 'debt' && next.debt) {
    const debt = next.debt;
    const cash = next.players.find((item) => item.id === debt.playerId)?.cash ?? 0;
    if (cash <= 0) break;
    if (cash >= debt.amount) {
      next = settleDebt(next, debt.playerId, randomInt);
      continue;
    }
    next = cloneState(next);
    transferPayment(next, next.players.find((item) => item.id === debt.playerId)!, cash, debt.creditorId, debt.reason, debt.toVacation);
    next.debt!.amount -= cash;
    break;
  }
  return next;
}

export function canDeclareBankruptcy(state: Pick<GameState, 'phase' | 'debt' | 'players'>, actor: string) {
  return state.players.some((player) => player.id === actor && !player.bankrupt) &&
    (['roll', 'buy', 'card', 'end'].includes(state.phase) || (state.phase === 'debt' && state.debt?.playerId === actor));
}

export function declareBankruptcy(state: GameState, actor: string, now: number = Date.now(), concede = false): GameState {
  const debt = state.debt?.playerId === actor ? state.debt : null;
  if (concede ? !canDeclareBankruptcy(state, actor) : state.phase !== 'debt' || !debt) throw new Error('You cannot declare bankruptcy right now.');
  const debtor = state.players.find((player) => player.id === actor);
  if (!debtor || debtor.bankrupt) throw new Error('Player not found.');
  const assets = state.map.spaces.filter((space) => 'price' in space && state.holdings[space.id]?.owner === actor);
  let buildingProceeds = 0; let mortgageProceeds = 0;
  for (const space of assets) {
    const holding = state.holdings[space.id];
    if (space.type === 'property') {
      const cost = state.map.sets.find((set) => set.id === space.setId)!.houseCost;
      buildingProceeds += holding.buildings * Math.floor(cost / 2);
    }
    if (state.settings.mortgage && !holding.mortgaged && 'price' in space) mortgageProceeds += mortgageValue(space.price);
  }
  if (!concede && debt && debtor.cash + buildingProceeds + mortgageProceeds >= debt.amount) throw new Error('Raise cash from your assets before declaring bankruptcy.');
  const next = cloneState(state); const player = next.players.find((item) => item.id === actor)!;
  const creditor = debt?.creditorId ? next.players.find((item) => item.id === debt.creditorId && !item.bankrupt) : undefined;
  if (debt?.creditorId && !creditor) throw new Error('Creditor not found.');
  player.cash += buildingProceeds;
  if (creditor) creditor.cash += player.cash;
  else if (debt?.toVacation && next.settings.vacationCash) next.vacationPot += Math.min(player.cash, debt.amount);
  player.cash = 0; player.bankrupt = true; next.debt = null;
  if (next.trade && (next.trade.from === actor || next.trade.to === actor)) {
    next.lastTrade = { from: next.trade.from, to: next.trade.to, status: 'cancelled' };
    next.trade = null;
    next.log.push(`The pending trade was cancelled because ${player.name} went bankrupt.`);
  }
  const transferFees: Payment[] = [];
  for (const space of assets) {
    const holding = next.holdings[space.id]; holding.buildings = 0;
    if (creditor && 'price' in space) {
      holding.owner = creditor.id;
      if (holding.mortgaged) transferFees.push({ playerId: creditor.id, creditorId: null, amount: unmortgageCost(space.price) - mortgageValue(space.price) });
    } else {
      holding.owner = null; holding.mortgaged = false;
      if (debt) next.liquidationQueue.push(space.id);
    }
  }
  for (const card of player.jailCards) {
    if (creditor) creditor.jailCards.push(card);
    else next.deckOrder[card.deckId].push(card.cardId);
  }
  player.jailCards = [];
  next.log.push(debt ? `${player.name} went bankrupt.` : `${player.name} conceded.`);
  if (!debt) {
    if (currentPlayer(next).id === actor) {
      next.pendingDeck = null;
      next.pendingSpace = null;
    }
    next.paymentResume = next.phase;
    finishBankruptcyFlow(next, now);
    return next;
  }
  if (debt.resume !== 'payments') next.paymentResume = debt.resume;
  next.paymentQueue = [...transferFees, ...next.paymentQueue];
  processPayments(next, now);
  return next;
}

function processPayments(state: GameState, now: number = Date.now()) {
  state.phase = 'payments';
  while (state.paymentQueue.length) {
    const payment = state.paymentQueue.shift()!;
    const player = state.players.find((item) => item.id === payment.playerId);
    if (!player || player.bankrupt || (payment.creditorId && state.players.find((p) => p.id === payment.creditorId)?.bankrupt)) continue;
    charge(state, player, payment.amount, payment.creditorId, payment.creditorId ? 'to another player' : 'to the bank', !payment.creditorId);
    if (state.debt) return;
  }
  finishBankruptcyFlow(state, now);
}

function finishBankruptcyFlow(state: GameState, now: number = Date.now()) {
  const active = state.players.filter((player) => !player.bankrupt);
  if (active.length === 1) { state.winner = active[0].id; state.phase = 'finished'; state.liquidationQueue = []; return; }
  if (state.liquidationQueue.length) {
    state.pendingSpace = state.liquidationQueue.shift()!;
    openAuction(state, 'bankruptcy', now);
    return;
  }
  if (currentPlayer(state).bankrupt) startNextTurn(state);
  else state.phase = state.paymentResume;
}

/** Draw the next server-shuffled card, applying its effect to the game. */
export function drawCard(state: GameState, actor: string, randomInt: (max: number) => number = secureRandomInt): GameState {
  assertActor(state, actor, 'card');
  const next = cloneState(state); const player = currentPlayer(next); const deckId = next.pendingDeck;
  const deck = next.map.decks.find((item) => item.id === deckId); const order = deckId ? next.deckOrder[deckId] : null;
  if (!deck || !order) throw new Error('Card deck not found.');
  next.pendingDeck = null; next.phase = 'end';
  const cardId = order.shift();
  if (!cardId) { next.log.push(`No cards are available in ${deck.name}.`); return next; }
  const card = deck.cards.find((item) => item.id === cardId);
  if (!card) throw new Error('Card not found.');
  next.log.push(`${player.name} drew: ${card.text}`);
  next.cardDraws = [...(next.cardDraws ?? []).slice(-7), {
    id: crypto.randomUUID(), playerId: actor, deckId: deck.id, cardId,
  }];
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
    if (effect.collectStart && destination <= player.position) payForPassingStart(next, player);
    player.position = destination; land(next, player, next.dice ? next.dice[0] + next.dice[1] : 0, randomInt);
  } else if (effect.type === 'move-by') {
    const raw = player.position + effect.spaces;
    if (effect.spaces > 0) payForPassingStart(next, player, Math.floor(raw / next.map.spaces.length));
    player.position = ((raw % next.map.spaces.length) + next.map.spaces.length) % next.map.spaces.length;
    land(next, player, next.dice ? next.dice[0] + next.dice[1] : 0, randomInt);
  } else if (effect.type === 'move-nearest') {
    const count = next.map.spaces.length;
    let distance = 1;
    while (distance <= count && next.map.spaces[(player.position + distance) % count].type !== effect.target) distance++;
    if (distance > count) throw new Error('Card destination not found.');
    const raw = player.position + distance;
    if (raw >= count) payForPassingStart(next, player);
    player.position = raw % count;
    const destination = next.map.spaces[player.position];
    const ownerId = next.holdings[destination.id]?.owner;
    const owner = next.players.find((item) => item.id === ownerId);
    let diceTotal = next.dice ? next.dice[0] + next.dice[1] : 0;
    if (effect.specialRent && effect.target === 'utility' && owner && owner.id !== player.id && rentFor(next.map, next.settings, next.holdings, destination, 1, owner.inJail)) {
      const first = randomInt(6) + 1; const second = randomInt(6) + 1;
      diceTotal = first + second; next.log.push(`${player.name} rolled ${first} and ${second} for the utility.`);
    }
    land(next, player, diceTotal, randomInt, effect.specialRent);
  } else if (effect.type === 'pay-each' || effect.type === 'collect-from-each') {
    next.paymentQueue = next.players.filter((other) => other.id !== actor && !other.bankrupt).map((other) => effect.type === 'pay-each' ? { playerId: actor, creditorId: other.id, amount: effect.amount } : { playerId: other.id, creditorId: actor, amount: effect.amount });
    next.paymentResume = 'end';
    processPayments(next);
  }
  return next;
}

export function payJailFine(state: GameState, actor: string): GameState {
  assertActor(state, actor, 'roll');
  if (!currentPlayer(state).inJail) throw new Error('You are not in jail.');
  const next = cloneState(state); const player = currentPlayer(next);
  next.phase = 'jail-release'; charge(next, player, 50, null, 'to leave jail', true);
  if (!next.debt) { player.inJail = false; player.jailTurns = 0; next.phase = 'roll'; }
  return next;
}

export function useJailCard(state: GameState, actor: string, index: number): GameState {
  assertActor(state, actor, 'roll');
  const next = cloneState(state); const player = currentPlayer(next);
  if (!player.inJail || !Number.isInteger(index) || !player.jailCards[index]) throw new Error('A jail card cannot be used.');
  const [card] = player.jailCards.splice(index, 1); next.deckOrder[card.deckId].push(card.cardId);
  player.inJail = false; player.jailTurns = 0; next.log.push(`${player.name} used a jail card.`);
  return next;
}

export function buyProperty<T extends CurrentTurn & Pick<GameState, 'map' | 'holdings' | 'pendingSpace' | 'log'>>(state: T, actor: string): T {
  assertActor(state, actor, 'buy'); const next = cloneState(state); const player = currentPlayer(next);
  const space = next.map.spaces.find((item) => item.id === next.pendingSpace);
  if (!space || !('price' in space) || next.holdings[space.id]?.owner || player.cash < space.price) throw new Error('Property cannot be purchased.');
  player.cash -= space.price; next.holdings[space.id].owner = actor; next.pendingSpace = null; next.phase = 'end';
  next.log.push(`${player.name} bought ${space.name} for $${space.price}.`); return next;
}

export function declineProperty(state: GameState, actor: string, now: number = Date.now()): GameState {
  assertActor(state, actor, 'buy'); const next = cloneState(state);
  if (next.settings.auction) openAuction(next, 'declined', now);
  else {
    next.phase = 'end';
    next.pendingSpace = null;
  }
  return next;
}

function openAuction(state: GameState, reason: Auction['reason'], now: number) {
  const bidders = state.players.filter((player) => !player.bankrupt).map((player) => player.id);
  const players = state.players.filter((player) => !player.bankrupt && !player.isBot).map((player) => player.id);
  state.auction = { id: crypto.randomUUID(), bidders, highestBidder: null, bid: 0, reason, closesAt: now + auctionOpeningMs, botBidAt: now + auctionBotDelayMs, recentBids: [] };
  if (players.length) state.auction.waiting = { players, expiresAt: now + auctionReadyMs };
  state.phase = 'auction';
}

export function auctionReady(state: GameState, auctionId: string, ready: string[], now: number): GameState {
  const auction = state.auction;
  if (auction?.id !== auctionId || !auction.waiting || now >= auction.waiting.expiresAt) return state;
  const players = auction.waiting.players.filter((id) => !ready.includes(id));
  if (players.length === auction.waiting.players.length) return state;
  const next = cloneState(state);
  const pending = next.auction as TimedAuction;
  if (players.length) pending.waiting = { ...auction.waiting, players };
  else {
    delete pending.waiting;
    pending.startsAt = now + auctionStartDelayMs;
    pending.closesAt = pending.startsAt + auctionOpeningMs;
    pending.botBidAt = pending.startsAt + auctionBotDelayMs;
  }
  return next;
}

function finishAuction(state: GameState, now: number) {
  const auction = state.auction!;
  if (auction.highestBidder) {
    const winner = state.players.find((player) => player.id === auction.highestBidder)!;
    winner.cash -= auction.bid;
    state.holdings[state.pendingSpace!].owner = winner.id;
    state.log.push(`${winner.name} won the auction for $${auction.bid}.`);
  } else state.log.push('The auction ended without a buyer.');
  state.auction = null; state.pendingSpace = null;
  if (auction.reason === 'bankruptcy') finishBankruptcyFlow(state, now);
  else state.phase = 'end';
}

export function resolveAuction(state: GameState, now: number): GameState {
  if (!state.auction?.id || state.phase !== 'auction' || now < (state.auction.waiting?.expiresAt ?? state.auction.closesAt)) return state;
  const next = cloneState(state);
  if (state.auction.waiting) {
    next.log.push('The auction was cancelled because not everyone could open it.');
    next.auction = null;
    next.pendingSpace = null;
    // One unreachable player would also prevent the remaining liquidation auctions from opening.
    if (state.auction.reason === 'bankruptcy') { next.liquidationQueue = []; finishBankruptcyFlow(next, now); }
    else next.phase = 'end';
    return next;
  }
  finishAuction(next, now);
  return next;
}

function advanceLegacyAuction(state: GameState, actor: string, now: number) {
  const auction = state.auction!;
  if (!auction.bidders.length || (auction.highestBidder && auction.bidders.length === 1)) {
    finishAuction(state, now);
    return;
  }
  const order = state.players.map((player) => player.id);
  let index = order.indexOf(actor);
  do { index = (index + 1) % order.length; } while (!auction.bidders.includes(order[index]) || order[index] === auction.highestBidder);
  auction.turn = order[index];
}

export function auctionAction(state: GameState, actor: string, bid: number | null, now: number = Date.now()): GameState {
  if (state.phase !== 'auction' || !state.auction) throw new Error('This auction has ended.');
  const next = cloneState(state); const auction = next.auction!;
  const player = next.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  if (auction.id) {
    if (auction.waiting || now < (auction.startsAt ?? 0)) throw new Error('The auction has not started.');
    if (now >= auction.closesAt) throw new Error('This auction has ended.');
    if (!auction.bidders.includes(actor) || auction.highestBidder === actor) throw new Error('You cannot bid right now.');
    if (bid === null || !Number.isSafeInteger(bid) || bid < auction.bid + auctionRaises[0] || bid > player.cash || bid > maxAuctionBid) throw new Error('Bid at least $2 more and stay within your cash balance.');
    auction.bid = bid;
    auction.highestBidder = actor;
    auction.closesAt = Math.max(auction.closesAt, now + auctionExtensionMs);
    auction.botBidAt = now + auctionBotDelayMs;
    auction.recentBids = [{ playerId: actor, amount: bid }, ...auction.recentBids].slice(0, 5);
    next.log.push(`${player.name} bid $${bid}.`);
    return next;
  }
  if (auction.turn !== actor) throw new Error('It is not your auction turn.');
  if (bid === null) auction.bidders = auction.bidders.filter((id) => id !== actor);
  else {
    if (!Number.isSafeInteger(bid) || bid <= auction.bid || bid > player.cash) throw new Error('Bid must exceed the current bid and fit your cash.');
    auction.bid = bid; auction.highestBidder = actor;
    next.log.push(`${player.name} bid $${bid}.`);
  }
  advanceLegacyAuction(next, actor, now); return next;
}

function validateTrade(state: GameState, offer: TradeOffer) {
  const from = state.players.find((player) => player.id === offer.from);
  const to = state.players.find((player) => player.id === offer.to);
  if (!from || !to || from.id === to.id || from.bankrupt || to.bankrupt) throw new Error('Invalid trade players.');
  if (!Number.isSafeInteger(offer.giveCash) || !Number.isSafeInteger(offer.receiveCash) || offer.giveCash < 0 || offer.receiveCash < 0 || from.cash < offer.giveCash || to.cash < offer.receiveCash) throw new Error('Invalid trade cash.');
  const properties = [...offer.giveProperties, ...offer.receiveProperties];
  if (new Set(properties).size !== properties.length) throw new Error('A property can appear only once.');
  for (const [ids, owner] of [[offer.giveProperties, from.id], [offer.receiveProperties, to.id]] as const) {
    for (const id of ids) {
      const space = state.map.spaces.find((item) => item.id === id);
      if (!space || !('price' in space) || state.holdings[id]?.owner !== owner) throw new Error('A property is not owned by the offered player.');
      if ((state.phase === 'debt' || (state.phase === 'trade' && offer.resume === 'debt')) && state.holdings[id].mortgaged) throw new Error('Mortgaged properties cannot be traded while settling a debt.');
      if (space.type === 'property' && state.map.spaces.some((item) => item.type === 'property' && item.setId === space.setId && (state.holdings[item.id]?.buildings ?? 0) > 0)) throw new Error('Sell the buildings in the set before trading.');
    }
  }
  for (const [cards, owner] of [[offer.giveCards, from], [offer.receiveCards, to]] as const) {
    const keys = cards.map((card) => `${card.deckId}\0${card.cardId}`);
    if (new Set(keys).size !== keys.length || cards.some((card) => !owner.jailCards.some((held) => held.deckId === card.deckId && held.cardId === card.cardId))) throw new Error('A jail card is not held by the offered player.');
  }
}

export function proposeTrade(state: GameState, actor: string, proposal: Omit<TradeOffer, 'from' | 'resume' | 'id' | 'reviewingUntil'>): GameState {
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' && state.debt?.playerId !== actor)) throw new Error('You cannot propose a trade now.');
  if (state.trade) throw new Error('There is already a pending trade.');
  const offer: TradeOffer = { ...structuredClone(proposal), id: crypto.randomUUID(), from: actor, resume: state.phase };
  validateTrade(state, offer);
  const next = cloneState(state); next.trade = offer;
  next.log.push(`${next.players.find((player) => player.id === actor)!.name} offered a trade to ${next.players.find((player) => player.id === offer.to)!.name}.`);
  return next;
}

/** A short lease avoids leaving a stale review indicator after disconnects. */
export function reviewTrade(state: GameState, actor: string, tradeId: string, active: boolean, now = Date.now()): GameState {
  if (!state.trade || state.trade.id !== tradeId || state.trade.to !== actor) throw new Error('This trade is no longer available.');
  const next = cloneState(state);
  next.trade!.reviewingUntil = active ? now + 30000 : 0;
  return next;
}

/** Accepting must not interrupt an auction, card, or unrelated debt flow. */
export function tradeAcceptanceAllowed(state: Pick<GameState, 'phase' | 'trade' | 'debt'>): boolean {
  if (!state.trade) return false;
  const phase = state.phase === 'trade' ? state.trade.resume : state.phase;
  return ['roll', 'buy', 'end'].includes(phase) || (phase === 'debt' && state.debt?.playerId === state.trade.from);
}

export function respondToTrade(state: GameState, actor: string, accept: boolean): GameState {
  if (!state.trade || (actor !== state.trade.to && !(actor === state.trade.from && !accept))) throw new Error('You cannot respond to this trade.');
  if (accept && !tradeAcceptanceAllowed(state)) throw new Error('Finish the current action before accepting this trade.');
  const next = cloneState(state); const offer = next.trade!; next.trade = null;
  const { from: fromId, to: toId } = offer;
  // Rooms created before non-blocking offers may still be in the old trade phase.
  if (next.phase === 'trade') next.phase = offer.resume;
  if (!accept) {
    next.lastTrade = { from: fromId, to: toId, status: actor === fromId ? 'cancelled' : 'declined' };
    const from = next.players.find((player) => player.id === offer.from)!;
    const to = next.players.find((player) => player.id === offer.to)!;
    next.log.push(actor === offer.from ? `${from.name} cancelled the trade with ${to.name}.` : `${to.name} declined ${from.name}'s trade.`);
    return next;
  }
  try { validateTrade(next, offer); }
  catch (error) {
    next.lastTrade = { from: fromId, to: toId, status: 'expired' };
    next.log.push(`The trade expired: ${error instanceof Error ? error.message : 'its terms are no longer valid.'}`);
    return next;
  }
  const from = next.players.find((player) => player.id === offer.from)!;
  const to = next.players.find((player) => player.id === offer.to)!;
  from.cash += offer.receiveCash - offer.giveCash; to.cash += offer.giveCash - offer.receiveCash;
  for (const id of offer.giveProperties) next.holdings[id].owner = to.id;
  for (const id of offer.receiveProperties) next.holdings[id].owner = from.id;
  for (const [cards, sender, recipient] of [[offer.giveCards, from, to], [offer.receiveCards, to, from]] as const) {
    for (const card of cards) {
      const index = sender.jailCards.findIndex((held) => held.deckId === card.deckId && held.cardId === card.cardId);
      recipient.jailCards.push(sender.jailCards.splice(index, 1)[0]);
    }
  }
  next.lastTrade = { from: fromId, to: toId, status: 'accepted' };
  next.log.push(`${from.name} and ${to.name} completed a trade.`);
  const transferFees = [...offer.giveProperties.map((id) => ({ id, owner: to.id })), ...offer.receiveProperties.map((id) => ({ id, owner: from.id }))].flatMap(({ id, owner }) => {
    const space = next.map.spaces.find((item) => item.id === id);
    if (!space || !('price' in space) || !next.holdings[id].mortgaged) return [];
    return [{ playerId: owner, creditorId: null, amount: unmortgageCost(space.price) - mortgageValue(space.price) }];
  });
  if (transferFees.length) { next.paymentQueue = [...transferFees, ...next.paymentQueue]; next.paymentResume = next.phase; processPayments(next); }
  return next;
}

export function canImproveProperty(state: CurrentTurn, actor: string) {
  return state.players[state.current]?.id === actor && ['roll', 'buy', 'end'].includes(state.phase);
}

export function changeBuilding(state: GameState, actor: string, spaceId: string, delta: 1 | -1): GameState {
  if (delta === 1 && !canImproveProperty(state, actor)) throw new Error('You can build only on your turn.');
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' && state.debt?.playerId !== actor)) throw new Error('You cannot manage buildings now.');
  const player = state.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  const error = buildingChangeError(state.map, state.settings, state.holdings, actor, spaceId, delta, player.cash);
  if (error) throw new Error(error);
  const next = cloneState(state); const space = next.map.spaces.find((item) => item.id === spaceId);
  if (!space || space.type !== 'property') throw new Error('Property not found.');
  const cost = next.map.sets.find((set) => set.id === space.setId)!.houseCost;
  next.holdings[spaceId].buildings += delta;
  next.players.find((item) => item.id === actor)!.cash += delta === 1 ? -cost : Math.floor(cost / 2);
  const hotel = delta === 1 ? next.holdings[spaceId].buildings === 5 : state.holdings[spaceId].buildings === 5;
  next.log.push(`${player.name} ${delta === 1 ? 'built' : 'sold'} a ${hotel ? 'hotel' : 'house'} on ${space.name}.`);
  return next;
}

/** Sell the entire set back to the bank, including hotels when no houses are available. */
export function sellSetBuildings(state: GameState, actor: string, setId: string): GameState {
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' && state.debt?.playerId !== actor)) throw new Error('You cannot sell buildings now.');
  const set = state.map.sets.find((item) => item.id === setId);
  const spaces = state.map.spaces.filter((item) => item.type === 'property' && item.setId === setId);
  if (!set || !spaces.length || spaces.some((space) => state.holdings[space.id]?.owner !== actor) || !spaces.some((space) => state.holdings[space.id].buildings > 0)) throw new Error('There are no buildings to sell in this set.');
  const next = cloneState(state);
  let refund = 0;
  for (const space of spaces) { const holding = next.holdings[space.id]; refund += holding.buildings * Math.floor(set.houseCost / 2); holding.buildings = 0; }
  const player = next.players.find((item) => item.id === actor)!;
  player.cash += refund;
  next.log.push(`${player.name} sold all buildings in ${set.name}.`);
  return next;
}

export function changeMortgage(state: GameState, actor: string, spaceId: string, mortgage: boolean): GameState {
  if (!mortgage && !canImproveProperty(state, actor)) throw new Error('You can unmortgage only on your turn.');
  if (!['roll', 'buy', 'end', 'debt'].includes(state.phase) || (state.phase === 'debt' && state.debt?.playerId !== actor)) throw new Error('You cannot manage mortgages now.');
  const player = state.players.find((item) => item.id === actor);
  if (!player || player.bankrupt) throw new Error('Player not found.');
  const error = mortgageError(state.map, state.settings, state.holdings, actor, spaceId, mortgage, player.cash);
  if (error) throw new Error(error);
  const next = cloneState(state); const space = next.map.spaces.find((item) => item.id === spaceId);
  if (!space || !('price' in space)) throw new Error('Property not found.');
  next.holdings[spaceId].mortgaged = mortgage;
  next.players.find((item) => item.id === actor)!.cash += mortgage ? mortgageValue(space.price) : -unmortgageCost(space.price);
  return next;
}

function startNextTurn(state: Pick<GameState, 'current' | 'players' | 'turnSerial' | 'log' | 'dice' | 'doubles' | 'phase'>) {
  while (true) {
    state.current = (state.current + 1) % state.players.length;
    const player = currentPlayer(state);
    if (player.bankrupt) continue;
    state.turnSerial++;
    if (!player.onVacation) break;
    player.onVacation = false;
    state.log.push(`${player.name} skipped a turn on Vacation.`);
  }
  state.doubles = 0;
  state.dice = null;
  state.phase = 'roll';
}

export function endTurn<T extends CurrentTurn & Pick<GameState, 'log' | 'turnSerial' | 'dice' | 'doubles'>>(state: T, actor: string): T {
  assertActor(state, actor, 'end'); const next = cloneState(state); const player = currentPlayer(next);
  if (next.doubles > 0 && !player.inJail) next.phase = 'roll';
  else startNextTurn(next);
  next.dice = null; return next;
}
