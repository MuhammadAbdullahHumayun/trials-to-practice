# First Line Oncology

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
