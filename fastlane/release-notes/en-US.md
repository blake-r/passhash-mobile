# Release notes (en-US)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published release and sends it to Google Play as the
changelog of this versionCode. Google Play allows 500 characters per locale, so the whole
list of unreleased lines has to fit that budget: consolidate lines instead of appending.

Keep lines short and written for users — no file names or internal refactors.

- Keeper stores your site tags and settings encrypted (AES-256-GCM, key in Android Keystore).
- New look: fresh app icon plus dark and light themes, system or manual.
- Manage language and theme from the new Settings tab.
- Improved edge-to-edge display and system bar behavior on Android.
- Saved sites and hints load again: the previous build could not open the keeper.
- The generated password is copied again, and a clipboard button next to the field copies it.
- Saved sites show as a readable list, and tag hints list every site instead of five.
- Each site shows its pinned settings as a symbol row with a legend and a filter.
- Keeper warns when saved settings cannot be opened and can recover them.
- Screen readers describe settings in words; light theme contrast is improved.
- Keeper entries open in the Generator for editing; swipe left deletes one, with undo.
- Keeper keeps dated backups you can restore, and import asks for an export first.
