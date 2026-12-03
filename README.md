# Password Hasher - React Native

Every day we face the task of using passwords. Surely, the most convenient way for us is to use a single password for all resources. Unfortunately, such a strategy is too risky. The expert-recommended approach is to create an individual password for each resource. But how can you remember them all?

What if I told you that remembering just one phrase is enough to generate thousands of unique passwords?

When you need a password for a site, paste the site URL into the "Site tag" field, enter your secret phrase as the "Master key" (which remains private), and click the "Generate" button. The generated password will appear in the "Password" field and be copied to the clipboard. To recall the password later, simply repeat the process and you will get exactly the same password as before.

## How It Works

The most secure way to manage a password is to transform it into data that cannot be reversed to the original. This mechanism is known as hashing. This application generates a password for you using a strong, one-way hashing algorithm that produces a consistent result. For security, the app does not know your master key(s).

## Features

- **Deterministic Password Generation**: Generate the same password for the same site tag and master key combination
- **Site Tag Hints**: Quick access to previously used site tags with their settings
- **Keeper**: Saved site settings with file export/import for backup and transfer; unreadable data is detected and can be recovered from the legacy settings file
- **Keeper Entry Actions**: Tap an entry to open its site tag and settings in the Generator, change the settings there and save them back to the entry; swipe an entry left to delete it, with undo on screen; long press offers both actions
- **Settings Tab**: Interface language (English, German, Russian) and theme (system, dark, light)
- **Auto-clear Master Key**: Master key is automatically cleared after 30 seconds of inactivity and immediately when the app is backgrounded
- **Encrypted Keeper Storage**: Keeper data (site tags and their settings) is stored encrypted with AES-256-GCM; the device key lives in the platform secure storage (Android Keystore / iOS Keychain) and never leaves the device. Because the key is device-bound, keeper data restored from another device's backup cannot be decrypted: the app detects that state instead of showing an empty keeper
- **Clipboard Hygiene**: The clipboard is automatically cleared 30 seconds after a password or keeper data is copied
- **Cross-platform**: Works on Android and iOS

## Algorithm Compatibility

The password generation algorithm is **100% compatible** with:

- PawHash Chrome extension
- QtQuick mobile application
- Original Firefox Password Hasher extension (wijjo.com/passhash)

This ensures that users can migrate between platforms without changing their passwords.

## Data Storage Compatibility

Settings are stored using the same format as the QtQuick application:

- **Requirements**: digits, punctuation, mixedCase
- **Restrictions**: noSpecial, digitsOnly, passwordLength
- **Keeper**: Site tag settings in the same text format

This ensures seamless migration - when users update from the QtQuick version to this React Native version, all their settings will be preserved.

On first launch, legacy plaintext keeper data is migrated transparently into the encrypted storage format. The stored value is either plaintext (legacy) or a `v1:` envelope holding base64 IV, auth tag and AES-256-GCM ciphertext; the `v1:` prefix is what distinguishes them.

The Qt settings file holds keeper entries in plaintext. It is deleted once its entries are readable through the encrypted store, and it is offered as a recovery source when keeper itself cannot be decrypted.

## Project Structure

```
passhash-mobile/
├── app.json                        # Expo configuration
├── tsconfig.json                   # TypeScript configuration
├── package.json                    # Dependencies and scripts
├── scripts/
│   ├── algorithm-version.txt       # Algorithm version (e.g., v0.6)
│   └── update-algorithms.sh        # Script to download algorithm files
├── src/
│   ├── algorithms/
│   │   ├── sha1.js                 # SHA1 implementation (from Chrome extension)
│   │   ├── sha1.d.ts               # TypeScript types for sha1.js
│   │   ├── passhash.js             # Password hash algorithm (from Chrome extension)
│   │   └── passhash.d.ts           # TypeScript types for passhash.js
│   ├── utils/
│   │   ├── site-tag.ts             # Site tag parsing utilities
│   │   ├── keeper.ts               # Keeper data management
│   │   ├── status-colors.ts        # Shared status message colors
│   │   └── storage.ts              # AsyncStorage wrapper
│   └── screens/
│       ├── GeneratorScreen.tsx     # Main password generator screen
│       ├── KeeperScreen.tsx        # Keeper data management screen
│       └── SettingsScreen.tsx      # Language and theme settings
└── README.md
```

## Development

### Prerequisites

- Node.js 18+ (managed via nvm)
- npm or yarn
- Expo CLI
- Android Studio (for Android development)
- Xcode (for iOS development, macOS only)

### Quick Start (Fish Shell)

This project includes an `.nvmrc` file for automatic Node version selection.

**Option 1: Use the wrapper script (recommended)**

The `./bin/npm` script automatically loads nvm and runs npm with the correct Node version:

```bash
./bin/npm install
./bin/npm start
```

**Option 2: Configure fish to auto-load nvm**

Add to `~/.config/fish/config.fish`:

```fish
# Auto-load nvm when entering directory with .nvmrc
function _nvm_auto_load --on-variable PWD
    if test -f .nvmrc
        set -x NVM_DIR "$HOME/.nvm"
        [ -s "$NVM_DIR/nvm.sh" ]; and source "$NVM_DIR/nvm.sh" >/dev/null 2>&1
        nvm use >/dev/null 2>&1
    end
end
```

Then simply run:

```bash
npm install
npm start
```

### Installation

```bash
npm install
```

### Running the App

```bash
# Start development server
npx expo start

# Run on Android
npm run android

# Run on iOS
npm run ios

# Run on web
npm run web
```

## Building for Production

### Android

Local signed AAB build (requires `.env` with `ANDROID_KEYSTORE_PASSWORD`, see
`scripts/build-android-release.sh`):

```bash
npm run android:release
```

### Release notes

Google Play release notes live in `fastlane/release-notes/<locale>.md` (locales: en-US,
ru-RU, de-DE). Every user-visible change appends one bullet to each locale file. CI rejects
pull requests without a new bullet in every locale unless the PR template's explicit
no-user-visible-changes checkbox is checked.

Google Play allows 500 characters per locale and versionCode, and the workflow publishes
every bullet added since the previous release tag. CI therefore also rejects any state where
those unreleased bullets exceed 500 characters in a locale, on pull requests and on pushes to
main. Consolidate the bullets of the upcoming release instead of appending more.

### Publishing

Publishing a GitHub release triggers the `release-android` workflow. It builds the commit
pointed to by the tag and uploads the AAB to the production track on Google Play as a Draft:

1. `scripts/release-notes.js` collects bullets added to each locale file since the newest tag
   other than the one being released, excludes text already recorded in the checked-in Play
   changelog history, and fails when a locale exceeds Google Play's 500 characters;
2. the signed AAB is built and validated with bundletool;
3. fastlane uploads the AAB as a Play Draft, together with the R8 mapping when one exists. If no
   new notes exist, changelog upload is explicitly skipped so a stale `default.txt` cannot be reused.

The version comes from the tag: `versionName` is the tag itself and `versionCode` is
`commitDate × 1000 + commitCount % 1000`, computed from the tagged commit. Re-running an
upload for an already uploaded versionCode leaves its current Play status unchanged.

Publishing to users is a separate manual action. In Actions, run `release-android` with
`mode: publish-draft` and the Draft's versionCode; this invokes the guarded Fastlane
`publish` lane. To build and upload a tagged Draft manually, choose `mode: upload-draft`
and provide its tag. An incomplete manual request fails instead of silently succeeding.

A GitHub draft release does not start the workflow; publish the GitHub release to trigger
building and uploading a Google Play Draft. That does not publish the app to users.

To preview locally:

```bash
npm run release-notes -- --dry-run                # print what would be written
npm run release-notes -- --version-code 261124057 # write default.txt + <versionCode>.txt
npm run release-notes -- --base-tag 2025.07.04 --version-code 261124057
```

Required GitHub secrets:

| Secret                            | Content                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `PLAY_STORE_SERVICE_ACCOUNT_JSON` | JSON key of a Google Play service account with release permission |
| `KEYSTORE_BASE64`                 | `base64 -i upload.keystore` of the registered upload keystore     |
| `KEYSTORE_ALIAS`                  | key alias inside the keystore                                     |
| `ANDROID_KEYSTORE_PASSWORD`       | keystore/key password                                             |

### Contributing

`main` is protected by the `main-protection` ruleset: no direct pushes, no force-pushes and
no branch deletion. Every change goes through a pull request that passes the `quality`
check (`typecheck`, `lint`, `format:check`, `test`), then merges with a merge commit:

```bash
git switch -c my-change
# ... commit ...
git push -u origin my-change
gh pr create --fill
gh pr merge --merge --delete-branch
```

### iOS

```bash
# Build for iOS App Store
npx expo export:build --platform ios
```

## Updating Algorithms

The algorithm files (`sha1.js`, `passhash.js`) are downloaded from the PawHash Chrome extension GitHub repository and do not require modifications.

### Update Structure

- **Version**: stored in `scripts/algorithm-version.txt` (e.g., `v0.6`)
- **Script**: `scripts/update-algorithms.sh` - downloads files from GitHub

### How to Update Version

To update to a new version of the extension:

1. Open `scripts/algorithm-version.txt`
2. Change the version number (e.g., from `v0.6` to `v0.7`)
3. Run `npm run update-algorithms`

The script will automatically download:

- `sha1.js` → `src/algorithms/sha1.js`
- `passhash.js` → `src/algorithms/passhash.js`

TypeScript declaration files (`.d.ts`) are already created and do not require updates since function signatures do not change.

After updating algorithms, it is recommended to:

1. Run `npm test` — the golden-vector tests verify password generation for known combinations against the upstream algorithm
2. Build and test the application on a device

## Testing & Quality

```bash
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint
npm run format:check # Prettier
npm test            # Unit tests (jest), including golden vectors for the algorithm
npm run test:e2e    # Maestro e2e on Android emulator/device (happy path, vectors, relaunch, Qt migration)
npm run test:e2e:release # smoke flow against the release APK
```

## License

The application's own code is released under the MIT License (see `LICENSE`).

The password hashing algorithm is based on the original Password Hasher extension by Steve Cooper:

- MPL 1.1 / GPL 2.0 / LGPL 2.1

The SHA1 implementation:

- BSD License (Paul Johnston)

The public suffix list (if used):

- MPL 2.0

## Links

[iOS](https://apps.apple.com/us/app/password-hasher/id1565669128) | [Android](https://play.google.com/store/apps/details?id=ru.co_dev.passhash)
