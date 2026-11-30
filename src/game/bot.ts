import { auctionAction, buyProperty, changeBuilding, changeMortgage, declareBankruptcy, declineProperty, drawCard, endTurn, respondToTrade, roll, secureRandomInt, sellSetBuildings, settleDebt, useJailCard, type GameState } from './turns';

/** One deterministic decision at a time; the authoritative server invokes this only for bot seats. */
export function stepBot(state: GameState, botId: string, randomInt: (max: number) => number = secureRandomInt): GameState | null {
  const player = state.players.find((item) => item.id === botId);
  if (!player || player.bankrupt || !player.isBot) return null;
  if (state.phase === 'trade' && state.trade?.to === botId) return respondToTrade(state, botId, false);
  if (state.phase === 'auction' && state.auction?.turn === botId) {
    const space = state.map.spaces.find((item) => item.id === state.pendingSpace);
    const ceiling = space && 'price' in space ? Math.min(player.cash, Math.floor(space.price * 0.8)) : 0;
    const bid = state.auction.bid + 10;
    return auctionAction(state, botId, bid <= ceiling ? bid : null);
  }
  if (state.phase === 'debt' && state.debt?.playerId === botId) {
    if (player.cash >= state.debt.amount) return settleDebt(state, botId);
    // Sell buildings before mortgaging; try every property because even-building rules may constrain the order.
    for (const [id, holding] of Object.entries(state.holdings)) {
      if (holding.owner !== botId || holding.buildings === 0) continue;
      try { return changeBuilding(state, botId, id, -1); } catch { /* Try the next property. */ }
    }
    for (const set of state.map.sets) {
      try { return sellSetBuildings(state, botId, set.id); } catch { /* Try the next set. */ }
    }
    for (const [id, holding] of Object.entries(state.holdings)) {
      if (holding.owner !== botId || holding.mortgaged) continue;
      try { return changeMortgage(state, botId, id, true); } catch { /* Try the next property. */ }
    }
    return declareBankruptcy(state, botId);
  }
  if (state.players[state.current].id !== botId) return null;
  switch (state.phase) {
    case 'roll':
      if (player.inJail && player.jailCards.length) return useJailCard(state, botId, 0);
      return roll(state, botId, [randomInt(6) + 1, randomInt(6) + 1]);
    case 'buy': {
      const space = state.map.spaces.find((item) => item.id === state.pendingSpace);
      return space && 'price' in space && player.cash >= space.price ? buyProperty(state, botId) : declineProperty(state, botId);
    }
    case 'card': return drawCard(state, botId);
    case 'end':
      for (const [id, holding] of Object.entries(state.holdings)) {
        if (holding.owner !== botId || holding.buildings >= 5) continue;
        const space = state.map.spaces.find((item) => item.id === id);
        if (!space || space.type !== 'property') continue;
        const cost = state.map.sets.find((set) => set.id === space.setId)?.houseCost ?? 0;
        if (player.cash < cost + 200) continue;
        try { return changeBuilding(state, botId, id, 1); } catch { /* Try the next property. */ }
      }
      return endTurn(state, botId);
    default: return null;
  }
}
