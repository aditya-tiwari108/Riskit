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
const utility = (id: string, name: string): Space => ({ id, name, type: 'utility', price: 150 });
const tax = (id: string, name: string, amount: number): Space => ({ id, name, type: 'tax', amount });

const corners: Space[] = [
  { id: 'start', type: 'start', name: 'Start' },
  { id: 'jail', type: 'jail', name: 'Jail / visiting' },
  { id: 'vacation', type: 'parking', name: 'Vacation' },
  { id: 'go-to-jail', type: 'go-to-jail', name: 'Go to jail' },
];

const credits = (id: string, reason: string, amount: number): Card => ({ id, text: `${reason} Collect $${amount}.`, effect: { type: 'collect', amount } });
const fee = (id: string, reason: string, amount: number): Card => ({ id, text: `${reason} Pay $${amount}.`, effect: { type: 'pay', amount } });
const ticket = (id: string, colorSet: string, name: string): Card => ({ id, text: `A last-minute ticket takes you to ${name}.`, effect: { type: 'move-to', spaceId: `${colorSet}-1`, collectStart: true } });

function decks(surprises: Card[], finds: Card[], stationRoute?: string): Deck[] {
  return [
    { id: 'chance', name: 'Surprise', cards: [
      ...surprises,
      { id: 'custody', text: 'A travel mix-up lands you in jail. Go directly there.', effect: { type: 'go-to-jail' } },
      { id: 'advance', text: 'Your itinerary is overbooked. Advance to Start.', effect: { type: 'move-to', spaceId: 'start', collectStart: true } },
      { id: 'repair', text: 'Safety repairs cost $30 per house and $95 per hotel.', effect: { type: 'repairs', house: 30, hotel: 95 } },
      ...(stationRoute ? [{ id: 'next-express', text: stationRoute, effect: { type: 'move-nearest' as const, target: 'station' as const, specialRent: true } }] : []),
    ] },
    { id: 'community', name: 'Treasure', cards: [
      ...finds,
      { id: 'release', text: 'Keep this permit to leave jail free.', effect: { type: 'get-out-of-jail' } },
      { id: 'revenue', text: 'Your group booking earns $20 from every other traveler.', effect: { type: 'collect-from-each', amount: 20 } },
      fee('permit', 'A work permit needs renewing.', 45),
    ] },
  ];
}

function board(name: string, description: string, theme: BoardMap['theme'], salary: number, sides: [BoardSide, BoardSide, BoardSide, BoardSide], cardDecks: Deck[]): BoardMap {
  const sets = sides.flatMap((side) => side.flatMap((segment) => 'set' in segment ? [segment.set] : []));
  const spaces = sides.flatMap((side, index) => [corners[index], ...side.flatMap((segment) => 'set' in segment ? segment.properties : [segment])]);
  return { version: 1, name, description, theme, startCash: 1500, salary, spaces, sets, decks: cardDecks };
}

export const globalExchange = board(
  'Global Exchange', 'An extended world tour with 48 spaces, ten property sets and three utilities.',
  { board: '#141d23', accent: '#edb878' }, 200,
  [
    [district('iberia', 'Iberia', '#a46b53', 50, 60, [['Porto', 'PT'], ['Bilbao', 'ES'], ['Valencia', 'ES']]), treasure('find-1'), station('atlantic-air', 'Atlantic Air'),
      district('atlantic', 'Atlantic Cities', '#5e9da4', 60, 100, [['Casablanca', 'MA'], ['Dakar', 'SN'], ['Accra', 'GH']]), tax('entry-fee', 'Entry Duty', 130),
      district('islands', 'Atlantic Islands', '#c09b5b', 80, 140, [['Funchal', 'PT'], ['Las Palmas', 'ES']])],
    [district('adriatic', 'Adriatic Coast', '#d17f94', 100, 150, [['Split', 'HR'], ['Kotor', 'ME'], ['Trieste', 'IT']]), utility('electric', 'Coastal Power'), chance('risk-1'),
      district('baltic', 'Baltic Cities', '#9186d3', 100, 170, [['Gdańsk', 'PL'], ['Riga', 'LV'], ['Tallinn', 'EE']]), station('baltic-air', 'Baltic Air'), treasure('find-2'), utility('gas', 'Tidal Energy')],
    [district('andes', 'Andean Cities', '#c07365', 130, 210, [['Quito', 'EC'], ['Arequipa', 'PE'], ['La Paz', 'BO']]), station('andes-air', 'Andes Air'), chance('risk-2'),
      district('southern', 'Southern Capitals', '#c3aa57', 140, 230, [['Santiago', 'CL'], ['Montevideo', 'UY'], ['Buenos Aires', 'AR']]), treasure('find-3'),
      district('cape', 'Southern Coast', '#63aa86', 150, 270, [['Maputo', 'MZ'], ['Cape Town', 'ZA']])],
    [district('straits', 'Eastern Mediterranean', '#74ad82', 170, 280, [['İzmir', 'TR'], ['Thessaloniki', 'GR'], ['Limassol', 'CY']]), tax('departure-fee', 'Departure Tax', 110), chance('risk-3'), station('pacific-air', 'Pacific Air'),
      district('pacific', 'Pacific Harbors', '#6f91cc', 190, 330, [['Wellington', 'NZ'], ['Honolulu', 'US'], ['Yokohama', 'JP']]), treasure('find-4'), utility('water', 'Tidal Waterworks')],
  ], decks([ticket('visit', 'andes', 'Quito'), fee('bag', 'Your case is overweight.', 65)], [credits('grant', 'Your tour guide wins an award.', 90), credits('rebate', 'Your air pass earns a rebate.', 120)], 'Change flights at the next station. If owned, pay twice the station rent.'),
);

export const districtSiege = board(
  'District Siege', 'Six properties on each side form one neighborhood. Completing a set takes careful trading.',
  { board: '#21191a', accent: '#db9b83' }, 210,
  [
    [district('harbor', 'Old Harbor', '#cf7968', 55, 60, ['Anchor Quay', 'Sail Loft', 'Ropewalk', 'Pilot Pier', 'Customs Row', 'Clock Dock']), station('harbor-line', 'Harbor Line'), treasure('harbor-find'), tax('harbor-duty', 'Harbor Duty', 110)],
    [district('works', 'Foundry District', '#92a783', 95, 130, ['Brick Lane', 'Iron Court', 'Copper Row', 'Glass Arcade', 'Cinder Yard', 'Foundry Square']), station('foundry-line', 'Foundry Line'), utility('electric', 'Foundry Grid'), chance('works-risk')],
    [district('arts', 'Theater Quarter', '#c28fb9', 135, 190, ['Gallery Lane', 'Print House', 'Mask Court', 'Orchestra Row', 'Stage Door', 'Opera Square']), station('theater-line', 'Theater Line'), treasure('arts-find'), chance('arts-risk')],
    [district('heights', 'Garden Heights', '#7c99cd', 180, 250, ['Orchard Walk', 'Juniper Court', 'Fern Steps', 'Wisteria Row', 'Hill Pavilion', 'Glass Garden']), station('garden-line', 'Garden Line'), utility('water', 'Reservoir Works'), treasure('garden-find')],
  ], decks([ticket('show', 'arts', 'Gallery Lane'), fee('inspection', 'A marquee fails inspection.', 100)], [credits('fair', 'The neighborhood fair pays you for a workshop.', 100), credits('green', 'Your courtyard earns a green grant.', 140)]),
);

export const fortuneCircuit = board(
  'Fortune Circuit', 'Half the inner spaces draw a card. A crowded market is followed by long stretches of rewards, fees and detours.',
  { board: '#1d1929', accent: '#e0b365' }, 180,
  [
    [district('midway', 'Midway', '#b67b53', 50, 70, ['Lantern Walk', 'Ticket Hall']), treasure('draw-1'), district('shows', 'Live Shows', '#de748e', 65, 110, ['Drum Tent', 'Spotlight Stage']), station('fair-line', 'Fairground Line'),
      district('workshops', 'Craft Row', '#70aa8b', 85, 150, ['Print Stall', 'Ceramics Yard']), chance('risk-1')],
    [treasure('draw-2'), chance('risk-2'), treasure('draw-3'), district('sparks', 'Spark District', '#888bdb', 100, 180, ['Neon Row', 'Beacon Plaza']),
      chance('risk-3'), station('spark-line', 'Spark Line'), treasure('draw-4'), chance('risk-4')],
    [chance('risk-5'), treasure('draw-5'), tax('permit-tax', 'Market Fee', 90), treasure('draw-6'), district('arcades', 'Arcades', '#cdab5e', 130, 230, ['Pinwheel Court', 'Mirror Arcade']),
      chance('risk-6'), station('arcade-line', 'Arcade Line'), treasure('draw-7')],
    [treasure('draw-8'), chance('risk-7'), station('sky-line', 'Sky Line'), chance('risk-8'), district('skyline', 'Skyline', '#5ca2b9', 165, 290, ['Kite Deck', 'Sky Terrace']),
      treasure('draw-9'), tax('service-tax', 'Service Fee', 80), chance('risk-9')],
  ], decks([
    ticket('wrong-turn', 'workshops', 'Print Stall'), fee('storm', 'A storm cancels the evening show.', 150),
    credits('spotlight', 'You get the last contestant slot and win.', 195), fee('rush', 'An express delivery needs a courier.', 80),
    { id: 'sponsor', text: 'Your sponsors expect a refund. Pay each other player $35.', effect: { type: 'pay-each', amount: 35 } },
  ], [credits('draw', 'Your raffle ticket comes up first.', 145), credits('rush-hour', 'The afternoon market breaks its sales record.', 110), credits('stall', 'A neighboring stall repays a loan.', 55), ticket('view', 'skyline', 'Kite Deck')]),
);

export const monumentSprint = board(
  'Monument Sprint', 'A 16-space board with eight landmarks. Each landmark is its own set, so you can build as soon as you buy.',
  { board: '#19251f', accent: '#c7ce95' }, 100,
  [
    [district('alhambra', 'Alhambra', '#b7755c', 90, 190, [['Alhambra', 'ES']]), treasure('find-1'), district('meteora', 'Meteora', '#7fa383', 95, 215, [['Meteora', 'GR']])],
    [district('bagan', 'Bagan', '#d58f59', 110, 245, [['Bagan', 'MM']]), chance('risk-1'), district('angkor', 'Angkor Wat', '#a48ac5', 120, 270, [['Angkor Wat', 'KH']])],
    [district('mont', 'Mont-Saint-Michel', '#79a0cf', 130, 305, [['Mont-Saint-Michel', 'FR']]), tax('preservation', 'Preservation Fee', 125), district('moai', 'Rapa Nui', '#ba9567', 145, 330, [['Rapa Nui', 'CL']])],
    [district('zimbabwe', 'Great Zimbabwe', '#5ba696', 155, 360, [['Great Zimbabwe', 'ZW']]), treasure('find-2'), district('cappadocia', 'Cappadocia', '#c384a0', 170, 390, [['Cappadocia', 'TR']])],
  ], decks([ticket('early-entry', 'alhambra', 'Alhambra'), fee('restoration', 'A restoration levy comes due.', 105)], [credits('restored', 'Your conservation plan earns a grant.', 155), credits('guide', 'A guided tour sells out.', 80)]),
);
