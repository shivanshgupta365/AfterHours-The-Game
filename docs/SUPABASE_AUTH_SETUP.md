# Supabase Auth handoff

AFTERHOURS uses one browser-side PKCE exchange at `/auth/callback`. The app also
accepts Supabase's `token_hash` confirmation format so an email link can be
opened in a different browser or device without depending on the browser that
requested it.

## URL configuration

Set the production Site URL to:

```text
https://afterhours-dun.vercel.app
```

Allow these exact callback patterns for production and the canonical local
development server:

```text
https://afterhours-dun.vercel.app/auth/callback**
http://127.0.0.1:4173/auth/callback**
```

Add a preview callback only while testing that specific Vercel preview. Remove
stale preview URLs after the release.

## Email templates

Update both **Confirm signup** and **Magic link** in Authentication → Email
Templates. The app always supplies a `.RedirectTo` URL that already contains
the selected role and safe next route, so append the token fields with `&`:

```html
<h2>Answer the AFTERHOURS signal</h2>
<p>Confirm this email to secure your character and night shift.</p>
<p>
  <a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">
    Confirm email and enter the city
  </a>
</p>
<p>This one-use link expires shortly. Ignore it if you did not request it.</p>
```

Do not use a fixed localhost URL or the default `ConfirmationURL` in these two
templates. The application callback verifies the token hash directly, checks
that the resulting email is verified, and then restores only a same-origin
route.

## Rate-limit behavior

The client blocks repeated sends for 60 seconds and keeps the most recent email
and role until the callback succeeds. Supabase remains the authority for email
delivery and rate limits. If the provider reports a limit, the UI tells the
operator to use the newest email or wait before trying again; it never displays
provider implementation details.

## SpacetimeDB OIDC policy

Each newly published V2 database starts fail-closed. Its database owner must
configure the matching Supabase issuer and JWT audience before any verified
account reducer, including character claim redemption, can run:

```bash
spacetime call --no-config --server maincloud afterhours-v2-staging-0909 \
  configure_auth_policy \
  '"https://rovcmimmzqdotjolptce.supabase.co/auth/v1"' \
  '"authenticated"'
```

Run the deployment gate immediately afterward. It fails when the row is absent
or does not match the expected issuer and audience:

```bash
TEST_SPACETIME_DATABASE=afterhours-v2-staging-0909 \
TEST_SPACETIME_SERVER=maincloud \
TEST_OIDC_ISSUER=https://rovcmimmzqdotjolptce.supabase.co/auth/v1 \
TEST_OIDC_AUDIENCE=authenticated \
node qa/v2-deployment-oidc-smoke.mjs
```
