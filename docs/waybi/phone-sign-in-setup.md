# Turning on phone numbers for Waybi

Waybi asks people to add a phone number so they can get back in if they lose their Google or Apple account, and the
number then works as a way to sign in. Until these steps are done, adding a number says "Phone numbers aren't turned
on yet." Everything else works without them.

## Cost

Firebase charges per text sent: $0.01 in the US, and the first 10 texts a day are free (Google's Identity Platform
pricing page). Waybi texts only US numbers, and only when someone adds or signs in with a number.

## Setting it up

Run Waybi's setup from `native/waybi`. Its steps 17 and 18 do this, and it skips both once they are done:

```
npm run release:setup
```

- **Step 17, phone sign-in:** it reads Firebase Authentication's settings and, after one question, turns on the Phone
  provider, allows texts to United States numbers only (blocking the text fraud that sends codes to costly numbers
  abroad), and keeps one account per email, which Waybi relies on across Google and Apple. Without `gcloud` it gives the
  console clicks instead.
- **Step 18, iPhones:** the APNs authentication key in Firebase (Project settings, Cloud Messaging, Apple app
  configuration). Firebase sends an iPhone a silent push to check it before texting; without the key, iPhones see a
  web check (reCAPTCHA) first. One key serves every app on the Apple team and Apple allows two, so the step reuses
  Angelia's and lists the `.p8` files it finds on the Mac.
- **Android** needs nothing new once Google sign-in works: phone numbers use the same app fingerprints (step 16) and
  Play Integrity checks the phone before the text goes out.

## Checking it

On a test build, open **Your account**, tap **Add** beside **Phone number**, and enter your number. A text arrives with a
6-digit code. Then sign out, tap **Use my phone number** on the sign-in screen, and sign in with it.
