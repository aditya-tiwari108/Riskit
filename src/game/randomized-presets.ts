import { parseMap } from './map-schema.ts';
import { fourFrontiers, fortuneBelt, landmarkStakes } from './preset-boards.ts';
import { secureRandomInt, shuffle } from './turns.ts';
import type { BoardMap } from './types.ts';

const countries = [
  ['AU', 'Australia', ['Adelaide', 'Hobart', 'Perth', 'Brisbane', 'Sydney', 'Melbourne']],
  ['CA', 'Canada', ['Halifax', 'Québec City', 'Ottawa', 'Calgary', 'Montréal', 'Toronto', 'Vancouver']],
  ['FR', 'France', ['Nice', 'Nantes', 'Bordeaux', 'Lille', 'Marseille', 'Lyon', 'Paris']],
  ['DE', 'Germany', ['Bremen', 'Dresden', 'Leipzig', 'Cologne', 'Frankfurt', 'Hamburg', 'Berlin']],
  ['IN', 'India', ['Jaipur', 'Pune', 'Hyderabad', 'Chennai', 'Bengaluru', 'Mumbai', 'Delhi']],
  ['IT', 'Italy', ['Verona', 'Bologna', 'Florence', 'Venice', 'Naples', 'Milan', 'Rome']],
  ['JP', 'Japan', ['Nara', 'Kobe', 'Sapporo', 'Nagoya', 'Osaka', 'Kyoto', 'Tokyo']],
  ['MX', 'Mexico', ['Puebla', 'Mérida', 'Oaxaca', 'León', 'Monterrey', 'Guadalajara', 'Mexico City']],
  ['BR', 'Brazil', ['Recife', 'Curitiba', 'Fortaleza', 'Salvador', 'Brasília', 'Rio', 'São Paulo']],
  ['ES', 'Spain', ['Málaga', 'Granada', 'Bilbao', 'Seville', 'Valencia', 'Barcelona', 'Madrid']],
  ['KR', 'South Korea', ['Jeonju', 'Jeju City', 'Gwangju', 'Daegu', 'Incheon', 'Busan', 'Seoul']],
  ['TR', 'Türkiye', ['Bursa', 'Konya', 'Antalya', 'Adana', 'İzmir', 'Ankara', 'Istanbul']],
  ['GB', 'United Kingdom', ['Cardiff', 'Bristol', 'Liverpool', 'Glasgow', 'Edinburgh', 'Manchester', 'London']],
  ['US', 'United States', ['Boston', 'Seattle', 'Philadelphia', 'Chicago', 'San Francisco', 'Los Angeles', 'New York']],
] as const;

const landmarks = [
  ['KH', 'Angkor Wat', 'Cambodia'], ['JP', 'Himeji Castle', 'Japan'],
  ['GR', 'Meteora', 'Greece'], ['ES', 'Alhambra', 'Spain'],
  ['ZW', 'Great Zimbabwe', 'Zimbabwe'], ['FR', 'Mont Saint-Michel', 'France'],
  ['TR', 'Cappadocia', 'Türkiye'], ['IN', 'Taj Mahal', 'India'],
  ['PE', 'Machu Picchu', 'Peru'], ['JO', 'Petra', 'Jordan'],
  ['CN', 'Great Wall', 'China'], ['EG', 'Pyramids of Giza', 'Egypt'],
  ['IT', 'Colosseum', 'Italy'], ['MX', 'Chichén Itzá', 'Mexico'],
] as const;

const templates = [fourFrontiers, fortuneBelt, landmarkStakes];

export function randomizePreset(map: BoardMap, randomInt = secureRandomInt): BoardMap {
  const preset = templates.find((template) => template.name === map.name);
  if (!preset || JSON.stringify(parseMap(preset)) !== JSON.stringify(parseMap(map))) return map;

  const places = new Map<string, { name: string; flag: string }>();
  const useLandmarks = preset === landmarkStakes;
  const pool = shuffle<readonly [string, string, string | readonly string[]]>(useLandmarks ? [...landmarks] : [...countries], randomInt);
  const sets = map.sets.map((set, index) => {
    const [flag, name, details] = pool[index];
    const spaces = map.spaces.filter((space) => space.type === 'property' && space.setId === set.id);
    const names = typeof details === 'string' ? [name] : shuffle([...details], randomInt);
    spaces.forEach((space, position) => places.set(space.id, { name: names[position], flag }));
    return { ...set, name: typeof details === 'string' ? details : name };
  });
  const decks = map.decks.map((deck) => ({ ...deck, cards: deck.cards.map((card) => {
    if (card.effect.type !== 'move-to') return card;
    const place = places.get(card.effect.spaceId);
    return place ? { ...card, text: `A last-minute ticket takes you to ${place.name}.` } : card;
  }) }));
  return { ...map, sets, spaces: map.spaces.map((space) => ({ ...space, ...places.get(space.id) })), decks };
}
