import type { Sound } from './sound';

type CueContext = {
  turnStarted?: boolean;
  finished?: 'win' | 'loss';
  auctionStarted?: boolean;
  tradeInvolvesSeat?: boolean;
  rentReceived?: boolean;
  incomeReceived?: boolean;
  releasedFromJail?: boolean;
};

export function outcomeCue(entries: string[], context: CueContext = {}): Sound | undefined {
  const matches = (pattern: RegExp) => entries.some((entry) => pattern.test(entry));
  if (context.finished) return context.finished;
  if (matches(/ went to jail\.$/)) return 'jail';
  if (context.releasedFromJail) return 'jailRelease';
  if (matches(/ went bankrupt\.$/)) return 'playerOut';
  if (matches(/ paid \$[1-9]\d* in rent to .+\.$/)) return context.rentReceived ? 'income' : 'rent';
  if (matches(/ paid \$[1-9]\d* (?:in tax(?: \(\d+% of cash\))?|to the bank|to leave jail|for repairs)\.$/)) return 'tax';
  if (matches(/ paid \$[1-9]\d* to another player\.$/)) return context.incomeReceived ? 'income' : 'tax';
  if (matches(/ bought .+ for \$\d+\.$| won the auction for \$\d+\.$/)) return 'purchase';
  if (matches(/ completed a trade\.$/)) return 'tradeAccept';
  if (matches(/ declined .+'s trade\.$| cancelled the trade with .+\.$|^The trade expired:/)) return 'tradeDecline';
  if (matches(/ offered a trade to .+\.$/)) return context.tradeInvolvesSeat ? 'tradeOffer' : 'tradeOfferOther';
  if (context.auctionStarted || matches(/ bid \$\d+\.$/)) return 'bid';
  if (context.incomeReceived || matches(/ passed Start and collected \$[1-9]\d*\.$| collected \$[1-9]\d* from Vacation\.$| received a \$[1-9]\d* rebate\.$/)) return 'income';
  if (context.turnStarted) return 'turn';
}

export function mentionsPlayer(message: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])@${escaped}(?![\\p{L}\\p{N}_])`, 'iu').test(message);
}
