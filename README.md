# YASI: yet another security incident

An open database of publicly disclosed security incidents in 2027, by country, industry, type and date. Published at [yasi.fyi](https://yasi.fyi).

## Use the data

| File | Contents |
|---|---|
| `https://yasi.fyi/data/incidents.csv` | One row per incident |
| `https://yasi.fyi/data/incidents.json` | Everything, including source titles |
| `https://yasi.fyi/data/incidents.sqlite` | Relational database |

Monthly snapshots are under Releases. The data is licensed under [CC BY 4.0](data/LICENSE): use it for anything, commercially too, and credit `YASI (https://yasi.fyi), CC BY 4.0`. The code is under the [MIT licence](LICENSE), and the Overpass font under the [SIL Open Font License](site/static/fonts/LICENSE.txt).

## Report or correct an incident

Open an issue with the **New incident** or **Update incident** form. You need at least one public source. Write in your own words, and never include leaked data, links to it, or personal data.

A bot checks the fields and comments on the issue. When a maintainer approves it, the bot opens a pull request, and merging that publishes the change.

## How it is built

- `data/incidents/<year>/<id>.json`: one file per incident. This is the database.
- `schema/incident.schema.json`: every field and allowed value.
- `scripts/`: validation, exports, the issue bot and the SEC collector.
- `site/`: `build.mjs` writes the site to `dist/`.

Needs Node 24 or newer and nothing else: there are no packages to install.

```bash
node site/serve.mjs   # build, then open http://localhost:4321
node site/build.mjs   # check the data and build only
node --test
```

After changing an industry, type or status in the schema, run `node scripts/make-forms.mjs` to update the issue forms.

## Maintaining

**Review a submission:** read the issue, then add the `approved` label. Check the sources in the pull request before merging. Drafts from the SEC arrive as pull requests every day and need their type, summary and dates filled in.

**First-time repository setup:**

1. Settings, Pages: set the source to GitHub Actions and the custom domain to `yasi.fyi`.
2. Settings, Actions, General: allow GitHub Actions to create pull requests.
3. Settings, General, Pull Requests: allow only rebase merging. Squash merging can add `Co-authored-by` lines to commits.
4. Create the labels `incident` and `approved`. The forms cannot apply a label that does not exist.
5. Optional: set the Actions variable `SEC_USER_AGENT`. The SEC asks automated clients to identify themselves with a contact address.
