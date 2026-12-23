// Rebuilds data/*.json from public registries. No API keys, no dependencies. Node 20+.
//   node refresh.mjs            refresh every cancer
//   node refresh.mjs breast aml refresh only these
// If a source fails, the last good copy of that section is kept.
import { readFile, writeFile } from 'node:fs/promises';
const at = f => new URL('./data/' + f, import.meta.url);
const read = async (f, d) => { try { return JSON.parse(await readFile(at(f), 'utf8')); } catch { return d; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const UA = { 'User-Agent': 'oncology-fellows-site/1.0' + (process.env.CONTACT_EMAIL ? ` (mailto:${process.env.CONTACT_EMAIL})` : '') };
async function get(url, tries = 4, kind = 'json') {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r[kind]();
      throw new Error(r.status + ' ' + new URL(url).host);
    } catch (e) { if (i >= tries) throw e; await wait(3000 * (i + 1)); }
  }
}
const now = new Date(), Y = now.getUTCFullYear();
const clean = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Each meeting: journal ISSN, months in which its supplement appears, and how to recognise its abstracts.
export const MEETINGS = {
  sabcs:  { n: 'SABCS', full: 'San Antonio Breast Cancer Symposium', issn: '1078-0432', from: '01', to: '04', doi: /sabcs\d\d-/, back: 1 },
  ash:    { n: 'ASH', full: 'American Society of Hematology Annual Meeting', issn: '0006-4971', from: '10', to: '12', doi: /blood-20\d\d-/ },
  asco:   { n: 'ASCO', full: 'ASCO Annual Meeting', issn: '0732-183X', from: '05', to: '06', doi: /\.1[67]_suppl/ },
  ascogi: { n: 'ASCO GI', full: 'ASCO Gastrointestinal Cancers Symposium', issn: '0732-183X', from: '01', to: '03', doi: /_suppl/ },
  ascogu: { n: 'ASCO GU', full: 'ASCO Genitourinary Cancers Symposium', issn: '0732-183X', from: '01', to: '03', doi: /_suppl/ },
  esmo:   { n: 'ESMO', full: 'ESMO Congress', issn: '0923-7534', from: '09', to: '12', title: /^(LBA\d+|\d+(MO|O|P|eP|TiP))\b/ },
  aacr:   { n: 'AACR', full: 'AACR Annual Meeting', issn: '0008-5472', from: '03', to: '06', doi: /am20\d\d-/ },
  wclc:   { n: 'World Lung', full: 'IASLC World Conference on Lung Cancer', issn: '1556-0864', from: '09', to: '12', title: /^(PL|OA|MA|MO|P|EP|PT)\d[\d.]*\d/ },
  sno:    { n: 'SNO', full: 'Society for Neuro-Oncology Annual Meeting', issn: '1522-8517', from: '10', to: '12', title: /^[A-Z]{3,5}-\d+/ },
  astro:  { n: 'ASTRO', full: 'ASTRO Annual Meeting', issn: '0360-3016', from: '08', to: '12', page: /^S\d/ },
};
const NUM = /^(?:Abstract\s+)?((?:LBA|GS|RF|PD|PS|OA|PL|MA|MO|EP|PT|CT|LB|P)?[\dA-Z]*[\d][\w.\-]*|[A-Z]{3,5}-\d+)\s*[:.\s]\s*/;
function abstractRow(it, M) {
  let title = clean(it.title?.[0]), no = '';
  if (/^Abstract /.test(title) || M.title) { const m = title.match(NUM); if (m) { no = m[1]; title = title.slice(m[0].length); } }
  else no = (it.DOI.match(/(?:suppl\.|blood-\d{4}-)(.+)$/i)?.[1] || '').toUpperCase();
  const body = clean(it.abstract), all = title + ' ' + body;
  let score = 0;
  if (/^(LBA|GS|PL|LB|CT)/i.test(no)) score += 5;
  if (/phase (3|III)\b/i.test(title)) score += 4; else if (/phase (3|III)\b/i.test(body.slice(0, 1500))) score += 2;
  if (/randomi[sz]ed/i.test(title)) score += 2;
  if (/primary (analysis|results|endpoint)|overall survival|final analysis/i.test(title)) score += 2;
  if (/^(TPS|e\d|\d+(TiP|eP))/i.test(no) || /trial in progress/i.test(all)) score -= 5;
  if (/real.world|retrospective|meta-analysis|cost|systematic review|in vitro|mice|preclinical/i.test(title)) score -= 3;
  return { no, t: title, a: it.author?.[0]?.family || '', d: (it.published?.['date-parts']?.[0] || []).join('-'), doi: it.DOI, nct: all.match(/NCT\d{8}/)?.[0] || '', s: score };
}
async function meeting(c, key) {
  const M = MEETINGS[key], re = new RegExp(c.re, 'i');
  for (const y of [Y, Y - 1]) {
    if (new Date(`${y}-${M.from}-01`) > now) continue;
    const u = new URL('https://api.crossref.org/works');
    u.search = new URLSearchParams({ filter: `issn:${M.issn},from-pub-date:${y}-${M.from},until-pub-date:${y}-${M.to}`, 'query.bibliographic': c.cr + ' phase 3 randomized trial', rows: '1000', select: 'DOI,title,author,published,page,abstract' });
    if (process.env.CONTACT_EMAIL) u.searchParams.set('mailto', process.env.CONTACT_EMAIL);
    const d = await get(u); await wait(1300);
    const rows = d.message.items.filter(i => i.title?.[0] && (!M.doi || M.doi.test(i.DOI)) && (!M.title || M.title.test(clean(i.title[0]))) && (!M.page || M.page.test(i.page || '')))
      .map(i => abstractRow(i, M)).filter(r => re.test(r.t));
    if (rows.length >= 3) return { key, n: M.n, full: M.full, year: M.back ? y - 1 : y, rows: rows.sort((a, b) => b.s - a.s).slice(0, 25) };
  }
  return null;
}
const JOURNALS = ['N Engl J Med', 'Lancet', 'Lancet Oncol', 'Lancet Haematol', 'JAMA', 'JAMA Oncol', 'J Clin Oncol', 'Ann Oncol', 'Nat Med', 'NEJM Evid', 'Blood', 'Blood Adv', 'Leukemia', 'Haematologica', 'J Thorac Oncol', 'Eur Urol', 'Lancet Gastroenterol Hepatol', 'Lancet Respir Med', 'J Hepatol', 'Gynecol Oncol', 'Neuro Oncol', 'Clin Cancer Res', 'Cancer Discov', 'Eur J Cancer', 'Br J Cancer', 'Int J Radiat Oncol Biol Phys', 'JCO Oncol Pract', 'Am J Hematol'];
export const pubmedQuery = c => `(${c.pm}) AND (randomized controlled trial[pt] OR clinical trial, phase iii[pt] OR randomized[ti] OR randomised[ti] OR "phase 3"[ti] OR "phase III"[ti]) AND (${JOURNALS.map(j => `"${j}"[ta]`).join(' OR ')}) NOT (comment[pt] OR editorial[pt] OR letter[pt] OR published erratum[pt] OR review[pt])`;
async function papers(c) {
  const E = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
  const s = await get(E + 'esearch.fcgi?' + new URLSearchParams({ db: 'pubmed', retmode: 'json', retmax: '30', sort: 'pub_date', datetype: 'edat', reldate: '730', term: pubmedQuery(c) }));
  await wait(400);
  const ids = s.esearchresult.idlist; if (!ids.length) return [];
  const r = (await get(E + 'esummary.fcgi?' + new URLSearchParams({ db: 'pubmed', retmode: 'json', id: ids.join(',') }))).result;
  await wait(400);
  const xml = await get(E + 'efetch.fcgi?' + new URLSearchParams({ db: 'pubmed', retmode: 'xml', id: ids.join(',') }), 4, 'text'); await wait(400);
  const N = {}; for (const a of xml.split('<PubmedArticle>').slice(1)) { const id = a.match(/<PMID[^>]*>(\d+)/)?.[1]; N[id] = a.split('<ReferenceList>')[0].match(/NCT\d{8}/)?.[0] || ''; }
  return ids.map(i => r[i]).filter(x => x?.title).map(x => ({ t: clean(x.title), a: x.authors?.[0]?.name?.split(' ')[0] || '', j: x.source, d: (x.epubdate || x.pubdate || '').slice(0, 11), pmid: x.uid, nct: N[x.uid] || '', doi: x.articleids?.find(a => a.idtype === 'doi')?.value || '' }));
}
// FDA approvals: drugs whose US label names this cancer, with original approvals and efficacy supplements (openFDA).
async function fda(c) {
  const B = 'https://api.fda.gov/drug/', q = c.fda.map(t => `"${t}"`).join(' '), apps = new Map();
  for (const kind of ['NDA', 'BLA']) for (let skip = 0; skip < 300; skip += 100) {
    let d; try { d = await get(`${B}label.json?search=${encodeURIComponent(`indications_and_usage:(${q}) AND openfda.application_number:${kind}*`)}&limit=100&skip=${skip}`, 1); } catch (e) { if (/404/.test(e.message)) break; throw e; }
    await wait(350);
    for (const r of d.results) if (new RegExp(c.re, 'i').test(clean(r.indications_and_usage?.[0]))) for (const a of r.openfda?.application_number || []) apps.set(a, { g: (r.openfda.generic_name?.[0] || '').toLowerCase(), b: r.openfda.brand_name?.[0] || '', txt: clean(r.indications_and_usage?.[0]), set: r.set_id });
    if (d.meta.results.total <= skip + 100) break;
  }
  // Keep the first-licensed product of each drug, so biosimilars and copies do not crowd the list.
  const first = new Map(), base = g => g.replace(/-[a-z]{4}\b/g, '');
  for (const a of [...apps.keys()].sort()) { const b = base(apps.get(a).g); if (b && !first.has(b)) first.set(b, a); }
  const keep = [...first.values()], rows = [], since = `${Y - 2}${String(now.getUTCMonth() + 1).padStart(2, '0')}01`;
  for (let i = 0; i < keep.length; i += 25) {
    const d = await get(`${B}drugsfda.json?search=${encodeURIComponent('application_number:(' + keep.slice(i, i + 25).map(a => `"${a}"`).join(' ') + ')')}&limit=99`); await wait(350);
    for (const r of d.results) for (const s of r.submissions || []) if (s.submission_status === 'AP' && s.submission_status_date >= since && (s.submission_type === 'ORIG' || s.submission_class_code === 'EFFICACY')) {
      const a = apps.get(r.application_number), D = s.submission_status_date;
      rows.push({ b: a.b, g: base(a.g), d: `${D.slice(0, 4)}-${D.slice(4, 6)}-${D.slice(6)}`, k: s.submission_type === 'ORIG' ? 'New drug' : 'Label expansion or efficacy update', set: a.set });
    }
  }
  const seen = new Set();
  return rows.sort((x, y) => y.d.localeCompare(x.d)).filter(r => !seen.has(r.g + r.d) && seen.add(r.g + r.d)).slice(0, 20);
}
// Trial design facts for the journal club sheet.
async function designs(ids) {
  const out = {}; ids = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 60) {
    const d = await get('https://clinicaltrials.gov/api/v2/studies?' + new URLSearchParams({ 'filter.ids': ids.slice(i, i + 60).join(','), pageSize: '60', fields: 'NCTId,Phase,DesignAllocation,DesignMasking,EnrollmentCount,EnrollmentType,PrimaryOutcomeMeasure,SecondaryOutcomeMeasure,ArmGroupLabel,LeadSponsorName,LeadSponsorClass,StartDate,PrimaryCompletionDate' })); await wait(400);
    for (const s of d.studies) { const p = s.protocolSection, g = p.designModule || {}, cut = x => clean(x).slice(0, 170);
      out[p.identificationModule.nctId] = { ph: (g.phases || []).join('/').replace(/PHASE/g, 'Phase ').replace('NA', ''), al: g.designInfo?.allocation || '', mk: g.designInfo?.maskingInfo?.masking || '', n: g.enrollmentInfo?.count || 0, po: (p.outcomesModule?.primaryOutcomes || []).map(o => cut(o.measure)).slice(0, 3), so: (p.outcomesModule?.secondaryOutcomes || []).map(o => cut(o.measure)).slice(0, 4), ar: (p.armsInterventionsModule?.armGroups || []).map(a => cut(a.label)).slice(0, 5), sp: p.sponsorCollaboratorsModule?.leadSponsor?.name || '', sc: p.sponsorCollaboratorsModule?.leadSponsor?.class || '' }; }
  }
  return out;
}
async function trials(c) {
  const q = p => 'https://clinicaltrials.gov/api/v2/studies?' + new URLSearchParams({ 'query.cond': c.ct, 'query.term': 'AREA[Phase]PHASE3 AND AREA[StudyType]INTERVENTIONAL', countTotal: 'true', fields: 'NCTId,Condition,BriefTitle,Acronym,OverallStatus,Phase,LeadSponsorName,EnrollmentCount,StartDate,PrimaryCompletionDate,InterventionName,ResultsFirstPostDate', ...p });
  const row = s => { const p = s.protocolSection, i = p.identificationModule, st = p.statusModule; return { id: i.nctId, t: i.briefTitle, ac: i.acronym || '', sp: p.sponsorCollaboratorsModule?.leadSponsor?.name || '', n: p.designModule?.enrollmentInfo?.count || 0, sd: st.startDateStruct?.date || '', pc: st.primaryCompletionDateStruct?.date || '', iv: (p.armsInterventionsModule?.interventions || []).map(x => x.name).slice(0, 4), rp: st.resultsFirstPostDateStruct?.date || '' }; };
  const open = await get(q({ 'filter.overallStatus': 'RECRUITING', sort: 'StartDate:desc', pageSize: '400' })); await wait(500);
  const done = await get(q({ aggFilters: 'results:with', sort: 'ResultsFirstPostDate:desc', pageSize: '60' })); await wait(500);
  // The registry's synonym search is broad, so keep only studies that name this cancer.
  const re = new RegExp(c.re, 'i'), mine = s => re.test(s.protocolSection.identificationModule.briefTitle) || re.test((s.protocolSection.conditionsModule?.conditions || []).join('; '));
  const o = open.studies.filter(mine);
  return { total: o.length, open: o.slice(0, 40).map(row), results: done.studies.filter(mine).slice(0, 15).map(row) };
}
const cancers = await read('cancers.json', []), only = process.argv.slice(2);
let bad = 0;
for (const c of cancers.filter(c => !only.length || only.includes(c.id))) {
  const old = await read(c.id + '.json', {}), out = { ...old, at: { ...old.at } }, stamp = new Date().toISOString();
  for (const [k, f] of [['papers', () => papers(c)], ['trials', () => trials(c)], ['fda', () => fda(c)], ['meetings', async () => {
    const r = [];
    for (const m of c.m) { try { const x = await meeting(c, m); if (x) r.push(x); } catch (e) { bad++; console.warn(c.id, m, e.message); const o = old.meetings?.find(x => x.key === m); if (o) r.push(o); } }
    return r; }]]) {
    try { const v = await f(); if (Array.isArray(v) && !v.length && old[k]?.length) throw new Error('empty'); out[k] = v; out.at[k] = stamp; }
    catch (e) { bad++; console.warn(c.id, k, e.message, '- kept previous copy'); }
  }
  try { const top = (out.meetings || []).flatMap(m => m.rows.slice(0, 12).map(r => r.nct)); out.designs = { ...await designs([...(out.papers || []).map(p => p.nct), ...top]) }; }
  catch (e) { bad++; console.warn(c.id, 'designs', e.message); }
  // An abstract may cite an earlier trial's registration. If its title says phase 3 and the record is not, drop the link.
  for (const m of out.meetings || []) for (const r of m.rows) { const g = out.designs?.[r.nct]; if (g && /phase (3|III)\b/i.test(r.t) && g.ph && !/3/.test(g.ph)) r.nct = ''; }
  await writeFile(at(c.id + '.json'), JSON.stringify(out));
  console.log(c.id, 'papers', out.papers?.length, '| FDA', out.fda?.length, '| designs', Object.keys(out.designs || {}).length, '| recruiting', out.trials?.total, '|', (out.meetings || []).map(m => `${m.n} ${m.year}: ${m.rows.length}`).join(', '));
}
// Front page digest
const L = { at: new Date().toISOString(), papers: [], abstracts: [], fda: [], counts: {} };
for (const c of cancers) {
  const d = await read(c.id + '.json', {});
  L.counts[c.id] = { open: d.trials?.total || 0, papers: d.papers?.length || 0, abstracts: (d.meetings || []).reduce((s, m) => s + m.rows.length, 0) };
  for (const p of (d.papers || []).slice(0, 6)) L.papers.push({ ...p, c: c.id });
  for (const f of (d.fda || []).slice(0, 5)) L.fda.push({ ...f, c: c.id });
  for (const m of d.meetings || []) for (const r of m.rows.slice(0, 4)) L.abstracts.push({ ...r, c: c.id, m: `${m.n} ${m.year}` });
}
const seen = new Set(), uniq = k => r => !seen.has(r[k]) && seen.add(r[k]), day = s => +new Date(String(s).replace(/^(\d+)-(\d+)$/, '$1-$2-1')) || 0;
const top = /^(N Engl J Med|Lancet|JAMA|Lancet Oncol|J Clin Oncol|Nat Med|Lancet Haematol|Ann Oncol|JAMA Oncol|Blood)$/;
L.papers = L.papers.filter(p => top.test(p.j)).filter(uniq('pmid')).sort((a, b) => day(b.d) - day(a.d)).slice(0, 12);
L.abstracts = L.abstracts.filter(uniq('doi')).filter(r => r.s >= 6).sort((a, b) => day(b.d) - day(a.d) || b.s - a.s).slice(0, 12);
const fs = new Map(); for (const f of L.fda) { const k = f.g + f.d; fs.has(k) ? fs.get(k).cs.push(f.c) : fs.set(k, { ...f, cs: [f.c] }); }
L.fda = [...fs.values()].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 12);
await writeFile(at('latest.json'), JSON.stringify(L));
if (bad > 20) process.exitCode = 1;
