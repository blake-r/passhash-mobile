# Release notes (en-US)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published GitHub release and sends it to Google Play as the
changelog of this versionCode (500 characters per locale at most).

Keep lines short and written for users — no file names or internal refactors.

- Keeper stores your site tags and settings encrypted (AES-256-GCM, key in Android Keystore).
- New look: fresh app icon plus dark and light themes, system or manual.
- Manage language and theme from the new Settings tab.
- Improved edge-to-edge display and system bar behavior on Android.
- Keeper now tells you when saved settings cannot be opened, and can recover them from the previous version's settings file.
- Back up keeper to a file and import it back; the clipboard copy is only for quick sharing.
- Keeper now shows your saved sites as a readable list instead of raw encrypted text.
- Site tag hints list every saved site instead of stopping after five.
- Generating for a versioned tag (+1) no longer overwrites the saved settings of that site.
- Every saved site now shows its pinned settings as a fixed row of symbols, with a short legend and a filter for long lists.
- Screen readers now describe each saved site's settings in plain words instead of symbol names.
- Legend links and the active tab label are easier to read in the light theme; unset settings show a centered marker so the symbol row stays even.
- Saved sites and their hints load again: the previous build could not open the encrypted keeper.
- The generated password is copied again, and a clipboard button next to the password field copies it on demand.
