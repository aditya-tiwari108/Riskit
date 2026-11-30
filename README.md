# Riskit

Riskit is an in-progress browser property-trading game for friends, with customizable rules and maps. The current build is a foundation, not a playable multiplayer release: the room button is intentionally disabled while the rules engine and backend are developed.

## Local development

Install Node.js and run:

```sh
npm install
npm run dev
```

Run `npm test` for the rules and map tests, and `npm run build` for the production build. The map studio saves its current draft in browser storage when available and can import/export JSON. Export a backup before clearing browser data. See [the product direction](docs/product.md) for scope and architecture.

## Work remaining

Complete and verify game rules, bots, guest identity, authorized room access, server-side game commands, persistent multiplayer and reconnects. Test end-to-end and deploy. The existing turn engine and hosted integration still need verification and must not be presented as a finished game. Optional accounts are deferred; see [TODO](TODO.md).
