# How versions are kept

- **One version per extension**, in its `manifest.json` (`theme-toggle` and `play-break-buddy` move independently).
- **MAJOR.MINOR.PATCH**
  - PATCH: bug fix, no new feature (1.1.0 → 1.1.1)
  - MINOR: new feature that doesn't break anything (1.1.0 → 1.2.0), e.g. agent mode
  - MAJOR: a change that breaks saved settings or behaviour (1.x → 2.0.0)
- **Every release:**
  1. Change `version` in the extension's `manifest.json`
  2. Add an entry to `CHANGELOG.md` (move items out of *Unreleased*)
  3. Run `npm test`
  4. Commit, then tag and push:
     ```bash
     git tag -a play-break-buddy-v1.2.0 -m "Play Break Buddy 1.2.0: agent mode"
     git push origin play-break-buddy-v1.2.0
     ```
  5. Optional: on GitHub, **Releases → Draft a new release** from that tag.
- **Work on a branch per feature** (`git switch -c agent-mode`), merge when tests pass.
- Look at an old version: `git checkout play-break-buddy-v1.0.0`. Go back with `git switch main`.
