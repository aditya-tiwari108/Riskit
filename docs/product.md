# Riskit: product and implementation direction

Riskit is a free, browser-based property trading game for friends. Guests can join a private room by invitation. The first release needs a complete classic game, a useful board editor, and the room settings listed below. Optional accounts are deferred by user request. Its artwork and names should be original.

## Room settings

The host can choose a player limit, room privacy, whether bots can join, a board, starting cash and whether to randomize player order. Gameplay switches include double base rent for a complete undeveloped set, taxes and bank payments accumulating on the vacation space, auctions for declined properties, no rent collection while the owner is in jail, mortgages, and even building and selling across a set. Settings and the selected map are copied into the room when it is created, so later edits cannot change an ongoing match.

## Game requirements

Dice and movement, passing start, purchasing and rent, color sets, houses and hotels, cards, jail, trading, auctions, mortgage and unmortgage, debt and bankruptcy, turn order, victory and reconnecting must work together. Simple bots should handle the full rules. The server must validate every action and handle simultaneous requests atomically. A browser must never be trusted to decide dice, ownership, money, or a winner. Tests should cover both rule variants and complete multiplayer flows.

## Maps

A map is a versioned data document, validated before it can be selected. The editor allows customization of spaces, property names and economics, station rent schedules, utility dice multipliers, color sets, cards, flags, individual tile colors, and board appearance, subject to the game engine's supported mechanics. A game uses a snapshot of the map, not a live reference. Older maps without custom station or utility values retain classic defaults.

## Proposed architecture

React and TypeScript on Vercel provide the interface. A server-side authoritative command handler validates player identity and applies the rules to persisted room state; transactions or optimistic version checks prevent competing actions from overwriting each other. Supabase is a candidate for guest identities, durable state and Realtime notifications. Room access must be enforced on the server and database, not just hidden behind a URL. Realtime events are notifications; clients reload authoritative state after reconnects or missed events. Secrets stay on the server. The precise deployment setup depends on available free accounts and verification of the hosted configuration.

## Visual direction

A dark tabletop with rounded, distinct spaces and a focused central play area. The palette uses black (#0c0c0c), charcoal (#2c2c2c and #4a4a4a), and warm beige (#bea98e). Property-set colors and optional country flags make spaces easier to distinguish. Use clear type, deliberate spacing, strong contrast, keyboard access and responsive layouts. Avoid imitating RichUp's logo or artwork.

## Free-tier constraints

Vercel Hobby is intended for personal, noncommercial use and has usage limits. Supabase Free has usage limits and may pause an inactive project. Neither provides a promise of unlimited players or permanent availability. No paid plan should be enabled as part of this project without the user's instruction.
