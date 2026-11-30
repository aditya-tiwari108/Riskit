# Follow-up ideas

- Add optional player accounts after the guest-only release. Decide on a free authentication provider and account recovery method; Supabase's built-in email sender only delivers to project-team addresses, so email sign-in for friends needs a suitable custom email service.
- Let signed-in players keep maps and profiles across devices, and decide how to migrate a guest's existing maps and room membership into an account.
- Add a reviewed retention policy for inactive rooms, request records, and anonymous guest identities, with a safe cleanup process.
- Add abuse protection for anonymous sign-ins and monitor free-tier usage.
- Establish a versioned Supabase migration history for the existing schema before automating future schema changes.
