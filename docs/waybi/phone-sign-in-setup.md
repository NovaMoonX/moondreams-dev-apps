# Turning on phone numbers for Waybi

Waybi asks people to add a phone number so they can get back in if they lose their Google or Apple account, and the
number then works as a way to sign in. Until these steps are done, adding a number says "Phone numbers aren't turned
on yet." Everything else works without them.

## Cost

Firebase charges per text sent: $0.01 in the US, and the first 10 texts a day are free (Google's Identity Platform
pricing page). Waybi texts only US numbers, and only when someone adds or signs in with a number.

## In the Firebase console (project moondreams-dev-apps)

1. **Authentication, Sign-in method, Add new provider, Phone:** turn it on.
2. **Authentication, Settings, SMS region policy:** choose **Allow** and pick only **United States**. This blocks the
   text fraud that sends codes to costly numbers abroad.
3. **Authentication, Settings, User account linking:** check that **Link accounts that use the same email** is picked
   (Firebase's default). Waybi relies on it to keep one account per person across Google and Apple.

## For iPhones

4. **Project settings, Cloud Messaging, Apple app configuration:** upload an **APNs authentication key** (a `.p8`
   from Apple's developer site, Keys, with **Apple Push Notifications service** ticked). Firebase uses a silent push
   to check the iPhone before texting it; without the key it shows a web check (reCAPTCHA) first instead.

## For Android

5. Nothing new if Google sign-in already works: phone numbers use the same app fingerprints (SHA-1 and SHA-256) in
   **Project settings, Your apps**, and Play Integrity checks the phone before the text goes out.

## Checking it

On a test build, open **Your account**, tap **Add** beside **Phone number**, and enter your number. A text arrives with a
6-digit code. Then sign out, tap **Use my phone number** on the sign-in screen, and sign in with it.
