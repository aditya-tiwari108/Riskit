import type { BoardMap, Card, ColorSet, Deck, Space } from './types';

type Property = Extract<Space, { type: 'property' }>;
type Group = { set: ColorSet; properties: Property[] };
type BoardSide = Array<Group | Space>;

function district(id: string, name: string, color: string, houseCost: number, from: number, places: Array<string | [string, string]>): Group {
  const properties = places.map((place, index): Property => {
    const [city, flag] = typeof place === 'string' ? [place, undefined] : place;
    const price = from + index * 20;
    const baseRent = Math.max(4, Math.round(price * .075));
    const rent: Property['rent'] = [baseRent, baseRent * 5, baseRent * 14, baseRent * 30, baseRent * 42, baseRent * 54];
    return { id: `${id}-${index + 1}`, name: city, type: 'property', setId: id, price, rent, ...(flag && { flag }) };
  });
  return { set: { id, name, color, houseCost }, properties };
}

const chance = (id: string): Space => ({ id, type: 'card', name: 'Surprise', deckId: 'chance' });
const treasure = (id: string): Space => ({ id, type: 'card', name: 'Treasure', deckId: 'community' });
const station = (id: string, name: string): Space => ({ id, name, type: 'station', price: 200 });
const rebate = (id: string, name: string, amount: number): Space => ({ id, name, type: 'rebate', amount });
const utility = (id: string, name: string): Space => ({ id, name, type: 'utility', price: 150 });
const tax = (id: string, name: string, amount: number): Space => ({ id, name, type: 'tax', amount });

const corners: Space[] = [
  { id: 'start', type: 'start', name: 'Start' },
  { id: 'jail', type: 'jail', name: 'Jail' },
  { id: 'vacation', type: 'parking', name: 'Vacation' },
  { id: 'go-to-jail', type: 'go-to-jail', name: 'Go to jail' },
];

const credits = (id: string, reason: string, amount: number): Card => ({ id, text: `${reason} Collect $${amount}.`, effect: { type: 'collect', amount } });
const fee = (id: string, reason: string, amount: number): Card => ({ id, text: `${reason} Pay $${amount}.`, effect: { type: 'pay', amount } });
const ticket = (id: string, colorSet: string, name: string): Card => ({ id, text: `A last-minute ticket takes you to ${name}.`, effect: { type: 'move-to', spaceId: `${colorSet}-1`, collectStart: true } });

function decks(surprises: Card[], finds: Card[]): Deck[] {
  return [
    { id: 'chance', name: 'Surprise', cards: [
      ...surprises,
      { id: 'custody', text: 'A travel mix-up lands you in jail. Go directly there.', effect: { type: 'go-to-jail' } },
      { id: 'advance', text: 'Your itinerary is overbooked. Advance to Start.', effect: { type: 'move-to', spaceId: 'start', collectStart: true } },
      { id: 'repair', text: 'Safety repairs cost $30 per house and $95 per hotel.', effect: { type: 'repairs', house: 30, hotel: 95 } },
    ] },
    { id: 'community', name: 'Treasure', cards: [
      ...finds,
      { id: 'release', text: 'Keep this permit to leave jail free.', effect: { type: 'get-out-of-jail' } },
      { id: 'revenue', text: 'Your group booking earns $20 from every other traveler.', effect: { type: 'collect-from-each', amount: 20 } },
      fee('permit', 'A work permit needs renewing.', 45),
    ] },
  ];
}

function board(name: string, description: string, theme: BoardMap['theme'], salary: number, sides: [BoardSide, BoardSide, BoardSide, BoardSide], cardDecks: Deck[], startCash = 1500): BoardMap {
  const groups = sides.flatMap((side) => side.flatMap((segment) => 'set' in segment ? [segment.set] : []));
  const sets = [...new Map(groups.map((group) => [group.id, group])).values()];
  const spaces = sides.flatMap((side, index) => [corners[index], ...side.flatMap((segment) => 'set' in segment ? segment.properties : [segment])]);
  return { version: 1, name, description, theme, startCash, salary, spaces, sets, decks: cardDecks };
}

function route(group: Group, stops: Record<number, Space>): BoardSide {
  const properties = [...group.properties];
  return Array.from({ length: properties.length + Object.keys(stops).length }, (_, index) =>
    stops[index] ?? { set: group.set, properties: [properties.shift()!] });
}

export const fourFrontiers = board(
  'Four Frontiers', 'One country per side. Sets take five or six cities.',
  { board: '#1f1a20', accent: '#da9b82' }, 200,
  [
    route(district('australia', 'Australia', '#c59e61', 55, 60, [['Adelaide', 'AU'], ['Hobart', 'AU'], ['Perth', 'AU'], ['Brisbane', 'AU'], ['Sydney', 'AU']]),
      { 1: treasure('opal-cache'), 4: station('oceanic-air', 'Oceanic Air'), 6: chance('coastal-draw'), 7: tax('arrival-duty', 'Arrival Duty', 135) }),
    route(district('spain', 'Spain', '#cc8677', 105, 145, [['Málaga', 'ES'], ['Granada', 'ES'], ['Bilbao', 'ES'], ['Seville', 'ES'], ['Barcelona', 'ES'], ['Madrid', 'ES']]),
      { 2: utility('electric', 'Iberian Power'), 5: treasure('courtyard-find'), 7: station('iberian-air', 'Iberian Air') }),
    route(district('japan', 'Japan', '#8ba884', 140, 215, [['Nara', 'JP'], ['Kobe', 'JP'], ['Sapporo', 'JP'], ['Nagoya', 'JP'], ['Kyoto', 'JP'], ['Tokyo', 'JP']]),
      { 1: utility('water', 'Bay Water'), 4: station('pacific-air', 'Pacific Air'), 8: chance('harbor-draw') }),
    route(district('mexico', 'Mexico', '#829ec4', 185, 300, [['Puebla', 'MX'], ['Mérida', 'MX'], ['Oaxaca', 'MX'], ['Guadalajara', 'MX'], ['Mexico City', 'MX']]),
      { 0: treasure('handcraft-find'), 3: station('aztec-air', 'Aztec Air'), 5: chance('festival-draw'), 7: tax('departure-tax', 'Departure Tax', 80) }),
  ], decks([
    ticket('harbor-ticket', 'japan', 'Nara'), fee('routing', 'Your luggage takes an unplanned detour.', 75),
    { id: 'express', text: 'Catch the next connection. If it is owned, pay double station rent.', effect: { type: 'move-nearest', target: 'station', specialRent: true } },
  ], [credits('festival', 'A festival books your travel group.', 105), credits('grant', 'Your local guide wins a prize.', 85)]),
);

export const legacyDefaultFrontiers: BoardMap = {
  ...fourFrontiers,
  description: 'Every edge is one country-sized set. Travel stops, utilities, and draws break up the cities.',
  spaces: fourFrontiers.spaces.map((space) => space.type === 'jail' ? { ...space, name: 'Jail / visiting' } : space),
};

export const fortuneBelt = board(
  'Fortune Belt', 'Two-city sets and twelve Surprise or Treasure spaces.',
  { board: '#1b1927', accent: '#e0b365' }, 180,
  [
    [district('france', 'Southern France', '#b875a1', 55, 70, [['Lyon', 'FR'], ['Marseille', 'FR']]),
      district('croatia', 'Croatia', '#8da575', 75, 105, [['Zagreb', 'HR'], ['Split', 'HR']]), station('east-air', 'Eastbound Air'),
      district('japan', 'Kansai', '#8e91cd', 105, 150, [['Osaka', 'JP'], ['Kyoto', 'JP']]),
      district('austria', 'Austria', '#c69358', 120, 188, [['Salzburg', 'AT'], ['Vienna', 'AT']])],
    [tax('market-tax', 'Market Tax', 95), chance('risk-1'), treasure('find-1'), chance('risk-2'), station('turn-air', 'Crosswind Air'),
      treasure('find-2'), chance('risk-3'), tax('service-tax', 'Service Tax', 75), treasure('find-3')],
    [district('iceland', 'Iceland', '#6e9db3', 135, 220, [['Akureyri', 'IS'], ['Reykjavík', 'IS']]),
      district('usa', 'Northeast US', '#ba736c', 150, 255, [['Philadelphia', 'US'], ['Boston', 'US']]), station('west-air', 'Westbound Air'),
      district('australia', 'Australia', '#cbb063', 165, 285, [['Perth', 'AU'], ['Melbourne', 'AU']]),
      district('canada', 'Pacific Canada', '#73ab94', 190, 345, [['Victoria', 'CA'], ['Vancouver', 'CA']])],
    [treasure('find-4'), chance('risk-4'), rebate('travel-rebate', 'Travel Rebate', 60), chance('risk-5'), station('return-air', 'Return Air'),
      treasure('find-5'), tax('departure-tax', 'Departure Tax', 105), chance('risk-6'), treasure('find-6')],
  ], decks([
    ticket('detour', 'croatia', 'Zagreb'), fee('storm', 'A storm cancels your booking.', 150), credits('broadcast', 'Your local travel show wins a prize.', 190),
    { id: 'refund', text: 'A cancelled charter costs $35 per opponent.', effect: { type: 'pay-each', amount: 35 } },
  ], [credits('raffle', 'Your raffle ticket comes up first.', 145), credits('bookings', 'Your weekend bookings sell out.', 110), ticket('city-break', 'canada', 'Victoria')]),
);

function monument(id: string, name: string, flag: string, color: string, price: number, houseCost: number): Group {
  const group = district(id, name, color, houseCost, price, [[name, flag]]);
  const rates: Property['rent'] = [.065, .22, .5, .9, 1.35, 1.9].map((rate) => Math.round(price * rate / 10) * 10) as Property['rent'];
  group.properties[0].rent = rates;
  return group;
}

export const landmarkStakes = board(
  'Landmark Stakes', '12 spaces. Buy a landmark and build right away.',
  { board: '#1b251e', accent: '#d0c695' }, 160,
  [
    [monument('alhambra', 'Alhambra', 'ES', '#b7755c', 1200, 240), chance('lucky-stop')],
    [monument('himeji', 'Himeji Castle', 'JP', '#cd937d', 1400, 270), monument('meteora', 'Meteora', 'GR', '#7fa383', 1530, 290)],
    [monument('cappadocia', 'Cappadocia', 'TR', '#c384a0', 1650, 320), monument('angkor', 'Angkor Wat', 'KH', '#a48ac5', 1740, 340)],
    [monument('mont', 'Mont Saint Michel', 'FR', '#79a0cf', 1880, 380), monument('zimbabwe', 'Great Zimbabwe', 'ZW', '#5ba696', 2050, 420)],
  ], decks([ticket('early-entry', 'alhambra', 'Alhambra'), fee('restoration', 'A restoration levy comes due.', 135), credits('conservation', 'Your conservation plan earns a grant.', 180)], []).slice(0, 1), 3000,
);
