# YASI: yet another security incident

An open database of publicly disclosed security incidents in 2027. Published at [yasi.fyi](https://yasi.fyi).

## Website

Plain HTML, CSS and JavaScript, with no build. GitHub Pages serves these files as they are. All data is in [incidents.json](incidents.json).

To see it on your computer, run `python3 -m http.server` here and open http://localhost:8000.

## Report or correct an incident

Open an issue with the **New incident** or **Update incident** form. You need at least one public source. Write in your own words, and never include leaked data, links to it, or personal data.

## GitHub Actions

These are separate from the website, which works without them.

- **Add approved incident:** when a maintainer adds the `approved` label to an issue, it goes into `incidents.json` and `feed.xml`, and the issue closes. Check the sources before adding the label, because it publishes right away.
- **Collect SEC filings:** opens an issue every day for each new cybersecurity filing at the US Securities and Exchange Commission. Edit it, then approve it like any other.

## Licence

Data: [CC BY 4.0](LICENSE-DATA). Use it for anything, commercially too, and credit `YASI (https://yasi.fyi), CC BY 4.0`. Code: [MIT](LICENSE). Overpass font: [SIL Open Font License](fonts/LICENSE.txt).
