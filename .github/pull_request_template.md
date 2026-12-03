## Google Play release notes

- [ ] This PR has no user-visible changes and intentionally skips Google Play release notes.

For user-visible changes, add at least one short bullet to each locale file in
`fastlane/release-notes/` (en-US, ru-RU, de-DE). CI verifies that the bullets are new in this PR
and that all unreleased bullets together stay within Google Play's 500 characters per locale;
consolidate existing bullets when the budget is exhausted.
