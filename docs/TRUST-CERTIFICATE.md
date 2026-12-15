# Trusting the XploreOS device certificate

The parent dashboard is served over HTTPS at `https://xploreos.local:8443` (or `https://<lan-ip>:8443` on the home network). The Mac creates its own certificate the first time `xploreos-agent` starts. Phones and other computers do not trust that certificate until a parent checks it.

The SHA-256 fingerprint is on the dashboard sign-in page and in Parent Mode on the XploreOS Mac. Compare it with the fingerprint the browser shows before you continue. If the two fingerprints differ, stop and do not enter the Parent PIN.

## iPhone and iPad

1. On the XploreOS Mac, open Parent Mode and read the SHA-256 fingerprint.
2. On the iPhone, open Safari and go to the dashboard address, starting with `https://`.
3. Tap **Show Details**, then **visit this website**.
4. Open the certificate details and confirm the SHA-256 fingerprint matches Parent Mode exactly.
5. If iOS saved a profile, open **Settings → General → VPN & Device Management**, install the XploreOS profile, then open **Settings → General → About → Certificate Trust Settings** and turn on full trust for `xploreos.local`.

## Android

1. Read the fingerprint in Parent Mode on the Mac.
2. In Chrome, open the `https://` dashboard address.
3. Tap **Advanced**, then **Proceed**.
4. Tap the lock or warning icon, open the certificate, and confirm the SHA-256 fingerprint matches.
5. To trust it for other apps, download `https://<dashboard>/api/admin/tls/cert.pem` after you have checked the fingerprint, then install it under **Settings → Security → Encryption & credentials → Install a certificate**.

## Mac

1. Read the fingerprint in Parent Mode, or on the dashboard sign-in page if you are already on this Mac.
2. In Safari, open the `https://` address, click **Show Details**, and visit the website only after the fingerprints match.
3. To trust it for every app, open **Keychain Access**, find the `xploreos.local` certificate, set **Trust** to **Always Trust**, and confirm the SHA-256 fingerprint first.

## Windows

1. Read the fingerprint in Parent Mode on the XploreOS Mac.
2. In Edge or Chrome, open the `https://` address, click **Advanced**, then **Continue**.
3. Open the certificate and confirm the SHA-256 fingerprint matches. Windows sometimes lists a SHA-1 thumbprint as well; use the SHA-256 value.
4. To trust it for the whole PC, install the certificate in **Trusted Root Certification Authorities** after the fingerprints match.

The kid desktop still talks to the agent on this Mac over `http://127.0.0.1:4000`. That loopback port is not the parent dashboard. Do not switch the dashboard address back to `http://`.
