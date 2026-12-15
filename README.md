# Football Organisation

Static PWA (`index.html`) + Supabase (database, auth, push edge function).

## Structure
```
index.html                      the whole app (HTML + CSS + JS; lowercase for case-sensitive hosts)
sw.js, manifest.webmanifest     offline / installable app + push display
_headers, _redirects            Netlify/Cloudflare hosting rules
icons/, blow.mp3                uploaded SVG icon, wordmark, platform PNG icons and audio
data.sql                        the ENTIRE database (tables, security, functions, reminder schedule)
supabase/functions/send-push/   edge function that sends the reminders
```

## Setup
1. Supabase -> Authentication -> Users -> **Add user**: `hleague@hla-admin.com` + your password, tick *Auto Confirm User*.
2. Supabase -> SQL Editor -> paste `data.sql` -> **Run** (safe to run again; check table at the bottom).
3. Deploy the `send-push` function and set its secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
4. Deploy the project root to your host. For Vercel, use the folder containing `index.html`,
   select the **Other** framework preset, and leave the build command empty.

## Reset an existing platform
To clear the app and start fresh, back up anything you may need, then run `reset_app_data.sql`
in the intended Supabase project's SQL Editor. This permanently deletes player profiles,
match history, ratings, availability, push subscriptions, and all non-admin login accounts
and sessions. It preserves the database setup and configured admin account, and resets the
match schedule to Wednesday at 19:00. The admin will need to sign in again. Reload the app on
each device after the reset; saved sessions for deleted accounts are detected and cleared
automatically, and those users will need to sign in or create a new account.
If `admin_user` is empty, the script restores the admin link using the configured admin email;
update that email inside `reset_app_data.sql` first if you changed it.

## Changing the admin email
Change the email of the admin user in Supabase -> Authentication -> Users, then update `ADMIN_EMAIL`
in `index.html`. For a new setup or an unset admin account, keep the `admin_email` value in `data.sql`
in sync; once the `admin_user` row is configured, admin rights follow the account ID.

## Performance notes
- `sw.js` serves the app from the device cache first and updates in the background; an "Actualiser" bar appears when a new version is found. Bump `CACHE` in `sw.js` after changing files in `vendor/` or `assets/`.
- Supabase JS is self-hosted in `vendor/`; the card background is `assets/card-bg.webp`.
- Player photos are loaded after the first screen and cached on the device; the last data is saved locally and shown instantly on open.
