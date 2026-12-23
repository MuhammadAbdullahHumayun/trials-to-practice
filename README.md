# Trials to Practice

A static website. No server, database or API keys.

## Put it online (GitHub Pages, free)
1. Create a public GitHub repository and upload everything in this folder, including the hidden `.github` folder.
2. Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
3. Settings > Actions > General > Workflow permissions > Read and write.
4. Optional: Settings > Secrets and variables > Actions > Variables > add `CONTACT_EMAIL`. Crossref gives identified users steadier service.
5. Actions > Refresh data > Run workflow, once, to test it.

The data then refreshes every day. GitHub pauses scheduled jobs after 60 days without repository activity; if that happens it emails you, and one click turns the job back on.

## What updates itself
`data/<cancer>.json` and `data/latest.json`: papers (PubMed), phase 3 trials and designs (ClinicalTrials.gov), meeting abstracts (Crossref), FDA decisions (openFDA). If a source is down, the previous copy stays.

## What a person maintains
Drafted with AI in December 2026. Have a physician review these before relying on them, then every six months:
- `data/pathways.json`: usual approach by situation
- `data/takeaways.json`: recent practice changers
- `data/care.json`: supportive care and emergencies
- `data/foundations.json`: landmark trials
- `data/cancers.json`: the list of cancers, search terms, first checks and meetings

Preview locally: `python3 -m http.server`, then open http://localhost:8000

## Living evidence (B-cell lymphomas and CLL)

`living.mjs` runs every Monday through `.github/workflows/living.yml`. It searches PubMed and ClinicalTrials.gov, screens by fixed rules, joins papers to trials and fills one extraction template. It uses no AI and no API keys.

- `data/living.csv`: the extraction table, one row per trial
- `data/living-excluded.csv`: excluded PubMed IDs with reasons
- `data/living-checked.json`: values checked by a person. These always override the machine. Example:
  `{ "NCT03836261": { "by": "Your name", "on": "2027-01-10", "rob": "Low", "note": "Checked against full text", "nr": 867 } }`
- `node living.mjs full` reads every record again. `node search.mjs` rebuilds the site search.

This is a machine-extracted evidence map. It is not a systematic review until people have screened, extracted and judged risk of bias in duplicate.

## Open trials

The open trials page reads ClinicalTrials.gov live in the visitor's browser, so nothing is stored here and nothing needs refreshing.
