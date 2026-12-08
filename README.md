# Nameplate to Pre-Func

Field app for filling Heritage Mechanical pre-functional checklists on an iPad.

- **725 12th Street binders**: all 639 cleaned binder sheets, with design data already filled. Pick the equipment type and unit.
- **Blank form library**: the 42 blank templates from PRE-FUNC LIBRARY.
- Every field has a *How to fill* guide. YES/NO/NA items date themselves with the walk date.
- **Download .docx** saves the filled sheet (named like the binder file, e.g. `EF-P1-2.docx`) to the iPad's Files app. **Download all** saves a zip.
- Work is saved on each iPad. The big **Sync with team** button shares every 725 unit with the other iPads through a private GitHub data repository: it sends this iPad's changes and pulls everyone else's. If two people change the same field, the most recent edit wins.
- After the first visit it works offline.

## Install on an iPad
Open the site in Safari, tap Share, then **Add to Home Screen**.

## Updating
Replace the files and change the version string at the top of `sw.js` so iPads pick up the new copy.

## Setting up team sync (once)
1. On GitHub, create a **private** repository, e.g. `prefunc-data`, and tick **Add a README** so it isn't empty.
2. Create a fine-grained personal access token: GitHub › Settings › Developer settings › Fine-grained tokens › Generate. Repository access: only `prefunc-data`. Permissions: **Contents: Read and write**. Set an expiry (up to a year).
3. On each iPad, tap **Sync with team**, enter `your-name/prefunc-data` and paste the token. Tap **Save and sync**.

Each unit is stored as `data/job/<TAG>.json`, with a commit per sync naming who synced.
