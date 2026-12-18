# Releasing ShopLi

Three things ship separately: the Android `.apk`, the web dashboard, and your backups. All commands below are for PowerShell in the project folder.

## 1. Android `.apk` (EAS Build)

You need a free Expo account (expo.dev).

```powershell
npx eas-cli login
npx eas-cli init
```

`init` creates the project on Expo and adds a project id and owner to `app.json`. Commit that change.

The cloud build does not see your local `.env` file, so give it the same three values once:

```powershell
npx eas-cli env:set --environment production --name EXPO_PUBLIC_SUPABASE_URL --value "https://tfzufgxianggatkehwrn.supabase.co" --visibility plaintext
npx eas-cli env:set --environment production --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "<your sb_publishable_ key>" --visibility plaintext
npx eas-cli env:set --environment production --name EXPO_PUBLIC_OFF_USER_AGENT --value "ShopLi/1.0 (family store app)" --visibility plaintext
```

(The publishable key ships inside the app anyway; Row-Level Security is what protects the data. Never use the secret / service_role key.)

Build the installable file:

```powershell
npx eas-cli build --platform android --profile apk
```

- The first time, say yes when it offers to generate an Android keystore. Expo keeps it for you.
- Run `npx eas-cli credentials` once afterwards and download a copy of the keystore. Without that same key you cannot update an installed app.
- When the build finishes you get a link and QR code. Open it on the phone, download the `.apk`, and allow "Install unknown apps" for your browser when asked.
- To ship an update later: raise `version` in `app.json` if you like and run the same build command. The build number goes up by itself.

## 2. Web dashboard (Cloudflare Pages)

1. Push the repo to GitHub (done).
2. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git > pick `ShopLi`.
3. Build settings:
   - Framework preset: None
   - Build command: `npx expo export --platform web`
   - Build output directory: `dist`
4. Environment variables (Production): the same three `EXPO_PUBLIC_...` values as above, plus `NODE_VERSION` = `22`.
5. Save and deploy. Every push to `main` redeploys.

Check it locally first with `npm run export:web`; it writes the site to `dist/` (git ignores it).

Install it like an app: open the site in Chrome (Android or computer) and choose "Install app" / "Add to Home screen". On iPhone use Safari > Share > Add to Home Screen. The camera works on the site because Pages serves it over HTTPS.

Supabase settings to check (Dashboard > Authentication):
- Sign In / Providers > Email: leave "Confirm email" OFF unless you set up your own email sender (the built-in one is heavily rate-limited).
- URL Configuration: set Site URL to your Pages address.

## 3. Backups

Free Supabase projects do not give you downloadable backups, so take your own.

```powershell
$env:BACKUP_EMAIL="you@example.com"
$env:BACKUP_PASSWORD="your ShopLi password"
npm run backup
```

Sign in as the store OWNER (only the owner can read every sale). It saves one JSON file per table in `backups/<date>/`. That folder is ignored by git on purpose, because the repository is public and this is your business data. Copy the folder to a USB drive or a private cloud drive.

Do this weekly, and before any big CSV import. The dashboard's Import / Export page also exports products, sales and customer tabs as CSV for spreadsheets.

Close the window afterwards (or run `Remove-Item Env:BACKUP_PASSWORD`) so the password does not stay in that session.

## Before you hand it to the store

- Sign up fresh on a second phone, join with the QR code, and make a sale as a cashier.
- Turn off "Confirm email" if sign-up says "check your email".
- Have someone read the Terms page. It is a plain starter text, not legal advice.
