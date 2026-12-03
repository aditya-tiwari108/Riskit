import { expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { newGame, proposeTrade } from './turns';
import { stepBot } from './bot';
import { advanceBots } from '../server/commands';
import { auctionBotOffer } from './auction';

it('makes bot trade outcomes visible and exchanges a fair offer', () => {
  const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false, allowBots: true }, [{ id: 'human', name: 'Human' }, { id: 'bot', name: 'Bot', isBot: true }]);
  game.holdings.orchard.owner = 'bot';
  const base = { to: 'bot', giveCash: 1, receiveCash: 0, giveProperties: [], receiveProperties: ['orchard'], giveCards: [], receiveCards: [] };
  const refused = advanceBots(proposeTrade(game, 'human', base));
  expect(refused.phase).toBe('roll');
  expect(refused.holdings.orchard.owner).toBe('bot');
  expect(refused.log.at(-1)).toContain('declined');
  const accepted = advanceBots(proposeTrade(game, 'human', { ...base, giveCash: 200 }));
  expect(accepted.holdings.orchard.owner).toBe('human');
  expect(accepted.players.find((player) => player.id === 'bot')?.cash).toBe(1700);
  expect(accepted.log.at(-1)).toContain('completed a trade');
  const equalValue = advanceBots(proposeTrade(game, 'human', { ...base, giveCash: 60 }));
  expect(equalValue.holdings.orchard.owner).toBe('human');
});

it('continues the bot turn while a human has not answered its offer', () => {
  const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false, allowBots: true }, [{ id: 'bot', name: 'Bot', isBot: true }, { id: 'human', name: 'Human' }]);
  const offer = proposeTrade(game, 'bot', { to: 'human', giveCash: 10, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
  let dice = 0;
  const next = advanceBots(offer, () => dice++ ? 1 : 0);
  expect(next.players[0].position).toBe(3);
  expect(next.trade?.to).toBe('human');
  expect(next.phase).toBe('buy');
});

it('lets a bot roll, buy a property, and yield its turn', () => {
  let state = newGame(classicMap, { ...defaultSettings, randomizeOrder: false, allowBots: true }, [{ id: 'bot', name: 'Bot', isBot: true }, { id: 'human', name: 'Human' }]);
  let dice = 0;
  state = stepBot(state, 'bot', () => dice++ ? 1 : 0)!;
  expect(state.phase).toBe('buy');
  state = stepBot(state, 'bot')!;
  expect(state.holdings.orchard.owner).toBe('bot');
  state = stepBot(state, 'bot')!;
  expect(state.players[state.current].id).toBe('human');
});

it('publishes one bot decision at a time so players can observe its turn', () => {
  let state = newGame(classicMap, { ...defaultSettings, randomizeOrder: false, allowBots: true }, [{ id: 'bot', name: 'Bot', isBot: true }, { id: 'human', name: 'Human' }]);
  let dice = 0;
  state = advanceBots(state, () => dice++ ? 1 : 0);
  expect(state.phase).toBe('buy');
  expect(state.holdings.orchard.owner).toBeNull();
  state = advanceBots(state);
  expect(state.holdings.orchard.owner).toBe('bot');
  expect(state.phase).toBe('end');
  state = advanceBots(state);
  expect(state.players[state.current].id).toBe('human');
});

it('completes seeded games without getting stuck', () => {
  for (const initialSeed of [3, 42, 901]) {
    let seed = initialSeed;
    const random = (max: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 0x100000000 * max); };
    let state = newGame(classicMap, { ...defaultSettings, allowBots: true }, [{ id: 'a', name: 'A', isBot: true }, { id: 'b', name: 'B', isBot: true }, { id: 'c', name: 'C', isBot: true }], random);
    for (let steps = 0; steps < 10000 && state.phase !== 'finished'; steps++) {
      const now = state.auction?.id ? auctionBotOffer(state) ? state.auction.botBidAt : state.auction.closesAt : Date.now();
      const next = advanceBots(state, random, 1, now);
      if (next === state) throw new Error(`Bot stopped during ${state.phase}.`);
      state = next;
    }
    expect(state.phase).toBe('finished');
    expect(state.winner).toBeTruthy();
  }
});

it('completes games with different house rules and player counts', () => {
  for (let scenario = 0; scenario < 12; scenario++) {
    let seed = scenario * 7919 + 17;
    const random = (max: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 0x100000000 * max); };
    const playerCount = [2, 3, 4, 6, 8][scenario % 5];
    const settings = { ...defaultSettings, allowBots: true, maxPlayers: playerCount,
      auction: (scenario & 1) !== 0, mortgage: (scenario & 2) !== 0,
      evenBuild: (scenario & 4) !== 0, vacationCash: (scenario & 8) !== 0,
      doubleSetRent: scenario % 2 === 0, noRentInJail: scenario % 3 === 0 };
    const players = Array.from({ length: playerCount }, (_, index) => ({ id: `bot-${index}`, name: `Bot ${index}`, isBot: true }));
    let state = newGame(classicMap, settings, players, random);
    for (let steps = 0; steps < 15000 && state.phase !== 'finished'; steps++) {
      const now = state.auction?.id ? auctionBotOffer(state) ? state.auction.botBidAt : state.auction.closesAt : Date.now();
      const next = advanceBots(state, random, 1, now);
      if (next === state) throw new Error(`Scenario ${scenario}: bot stopped during ${state.phase}.`);
      state = next;
      if (steps % 25 === 0) {
        const holdings = Object.values(state.holdings);
        const houses = holdings.reduce((sum, holding) => sum + (holding.buildings < 5 ? holding.buildings : 0), 0);
        const hotels = holdings.filter((holding) => holding.buildings === 5).length;
        if (houses > 32 || hotels > 12 || state.players.some((player) => !Number.isSafeInteger(player.cash) || player.cash < 0 || player.position < 0 || player.position >= state.map.spaces.length)) {
          throw new Error(`Scenario ${scenario}: invalid game state after step ${steps}.`);
        }
      }
    }
    expect(state.phase, `scenario ${scenario}`).toBe('finished');
    expect(state.players.filter((player) => !player.bankrupt)).toHaveLength(1);
  }
});
