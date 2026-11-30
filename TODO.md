# v0.1 release checklist

- [x] Guest rooms, private invitations, public room listing, reconnect, and a hosted build.
- [x] Core rules and the requested house-rule switches, with simple bots and automated game simulations.
- [x] Map Studio with editable spaces, prices, rents, sets, cards, flags, colors, and JSON import/export.
- [x] Public GitHub repository connected to automatic Vercel deployments.
- [ ] Play a complete hosted match with friends; exercise purchases, trades, auctions, jail, mortgages, buildings, bankruptcy, and victory, then fix any issues found.
- [ ] Test reconnects, stale actions, and invitations across browsers and on phones; fix any blockers to finishing a game.
- [ ] Review small-screen usability, keyboard access, contrast, and the clarity of room, turn, and property controls.
- [ ] Add practical abuse protection for anonymous sign-ins, monitor free-tier usage, and establish a safe retention/cleanup policy.
- [ ] Record a versioned Supabase migration for the existing schema before making automated schema changes.

## After v0.1

- Continue the RichUp-inspired visual and interaction work: more polished board and deed artwork, movement and dice animations, sound, and more refined layouts.
- Improve the map-creation and discovery workflow, including easier ways to share and browse maps.
- Expand bot behavior and test more multiplayer edge cases.

- Add optional player accounts after the guest-only release. Decide on a free authentication provider and account recovery method; Supabase's built-in email sender only delivers to project-team addresses, so email sign-in for friends needs a suitable custom email service.
- Let signed-in players keep maps and profiles across devices, and decide how to migrate a guest's existing maps and room membership into an account.
