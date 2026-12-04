import type { RoomView } from './online';
import { mortgageError, mortgageValue, unmortgageCost } from '../game/economy';
import { buyProperty, canImproveProperty, endTurn } from '../game/turns';

type VisibleGame = NonNullable<RoomView['state']>;

export function previewPurchase(game: VisibleGame, actor: string): VisibleGame | null {
  try { return buyProperty(game, actor); }
  catch { return null; }
}

export function previewEndTurn(game: VisibleGame, actor: string): VisibleGame | null {
  try { return endTurn(game, actor); }
  catch { return null; }
}

// Use the same validation and values as the server, without inventing hidden deck data.
export function previewMortgage(game: VisibleGame, actor: string, spaceId: string, mortgage: boolean): VisibleGame | null {
  if (!['roll', 'buy', 'end'].includes(game.phase) || (!mortgage && !canImproveProperty(game, actor))) return null;
  const player = game.players.find((item) => item.id === actor);
  const space = game.map.spaces.find((item) => item.id === spaceId);
  if (!player || player.bankrupt || !space || !('price' in space) || mortgageError(game.map, game.settings, game.holdings, actor, spaceId, mortgage, player.cash)) return null;
  return {
    ...game,
    holdings: { ...game.holdings, [spaceId]: { ...game.holdings[spaceId], mortgaged: mortgage } },
    players: game.players.map((item) => item.id === actor ? { ...item, cash: item.cash + (mortgage ? mortgageValue(space.price) : -unmortgageCost(space.price)) } : item),
  };
}
