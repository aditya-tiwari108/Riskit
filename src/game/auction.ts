import type { GameState } from './turns';

export const auctionOpeningMs = 10_000;
export const auctionExtensionMs = 5_000;
export const auctionBotDelayMs = 950;
export const auctionReadyMs = 25_000;
export const auctionStartDelayMs = 400;
export const auctionRaises = [2, 10, 100] as const;
export const maxAuctionBid = 1_000_000;

export function auctionBotOffer({ auction, players, map, pendingSpace }: Pick<GameState, 'auction' | 'players' | 'map' | 'pendingSpace'>) {
  if (!auction?.id) return undefined;
  const space = map.spaces.find((item) => item.id === pendingSpace);
  if (!space || !('price' in space)) return undefined;
  const limit = Math.floor(space.price * 0.8);
  for (const player of players) {
    if (!player.isBot || player.bankrupt || !auction.bidders.includes(player.id) || player.id === auction.highestBidder) continue;
    const ceiling = Math.min(player.cash, limit, maxAuctionBid);
    const increment = auction.bid + 10 <= ceiling ? 10 : auctionRaises[0];
    if (auction.bid + increment <= ceiling) return { actor: player.id, bid: auction.bid + increment };
  }
}
