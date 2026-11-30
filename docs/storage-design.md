# Room storage design

The declarative schema in `supabase/schemas/rooms.sql` backs the hosted Riskit project. It was initially applied through the Supabase SQL editor; a versioned migration history still needs to be established before future schema changes are automated.

The server verifies each Supabase access token with Auth before using its user ID. The browser never receives the service key. A server-only rooms table stores the complete game, including shuffled card order, and is inaccessible to anonymous or authenticated Data API roles. The server returns a redacted state only after checking membership. Invite secrets contain 192 random bits, are stored only as hashes, and are transmitted to the server in a request body; links should place the secret in the URL fragment so it is not sent in web request URLs.

Database operations must be atomic:

- Create a room and its first membership together.
- Join only a waiting room, validate the invite for private rooms, enforce the player limit, insert the membership and update the room version in one transaction. Rejoining an existing seat must not create a second seat.
- Save a command only when the room version matches, and record its request ID in the same transaction. A repeated request must never apply twice.
- Publish only a room ID and version to a separate updates table. Its RLS policy permits a user to read updates only for rooms where that user has membership. No game state, deck order or invite data belongs in notifications.

All data tables need RLS enabled. The rooms and request ledger have no browser-accessible policies or grants. Membership permits a player to read only their own membership; the updates policy checks that membership. Server-only functions should use invoker rights and be executable only by the service role. Private rooms must not appear in public listings. Use foreign keys and indexes on membership lookup and clean up old rooms and anonymous identities according to a documented retention policy.

The API uses a version check rather than holding a database transaction open while running game logic. A conflicting request returns a refresh-and-retry response. The create, join and compare-and-swap RPCs are implemented in the schema and covered by database policy tests. Ongoing production verification, retention, and abuse protection remain important before broader use.
