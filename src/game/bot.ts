import { auctionAction, buyProperty, changeBuilding, changeMortgage, declareBankruptcy, declineProperty, drawCard, endTurn, proposeTrade, respondToTrade, roll, secureRandomInt, sellSetBuildings, settleDebt, tradeAcceptanceAllowed, useJailCard, type GameState } from './turns.ts';

/** One deterministic decision at a time; the authoritative server invokes this only for bot seats. */
export function stepBot(state: GameState, botId: string, randomInt: (max: number) => number = secureRandomInt, now: number = Date.now()): GameState | null {
  const player = state.players.find((item) => item.id === botId);
  if (!player || player.bankrupt || !player.isBot) return null;
  if (state.trade?.to === botId && tradeAcceptanceAllowed(state)) {
    const offer = state.trade;
    const valueOf = (ids: string[]) => ids.reduce((total, id) => {
      const space = state.map.spaces.find((item) => item.id === id);
      const price = space && 'price' in space ? space.price : 0;
      return total + (state.holdings[id]?.mortgaged ? price / 2 : price);
    }, 0);
    const offered = offer.giveCash + valueOf(offer.giveProperties) + offer.giveCards.length * 50;
    const requested = offer.receiveCash + valueOf(offer.receiveProperties) + offer.receiveCards.length * 50;
    const accept = offered > 0 && offered >= requested;
    return respondToTrade(state, botId, accept);
  }
  if (state.phase === 'auction' && state.auction?.turn === botId) {
    const space = state.map.spaces.find((item) => item.id === state.pendingSpace);
    const ceiling = space && 'price' in space ? Math.min(player.cash, Math.floor(space.price * 0.8)) : 0;
    const bid = state.auction.bid + 10;
    return auctionAction(state, botId, bid <= ceiling ? bid : null, now);
  }
  if (state.phase === 'debt' && state.debt?.playerId === botId) {
    if (player.cash >= state.debt.amount) return settleDebt(state, botId, randomInt);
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
    return declareBankruptcy(state, botId, now);
  }
  if (state.players[state.current].id !== botId) return null;
  switch (state.phase) {
    case 'roll':
      if (player.inJail && player.jailCards.length) return useJailCard(state, botId, 0);
      return roll(state, botId, [randomInt(6) + 1, randomInt(6) + 1], randomInt);
    case 'buy': {
      const space = state.map.spaces.find((item) => item.id === state.pendingSpace);
      return space && 'price' in space && player.cash >= space.price ? buyProperty(state, botId) : declineProperty(state, botId, now);
    }
    case 'card': return drawCard(state, botId, randomInt);
    case 'end':
      for (const [id, holding] of Object.entries(state.holdings)) {
        if (holding.owner !== botId || holding.buildings >= 5) continue;
        const space = state.map.spaces.find((item) => item.id === id);
        if (!space || space.type !== 'property') continue;
        const cost = state.map.sets.find((set) => set.id === space.setId)?.houseCost ?? 0;
        if (player.cash < cost + 200) continue;
        try { return changeBuilding(state, botId, id, 1); } catch { /* Try the next property. */ }
      }
      if (player.lastTradeTurn !== state.turnSerial) {
        for (const set of state.map.sets) {
          const group = state.map.spaces.filter((space) => space.type === 'property' && space.setId === set.id);
          const owned = group.filter((space) => state.holdings[space.id]?.owner === botId);
          const missing = group.filter((space) => state.holdings[space.id]?.owner !== botId);
          if (!owned.length || missing.length !== 1 || missing[0].type !== 'property') continue;
          const target = state.holdings[missing[0].id]?.owner;
          const price = Math.ceil(missing[0].price * 1.75);
          if (!target || player.cash < price + 200) continue;
          try {
            const next = proposeTrade(state, botId, { to: target, giveCash: price, receiveCash: 0, giveProperties: [], receiveProperties: [missing[0].id], giveCards: [], receiveCards: [] });
            next.players.find((item) => item.id === botId)!.lastTradeTurn = state.turnSerial;
            return next;
          } catch { /* An improved set cannot be traded. */ }
        }
      }
      return endTurn(state, botId);
    default: return null;
  }
}
