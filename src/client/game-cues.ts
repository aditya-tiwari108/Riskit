import type { Sound } from './sound';

export function outcomeCue(entries: string[], turnStarted: boolean, finished: boolean): Sound | undefined {
  const matches = (pattern: RegExp) => entries.some((entry) => pattern.test(entry));
  if (finished) return 'finish';
  if (matches(/ went to jail\.$/)) return 'jail';
  if (matches(/ paid \$\d+ in rent to .+\.$/)) return 'rent';
  if (matches(/ paid \$\d+ (?:in tax|to the bank|to leave jail|for repairs)\.$/)) return 'tax';
  if (matches(/ bought .+ for \$\d+\.$| won the auction for \$\d+\.$/)) return 'purchase';
  if (matches(/ completed a trade\.$/)) return 'tradeAccept';
  if (matches(/ declined .+'s trade\.$| cancelled the trade with .+\.$|^The trade expired:/)) return 'tradeDecline';
  if (matches(/ offered a trade to .+\.$/)) return 'tradeOffer';
  if (matches(/ bid \$\d+\.$/)) return 'bid';
  if (matches(/ passed Start and collected \$\d+\.$| collected \$[1-9]\d* from Vacation\.$/)) return 'income';
  if (turnStarted) return 'turn';
}
