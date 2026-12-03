import { incomeTaxRate, type BoardMap, type Space } from './types';

const setFlags: Record<string, string> = { umber: 'BR', sky: 'IL', rose: 'IT', orange: 'DE', red: 'CN', yellow: 'FR', green: 'GB', blue: 'US' };
const property = (id: string, name: string, setId: string, price: number, rent: [number, number, number, number, number, number]): Space => ({ id, type: 'property', name, setId, price, rent, flag: setFlags[setId] });
const station = (id: string, name: string): Space => ({ id, type: 'station', name, price: 200 });
const card = (id: string, deckId: string): Space => ({ id, type: 'card', name: deckId === 'chance' ? 'Surprise' : 'Treasure', deckId });

/** A world tour with classic property economics. */
const previousClassicMap: BoardMap = {
  version: 1,
  name: 'The Grand Tour',
  description: 'Travel the world and build your property empire.',
  theme: { board: '#15101f', accent: '#a98bf3' },
  startCash: 1500,
  salary: 200,
  sets: [
    { id: 'umber', name: 'Brazil', color: '#a76b4f', houseCost: 50 },
    { id: 'sky', name: 'Israel', color: '#80bed0', houseCost: 50 },
    { id: 'rose', name: 'Italy', color: '#d981a2', houseCost: 100 },
    { id: 'orange', name: 'Germany', color: '#e59a4f', houseCost: 100 },
    { id: 'red', name: 'China', color: '#ce635c', houseCost: 150 },
    { id: 'yellow', name: 'France', color: '#e6c257', houseCost: 150 },
    { id: 'green', name: 'United Kingdom', color: '#65a980', houseCost: 200 },
    { id: 'blue', name: 'United States', color: '#527caf', houseCost: 200 },
  ],
  spaces: [
    { id: 'start', type: 'start', name: 'Start' },
    property('cobbler', 'Salvador', 'umber', 60, [2, 10, 30, 90, 160, 250]),
    card('community-1', 'community'),
    property('orchard', 'Rio', 'umber', 60, [4, 20, 60, 180, 320, 450]),
    { id: 'income-tax', type: 'tax', name: 'Income tax', amount: 200 },
    station('west-station', 'São Paulo Airport'),
    property('harbor', 'Tel Aviv', 'sky', 100, [6, 30, 90, 270, 400, 550]),
    card('chance-1', 'chance'),
    property('marina', 'Haifa', 'sky', 100, [6, 30, 90, 270, 400, 550]),
    property('lighthouse', 'Jerusalem', 'sky', 120, [8, 40, 100, 300, 450, 600]),
    { id: 'jail', type: 'jail', name: 'Jail / visiting' },
    property('camellia', 'Venice', 'rose', 140, [10, 50, 150, 450, 625, 750]),
    { id: 'electric', type: 'utility', name: 'Electric Works', price: 150 },
    property('rose', 'Milan', 'rose', 140, [10, 50, 150, 450, 625, 750]),
    property('magnolia', 'Rome', 'rose', 160, [12, 60, 180, 500, 700, 900]),
    station('north-station', 'Milan Airport'),
    property('copper', 'Frankfurt', 'orange', 180, [14, 70, 200, 550, 750, 950]),
    card('community-2', 'community'),
    property('spice', 'Munich', 'orange', 180, [14, 70, 200, 550, 750, 950]),
    property('merchant', 'Berlin', 'orange', 200, [16, 80, 220, 600, 800, 1000]),
    { id: 'parking', type: 'parking', name: 'Vacation' },
    property('summit', 'Shenzhen', 'red', 220, [18, 90, 250, 700, 875, 1050]),
    card('chance-2', 'chance'),
    property('vista', 'Beijing', 'red', 220, [18, 90, 250, 700, 875, 1050]),
    property('beacon', 'Shanghai', 'red', 240, [20, 100, 300, 750, 925, 1100]),
    station('east-station', 'Paris Airport'),
    property('golden', 'Lyon', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
    property('sunflower', 'Toulouse', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
    { id: 'water', type: 'utility', name: 'Water Works', price: 150 },
    property('amber', 'Paris', 'yellow', 280, [24, 120, 360, 850, 1025, 1200]),
    { id: 'go-jail', type: 'go-to-jail', name: 'Go to jail' },
    property('willow', 'Liverpool', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
    property('cedar', 'Manchester', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
    card('community-3', 'community'),
    property('forest', 'London', 'green', 320, [28, 150, 450, 1000, 1200, 1400]),
    station('south-station', 'London Airport'),
    card('chance-3', 'chance'),
    property('royal', 'San Francisco', 'blue', 350, [35, 175, 500, 1100, 1300, 1500]),
    { id: 'luxury-tax', type: 'tax', name: 'Luxury tax', amount: 100 },
    property('grand', 'New York', 'blue', 400, [50, 200, 600, 1400, 1700, 2000]),
  ],
  decks: [
    { id: 'chance', name: 'Surprise', cards: [
      { id: 'advance', text: 'Advance to Start.', effect: { type: 'move-to', spaceId: 'start', collectStart: true } },
      { id: 'dividend', text: 'Your investment pays a dividend. Collect $50.', effect: { type: 'collect', amount: 50 } },
      { id: 'back', text: 'Take a detour. Move back three spaces.', effect: { type: 'move-by', spaces: -3 } },
      { id: 'jail', text: 'Go directly to jail.', effect: { type: 'go-to-jail' } },
      { id: 'repairs', text: 'Make repairs: $25 per house and $100 per hotel.', effect: { type: 'repairs', house: 25, hotel: 100 } },
      { id: 'release', text: 'Keep this card to leave jail free.', effect: { type: 'get-out-of-jail' } },
      { id: 'grand', text: 'Take a trip to New York.', effect: { type: 'move-to', spaceId: 'grand', collectStart: true } },
      { id: 'rose-trip', text: 'Head to Milan.', effect: { type: 'move-to', spaceId: 'rose', collectStart: true } },
      { id: 'summit-trip', text: 'Head to Shenzhen.', effect: { type: 'move-to', spaceId: 'summit', collectStart: true } },
      { id: 'station-one', text: 'Go to the next station. If owned, pay double rent.', effect: { type: 'move-nearest', target: 'station', specialRent: true } },
      { id: 'station-two', text: 'Catch the next train. If the station is owned, pay double rent.', effect: { type: 'move-nearest', target: 'station', specialRent: true } },
      { id: 'utility-trip', text: 'Go to the next utility. If owned, roll again and pay ten times the result.', effect: { type: 'move-nearest', target: 'utility', specialRent: true } },
      { id: 'west-trip', text: 'Travel to São Paulo Airport.', effect: { type: 'move-to', spaceId: 'west-station', collectStart: true } },
      { id: 'fine', text: 'Pay a $15 travel fine.', effect: { type: 'pay', amount: 15 } },
      { id: 'celebration', text: 'Host a celebration. Pay each player $50.', effect: { type: 'pay-each', amount: 50 } },
      { id: 'investment', text: 'An investment matures. Collect $150.', effect: { type: 'collect', amount: 150 } },
    ] },
    { id: 'community', name: 'Treasure', cards: [
      { id: 'refund', text: 'A bank error in your favor. Collect $200.', effect: { type: 'collect', amount: 200 } },
      { id: 'doctor', text: 'Pay a $50 bill.', effect: { type: 'pay', amount: 50 } },
      { id: 'birthday', text: 'It is your birthday. Collect $10 from every player.', effect: { type: 'collect-from-each', amount: 10 } },
      { id: 'street', text: 'Pay $50 for street repairs.', effect: { type: 'pay', amount: 50 } },
      { id: 'start', text: 'Advance to Start.', effect: { type: 'move-to', spaceId: 'start', collectStart: true } },
      { id: 'release', text: 'Keep this card to leave jail free.', effect: { type: 'get-out-of-jail' } },
      { id: 'jail', text: 'Go directly to jail.', effect: { type: 'go-to-jail' } },
      { id: 'insurance', text: 'An insurance policy pays out. Collect $100.', effect: { type: 'collect', amount: 100 } },
      { id: 'refund-small', text: 'A small refund arrives. Collect $20.', effect: { type: 'collect', amount: 20 } },
      { id: 'fund', text: 'A community fund matures. Collect $100.', effect: { type: 'collect', amount: 100 } },
      { id: 'inheritance', text: 'You receive an inheritance. Collect $100.', effect: { type: 'collect', amount: 100 } },
      { id: 'prize', text: 'Win a local contest. Collect $10.', effect: { type: 'collect', amount: 10 } },
      { id: 'tax-refund', text: 'Receive a $20 tax refund.', effect: { type: 'collect', amount: 20 } },
      { id: 'services', text: 'Pay $100 for services.', effect: { type: 'pay', amount: 100 } },
      { id: 'tuition', text: 'Pay $50 for tuition.', effect: { type: 'pay', amount: 50 } },
      { id: 'repairs', text: 'Pay for repairs: $40 per house and $115 per hotel.', effect: { type: 'repairs', house: 40, hotel: 115 } },
    ] },
  ],
};

// Recognize the earlier bundled wording when restoring saved boards.
const previousCardCopy: BoardMap = {
  ...previousClassicMap,
  decks: previousClassicMap.decks.map((deck) => ({
    ...deck,
    cards: deck.cards.map((card) => {
      if (deck.id === 'chance' && card.id === 'back') return { ...card, text: 'Move back 3 spaces.' };
      if (deck.id === 'community' && card.id === 'release') return { ...card, text: 'You received a Pardon card. Keep it to leave jail free.' };
      if (deck.id === 'community' && card.id === 'fund') return { ...card, text: 'Your sibling sends you $100.' };
      if (deck.id === 'community' && card.id === 'doctor') return { ...card, text: 'You run out of fuel. Pay $50.' };
      return card;
    }),
  })),
};
export const classicMap: BoardMap = {
  ...previousClassicMap,
  description: 'A classic 40-space board with city sets from eight countries.',
  spaces: previousClassicMap.spaces.map((space) => {
    if (space.type === 'jail') return { ...space, name: 'Jail' };
    if (space.type !== 'tax' || space.id !== 'income-tax') return space;
    const { amount: _amount, ...tax } = space;
    return { ...tax, cashRate: incomeTaxRate };
  }),
};

// Preserve edits while updating the old bundled city map only when its space names remain untouched.
const legacyPlaces: Record<string, string> = {
  'Cobbler Lane': 'Salvador',
  'Orchard Street': 'Rio',
  'Harbor Walk': 'Tel Aviv',
  'Marina Way': 'Haifa',
  'Lighthouse Road': 'Jerusalem',
  'Camellia Place': 'Venice',
  'Rose Avenue': 'Milan',
  'Magnolia Court': 'Rome',
  'Copper Market': 'Frankfurt',
  'Spice Street': 'Munich',
  'Merchant Square': 'Berlin',
  'Summit Road': 'Shenzhen',
  'Vista Terrace': 'Beijing',
  'Beacon Hill': 'Shanghai',
  'Golden Boulevard': 'Lyon',
  'Sunflower Lane': 'Toulouse',
  'Amber Crescent': 'Paris',
  'Willow Gardens': 'Liverpool',
  'Cedar Park': 'Manchester',
  'Forest Drive': 'London',
  'Royal Promenade': 'San Francisco',
  'Grand Avenue': 'New York',
  'West Station': 'São Paulo Airport',
  'North Station': 'Milan Airport',
  'East Station': 'Paris Airport',
  'South Station': 'London Airport',
};
const legacySets: Record<string, string> = {
  'Old Town': 'Brazil',
  'Waterside': 'Israel',
  'Garden District': 'Italy',
  'Market Quarter': 'Germany',
  'The Heights': 'China',
  'Sunset Row': 'France',
  'Parkside': 'United Kingdom',
  'Grand Avenue': 'United States',
};
export function upgradeLegacyMap(map: BoardMap): BoardMap {
  // Refresh the old bundled world map only when it is completely unmodified.
  // Custom maps, including intentionally removed flags, are kept as they are.
  const previousWorld = structuredClone(previousClassicMap);
  previousWorld.theme = { board: '#0c0c0c', accent: '#bea98e' };
  previousWorld.spaces = previousWorld.spaces.map((space) => space.type === 'card'
    ? { ...space, name: space.deckId === 'chance' ? 'Opportunity' : 'Community' }
    : space);
  previousWorld.decks = previousWorld.decks.map((deck) => ({ ...deck, name: deck.id === 'chance' ? 'Opportunity' : 'Community' }));
  const canonical = (value: unknown) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  if ([previousClassicMap, previousCardCopy].some((bundled) => canonical(map) === canonical(bundled))) return structuredClone(classicMap);
  const previousSlate = structuredClone(previousClassicMap);
  previousSlate.theme = { board: '#172326', accent: '#ebd3a2' };
  if (canonical(map) === canonical(previousSlate)) return structuredClone(classicMap);
  const previousBlue = structuredClone(previousClassicMap);
  previousBlue.theme = { board: '#121820', accent: '#8fb9e5' };
  if (canonical(map) === canonical(previousBlue)) return structuredClone(classicMap);
  if (canonical(map) === canonical(previousWorld)) return structuredClone(classicMap);
  for (const theme of [{ board: '#c5ded1', accent: '#172c2d' }, { board: '#141321', accent: '#a89aff' }]) {
    const earlyWorld = structuredClone(previousWorld);
    earlyWorld.theme = theme;
    earlyWorld.spaces = earlyWorld.spaces.map((space) => {
      if (space.type !== 'property') return space;
      const { flag: _oldFlag, ...withoutFlag } = space;
      return withoutFlag;
    });
    earlyWorld.decks = earlyWorld.decks.map((deck) => ({ ...deck, cards: deck.cards.slice(0, 6) }));
    if (canonical(map) === canonical(earlyWorld)) return structuredClone(classicMap);
  }
  const legacyNames = Object.keys(legacyPlaces);
  if (map.name !== 'The Grand Tour' || !legacyNames.every((name) => map.spaces.some((space) => space.name === name))) return map;
  const converted: BoardMap = { ...map,
    description: map.description === 'A classic journey around a colorful city.' ? classicMap.description : map.description,
    spaces: map.spaces.map((space) => ({ ...space, name: legacyPlaces[space.name] ?? space.name })),
    sets: map.sets.map((set) => ({ ...set, name: legacySets[set.name] ?? set.name })),
    decks: map.decks.map((deck) => ({ ...deck, cards: deck.cards.map((card) => ({ ...card, text: Object.entries(legacyPlaces).reduce((text, [old, replacement]) => text.replace(old, replacement), card.text) })) })),
  };
  return upgradeLegacyMap(converted);
}
