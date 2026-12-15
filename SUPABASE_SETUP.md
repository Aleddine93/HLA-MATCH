# Supabase setup

1. In [supabase-config.js](supabase-config.js), set the Project URL and public anon/publishable key. The Admin login ID `admin` is mapped to `alaeddine.gritli@hochdorf.com`; keep the service-role/secret key out of this website.
2. In Supabase Authentication, create the Admin user `alaeddine.gritli@hochdorf.com` and set its password.
3. Open the Supabase SQL Editor and run [supabase-setup.sql](supabase-setup.sql). It creates the content and brandbook tables, the public asset bucket, access policies, and adds the Admin user to the allowlist.
4. Open `/login/`, sign in with ID `admin` and your Supabase password, then edit content in Admin and select **Save changes**. Uploaded assets go to the `dam-assets` bucket.

The Project URL and anon/publishable key are intended for browser use. Admin writes and uploads are protected by database and Storage policies that check membership in `dam_admins`.

The Admin login ID maps to a Supabase Auth email in the shared browser config, so the ID/email mapping is visible in the site source. The password is never stored there; Supabase Auth verifies it.
