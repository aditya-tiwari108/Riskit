# Riskit

Riskit is a free, in-progress browser property-trading game for friends. Guest players can create rooms, invite friends, add bots, choose house rules, and customize a board in Map Studio. Maps can be exported and imported as JSON; drafts are stored in the current browser.

The game uses a server-authoritative rules engine, Supabase guest identities and database persistence, and Vercel hosting. Room state is validated on the server; Supabase Realtime notifies players to refresh their view. The hosted game has been smoke-tested with a bot, but broader multiplayer and full-game testing are still needed.

## Local development

Install Node.js, then run:

```sh
npm install
npm run dev
npm test
npm run build
```

Online play requires the environment variables described in [.env.example](.env.example) and the database schema in [supabase/schemas/rooms.sql](supabase/schemas/rooms.sql). Never put a Supabase secret or service-role key in browser code or commit it to the repository. See [the product direction](docs/product.md) and [TODO](TODO.md) for scope and remaining work.
