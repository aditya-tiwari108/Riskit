export type ColorSet = { id: string; name: string; color: string; houseCost: number };
export const transportModes = ['air', 'rail', 'bus'] as const;
export type TransportMode = typeof transportModes[number];
export type CashTaxRate = [min: number, max: number];
export const incomeTaxRate: CashTaxRate = [10, 15];

export type Space = (
  | { id: string; type: 'start' | 'jail' | 'parking' | 'go-to-jail'; name: string }
  | { id: string; type: 'property'; name: string; setId: string; price: number; rent: [number, number, number, number, number, number] }
  | { id: string; type: 'station'; name: string; price: number; rents?: number[]; mode?: TransportMode }
  | { id: string; type: 'utility'; name: string; price: number; multipliers?: [number, number] }
  | { id: string; type: 'rebate'; name: string; amount: number }
  | ({ id: string; type: 'tax'; name: string } & (
      { amount: number; cashRate?: never } | { cashRate: CashTaxRate; amount?: never }
    ))
  | { id: string; type: 'card'; name: string; deckId: string }
) & { flag?: string; tileColor?: string };

export type CardEffect =
  | { type: 'collect' | 'pay'; amount: number }
  | { type: 'move-to'; spaceId: string; collectStart: boolean }
  | { type: 'move-nearest'; target: 'station' | 'utility'; specialRent: boolean }
  | { type: 'move-by'; spaces: number }
  | { type: 'go-to-jail' | 'get-out-of-jail' }
  | { type: 'pay-each' | 'collect-from-each'; amount: number }
  | { type: 'repairs'; house: number; hotel: number };

export type Card = { id: string; text: string; effect: CardEffect };
export type Deck = { id: string; name: string; cards: Card[] };
export type BoardMap = {
  version: 1;
  name: string;
  description: string;
  theme: { board: string; accent: string; tileArt?: 'gorakhpur-postcards'; showPropertySets?: boolean };
  startCash: number;
  salary: number;
  spaces: Space[];
  sets: ColorSet[];
  decks: Deck[];
};

export type GameSettings = {
  maxPlayers: number;
  privateRoom: boolean;
  allowBots: boolean;
  doubleSetRent: boolean;
  vacationCash: boolean;
  vacationSkipTurn?: boolean;
  auction: boolean;
  noRentInJail: boolean;
  mortgage: boolean;
  evenBuild: boolean;
  startingCash: number;
  passStartCash?: number;
  randomizeOrder: boolean;
};

export const defaultSettings: GameSettings = {
  maxPlayers: 4, privateRoom: true, allowBots: false, doubleSetRent: true,
  vacationCash: false, vacationSkipTurn: true, auction: true, noRentInJail: false, mortgage: true,
  evenBuild: true, startingCash: 1500, randomizeOrder: true,
};

export const startPayout = (map: BoardMap, settings: GameSettings) => settings.passStartCash ?? map.salary;
