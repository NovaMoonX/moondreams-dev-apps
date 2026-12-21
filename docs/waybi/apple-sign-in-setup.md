# Turning on Sign in with Apple for Waybi

Until these steps are done, tapping Apple in Waybi shows "Apple sign-in isn't ready yet. Use Google for now." Google
sign-in works without them. They take about 15 minutes, split between Apple's developer site and the Firebase console.

## In Apple's developer site (developer.apple.com, Certificates, Identifiers & Profiles)

1. **App ID:** open the `dev.moondreams.waybi` identifier and tick **Sign in with Apple** (as a primary App ID). EAS
   may already have done this when it built the iPhone app, since `app.config.js` sets `usesAppleSignIn`.
2. **Services ID** (Android's sign-in page needs one): add an identifier of type **Services IDs**, for example
   `dev.moondreams.waybi.signin`, tick **Sign in with Apple**, press **Configure**, pick `dev.moondreams.waybi` as the
   primary App ID, and add the domain and return URL that Firebase shows in step 5 below.
3. **Key:** under **Keys**, add one with **Sign in with Apple** ticked, linked to `dev.moondreams.waybi`. Download the
   `.p8` file (Apple lets you download it once) and note its **Key ID**. Keep the file out of the repo.
4. **Team ID:** shown at the top right of the developer site, the same team as Angelia.

## In the Firebase console (project moondreams-dev-apps)

5. **Authentication, Sign-in method, Add new provider, Apple:** turn it on. The panel shows the callback URL to copy
   into the Services ID's return URLs in step 2 (it ends in `/__/auth/handler`), and its host is the domain to add.
6. In the same panel, under **OAuth code flow configuration**, fill in the Services ID, the Team ID, the Key ID and the
   contents of the `.p8` file, then save.

## Optional: mail to people who hide their email

7. People who pick Apple's **Hide My Email** get an address ending in `privaterelay.appleid.com`. For mail from
   Firebase (like a link to confirm an email) to reach them, add Firebase's sending address under **Services, Sign in
   with Apple for Email Communication** in Apple's developer site. Firebase shows that address under
   **Authentication, Templates**.

## Checking it

Sign in with Apple on an iPhone build, and with the small Apple link on an Android build. Both should land in the
same Firebase user, because step 2 groups the Services ID with the app's own App ID, so Apple gives the same user id
both times.
