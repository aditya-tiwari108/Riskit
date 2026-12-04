# Riskit!

Riskit is a free browser game for two to eight players. Buy properties, complete sets, and negotiate trades while trying to stay solvent. Play as a guest with friends or fill open seats with bots.

**[Play Riskit](https://playriskit.vercel.app/)**

## Playing with friends

Enter a nickname and create a private game. Share the invite link or room code, then choose your tokens and start the game. Use **Public rooms** to find an open table. Reopen the same invite in the same browser to return to your seat.

- Buy, trade, mortgage, and develop properties. Rooms support auctions, rent, debt, Surprise and Treasure cards, and optional bots. Pending trade offers leave play open.
- Choose a board and configure starting cash, the Start payout, auctions, rent, and building rules. In new rooms, Vacation makes players miss their next turn by default. **Vacation cash** is a separate rule that pays out the pot collected from taxes and bank payments. Turn both off for a classic Free Parking space.
- Build a board in Map Studio. Edit spaces, property sets, prices, rents, and card decks, then export your board as JSON or publish it to the Community library.
- Use room chat and invite links with guest access. The server validates dice, turns, and transactions, while Supabase stores room state and sends live update notifications.

## Get the code

Install Git, npm, and Node.js 22.12 or newer.

```sh
git clone https://github.com/aditya-tiwari108/Riskit.git
cd Riskit
npm ci
```

## Play on your local network

This mode uses one in-memory game server. It needs no accounts, API keys, or cloud services. Rooms and published maps last until the server stops. Browser map drafts and exported JSON files can be kept for later.

On macOS or Linux, run:

```sh
RISKIT_LOCAL_DEMO=1 VITE_RISKIT_LOCAL_DEMO=1 npm run dev -- --host 0.0.0.0
```

In Windows PowerShell, run:

```powershell
$env:RISKIT_LOCAL_DEMO = '1'
$env:VITE_RISKIT_LOCAL_DEMO = '1'
npm run dev -- --host 0.0.0.0
```

Everyone on the same network opens the **Network** URL printed by Vite, typically `http://<host-ip>:5173`. The host should open that address too, so invite links contain an address friends can reach. Create a room and share its code or copy the full invite URL from the address bar. Keep the terminal running for the match. If friends cannot connect, allow the printed port on your private network firewall and check that Wi-Fi client isolation is off.

## Host a copy for friends anywhere

1. Fork the repository and create your own Supabase project. Enable **Anonymous sign-ins** in Authentication. See the [Supabase guest sign-in guide](https://supabase.com/docs/guides/auth/auth-anonymous).
2. In the Supabase SQL Editor for the new project, run [rooms.sql](supabase/schemas/rooms.sql), then [maps.sql](supabase/schemas/maps.sql). These files set up room storage, membership, Realtime notifications, and community maps. To expire abandoned rooms automatically, enable [Supabase Cron](https://supabase.com/docs/guides/cron) and schedule `select public.riskit_expire_closed_rooms();` every five minutes.
3. Import the fork into Vercel. Use `npm run build` as the build command and `dist` as the output directory. Enter the following values in Vercel's [environment variable settings](https://vercel.com/docs/environment-variables), using the URL and keys from your own Supabase project.

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Your Supabase project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable key |
   | `SUPABASE_URL` | The same project URL for the room API |
   | `SUPABASE_PUBLISHABLE_KEY` | The same publishable key for guest verification |
   | `SUPABASE_SECRET_KEY` | Your Supabase secret key for the server only |

4. Deploy, open your new Vercel URL, and create a private room to check the setup. Share that room's link with friends.

[`.env.example`](.env.example) lists the same keys for local configuration. Keep the secret key out of Git and browser-facing variables. For local testing with the hosted backend, configure the same values for Vercel's Development environment and run [`npx vercel dev`](https://vercel.com/docs/cli/dev) in the linked project. The LAN commands above remain separate from this setup.

## Development

```sh
npm test
npm run build
```

The React client is in `src/`, the game rules are in `src/game/`, and the authenticated room API is in `api/room.ts`. See [TODO.md](TODO.md) for planned work.
