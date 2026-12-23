// Living evidence for B-cell lymphomas and CLL. Runs weekly, needs no API keys and no dependencies. Node 20+.
//   node living.mjs         add what is new since the last run
//   node living.mjs full    extract every record again
// Steps: search PubMed and ClinicalTrials.gov, screen by fixed rules, link reports to trials, extract one standard template, log the run.
// Human checks live in data/living-checked.json and always override machine values.
import { readFile, writeFile } from 'node:fs/promises';
const at = f => new URL('./data/' + f, import.meta.url);
const read = async (f, d) => { try { return JSON.parse(await readFile(at(f), 'utf8')); } catch { return d; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const UA = { 'User-Agent': 'trials-to-practice/1.0' + (process.env.CONTACT_EMAIL ? ` (mailto:${process.env.CONTACT_EMAIL})` : '') };
async function get(url, kind = 'json', opt = {}) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000), ...opt }); if (r.ok) return await r[kind](); throw new Error(r.status + ' ' + new URL(url).host); }
    catch (e) { if (i >= 4) throw e; await wait(3000 * (i + 1)); }
  }
}
const ent = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const clean = s => ent(s).replace(/[\u2009\u202f\u00a0\u2002\u2003\u200a]/g, ' ').replace(/\s+/g, ' ').trim();
const norm = s => clean(s).replace(/(\d)[·∙⋅](\d)/g, '$1.$2').replace(/[‐‑‒–—−]/g, '-').replace(/\bvs\./g, 'vs').replace(/\bv\. /g, 'v ');

export const DISEASES = {
  cll: { n: 'CLL / SLL', re: /chronic lymphocytic|\bCLL\b|small lymphocytic|\bSLL\b/i },
  lbcl: { n: 'Large B-cell', re: /large[- ]b[- ]?\s?cell|\bDLBCL\b|\bLBCL\b|aggressive (b-cell |non-hodgkin'?s? )?(b-cell )?lymphoma/i },
  fl: { n: 'Follicular', re: /follicular (lymphoma|non-hodgkin|b-cell|grade)|follicular,|indolent (b-cell |non-hodgkin|lymphoma|NHL)|low-grade (b-cell |non-hodgkin|lymphoma)/i },
  mcl: { n: 'Mantle cell', re: /mantle[ -]cell/i },
  mzl: { n: 'Marginal zone / Waldenström', re: /marginal[ -]zone|\bMZL\b|\bMALT\b|waldenstr|lymphoplasmacytic/i },
};
const deaccent = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const diseases = s => Object.keys(DISEASES).filter(k => DISEASES[k].re.test(deaccent(s)));
const CLASSES = [
  ['BTK inhibitor or degrader', /ibrutinib|acalabrutinib|zanubrutinib|pirtobrutinib|orelabrutinib|nemtabrutinib|tirabrutinib|\bBTK\b|brutideg/i],
  ['BCL2 inhibitor', /venetoclax|sonrotoclax|lisaftoclax|oblimersen/i],
  ['CAR T cells', /\bCAR[ -]?T|leucel|chimeric antigen/i],
  ['Bispecific antibody', /glofitamab|epcoritamab|mosunetuzumab|odronextamab|blinatumomab|bispecific/i],
  ['Antibody-drug conjugate', /polatuzumab|loncastuximab|brentuximab|inotuzumab|zilovertamab vedotin|vedotin/i],
  ['PI3K inhibitor', /idelalisib|duvelisib|copanlisib|umbralisib|parsaclisib|zandelisib|\bPI3K/i],
  ['Immunomodulator', /lenalidomide|thalidomide|avadomide|iberdomide|golcadomide|tafasitamab/i],
  ['Anti-CD20 antibody', /rituximab|obinutuzumab|ofatumumab|ublituximab|veltuzumab|\bR-?CHOP|\bBR\b|\bFCR\b|\bR-/i],
  ['Chemotherapy', /\bCHOP|bendamustine|fludarabine|chlorambucil|cyclophosphamide|cytarabine|\bCVP\b|chemotherapy|chemoimmunotherapy|gemcitabine|methotrexate/i],
  ['Transplant', /transplant|stem[ -]cell|\bASCT\b/i], ['Radiotherapy', /radiotherapy|radiation|ibritumomab|tositumomab|radioimmuno/i],
];
const setting = s => /maintenance|consolidation/i.test(s.t) && !/untreated|followed by|front[ -]?line|first[ -]line|newly[ -]diagnosed|with or without/i.test(s.t) ? 'Maintenance or consolidation'
  : /vaccin|prophyla|immunoglobulin|supportive|antiemetic|pegfilgrastim|filgrastim|exercise|fatigue|infection|zoster|infusion[- ]related/i.test(s.t) ? 'Supportive care'
  : /relapsed|refractory|previously[ -]treated|second[ -]line|salvage|progressed|recurrent/i.test(s.t) ? 'Relapsed or refractory'
  : /untreated|first[ -]line|front[ -]?line|newly[ -]diagnosed|initial (therapy|treatment)|treatment[ -]na|asymptomatic|early[ -]stage|primary treatment/i.test(s.t) ? 'First line'
  : /relapsed|refractory|previously[ -]treated/i.test(s.b) && !/untreated|newly diagnosed|first-line/i.test(s.b) ? 'Relapsed or refractory'
  : /untreated|newly diagnosed|first-line|treatment-na/i.test(s.b) && !/relapsed|refractory/i.test(s.b) ? 'First line' : 'Not clear';

/* ---------- reading numbers out of an abstract ---------- */
const EP = [['pfs', /progression[- ]free survival|\bPFS\b/gi], ['os', /overall survival|\bOS\b/gi], ['efs', /event[- ]free survival|\bEFS\b/gi], ['dfs', /disease[- ]free survival|\bDFS\b/gi], ['ttnt', /time to next (?:anti-?\w+ )?treatment|\bTTNT\b/gi], ['ffs', /(?:failure|treatment failure)[- ]free survival|time to treatment failure|\bT?TTF\b|\bFFS\b/gi], ['oth', /duration of (?:response|remission)|\bDOR\b|relapse|response rate|infection|\bAEs?\b|adverse events?|symptomatic disease|discontinuation|atrial fibrillation|second progression|\bPFS2\b|discontinu/gi]];
const HR = /(?:hazard ratios?|\bHRs?\b|\baHR\b)(?:\s*\[?\(?(?:HR|aHR)\)?\]?)?((?:(?!hazard|\bHRs?\b)[^.;]){0,170}?)(?<![\d.\-])(\d{0,1}\.\d+|\d)\s*[;,\[\(\s:]*(?:two-sided |2-sided |repeated |stratified |adjusted )?(9\d(?:\.\d+)?)\s*(?:%|percent)[^0-9]{0,40}(\d{0,2}\.\d+|\d)\s*(?:-|to|,|and)\s*(\d{0,3}\.\d+|\d{1,3})(.{0,70})/gi;
const num = s => +String(s).replace(/^\./, '0.');
function hazards(text) {
  const out = {}, M = [...text.matchAll(HR)];
  const named = str => { const L = []; for (const [k, re] of EP) for (const x of str.matchAll(re)) L.push([k, x.index]); return L.sort((a, b) => a[1] - b[1]).map(x => x[0]); };
  let end = 0;
  for (let i = 0; i < M.length; i++) {
    const m = M[i], hr = num(m[2]), lo = num(m[4]), hi = num(m[5]), from = Math.max(end, m.index - 420), cut = text.slice(from, m.index); end = m.index + m[0].length - m[6].length;
    if (!(lo <= hr && hr <= hi) || hr > 10 || hr == 0) continue;
    const st = cut.split(/(?<=[A-Za-z\d)%\]])\.\s+(?=[A-Z])/), near = st.at(-1), gap = m[1] || '';
    // "for death" and "for disease progression or death" name the endpoint inside the phrase itself
    let k = /for (?:disease )?progression(?:,? (?:relapse,? )?or death)?|for (?:progression|relapse)[^,]{0,20} or death/i.test(gap) ? 'pfs' : /for (?:event|an event)/i.test(gap) ? 'efs' : /^\s*(?:for|of) (?:death|mortality)/i.test(gap) ? 'os' : named(gap)[0];
    if (!k) {
      const N = named(near), main = [...new Set(N.filter(x => x != 'oth'))];
      // Several endpoints then several ratios in one sentence: pair them in order. Otherwise the last one named wins.
      if (main.length > 1) { let c = 1, e = end; while (M[i + c] && !/[a-z\d)%\]]\.\s+[A-Z]/.test(text.slice(e, M[i + c].index)) && !named(text.slice(e, M[i + c].index)).length) { e = M[i + c].index + M[i + c][0].length; c++; } if (c >= main.length) { M.slice(i, i + main.length).forEach((x, j) => x.k = main[j]); k = main[0]; } }
      k = m.k || k || N.at(-1) || named(st.slice(-2).join(' ')).at(-1);
    }
    if (!k || k == 'oth' || out[k]) continue;
    const all = near + gap;
    if (/univaria|multivaria|predict|prognos|associated with|correlat|landmark|scores?\b|worse|poorer|females?\b|years of age|\bSEER\b|patients with HT|comorbid|expression|required first|compared with those (?:without|with)|achiev|independent/i.test(all)) continue;
    const sub = /subgroup|among |in patients with|in (?:the )?\w+ patients|(?:un)?mutated|cohort|del\(?17p|IGHV|TP53|non-?GCB|\bGCB\b|\bABC\b|activated B|aged? [<>≥≤\d]|high-risk|low-risk|elderly patients with|for patients (?:with|aged)|MRD|IPI/i.test(all);
    const p = m[6].match(/p\s*(?:value)?\s*(?:=|<|>|≤)?\s*[<>=]?\s*0?\.\d+/i)?.[0].replace(/\s+/g, '') || '';
    out[k] = { hr, lo, hi, p: p.replace(/^p(value)?/i, 'P'), lv: +m[3], ...(sub ? { sub: 1 } : {}), q: text.slice(Math.max(0, m.index - 60), end).trim().slice(0, 240) };
  }
  return out;
}
function extract(title, body) {
  const x = norm(title + '. ' + body), o = {};
  const n = [/(?:total of |overall,? |altogether,? )?([\d][\d, ]{0,6}\d)\s+(?:[\w\-/]+ ){0,8}(?:patients?|participants?|subjects?|individuals)?\s*(?:[\w\-/()]+ ){0,8}(?:were |was |underwent )(?:then |enrolled and |centrally |equally |subsequently )?(?:random)/i, /(?:randomly assigned|randomi[sz]ed|randomly allocated|random assignment of|we assigned)\s+(?:a total of )?([\d][\d,]{1,6})\s+(?:[\w\-/]+ ){0,8}(?:patients|participants|subjects|individuals)/i, /([\d][\d,]{1,6})\s+(?:[\w\-/]+ ){0,6}(?:patients|participants)\s*(?:\([^)]*\)\s*)?(?:were |was )?(?:enrolled|included|recruited)/i];
  o.ns = [...new Set(n.flatMap(r => [...x.matchAll(new RegExp(r.source, 'gi'))].map(m => +m[1].replace(/[, ]/g, ''))))].filter(v => v >= 10 && v < 6000 && !(v >= 1985 && v <= 2030)).slice(0, 6);
  const fus = [...x.matchAll(/median (?:\w+[- ]){0,3}(?:follow[- ]?up|observation)[^.;]{0,60}?(\d+(?:\.\d+)?)\s*[- ]?\s*(months?|mo\b|years?|yr)/gi)].map(m => +m[1] * (/^y/i.test(m[2]) ? 12 : 1));
  const f = fus.length ? [0, Math.max(...fus), 'm'] : x.match(/median (?:\w+ )?(?:follow[- ]?up|observation)[^.;]{0,60}?(\d+(?:\.\d+)?)\s*[- ]?\s*(months?|mo\b|years?|yr)/i) || x.match(/(?:at|with|after) (?:a )?(?:median )?(\d+(?:\.\d+)?)[- ](months?|years?)(?:'|’)? (?:of )?(?:median )?follow[- ]?up/i);
  if (f) o.fu = Math.round(+f[1] * (/^y/i.test(f[2]) ? 12 : 1) * 10) / 10;
  o.hz = hazards(x);
  const pair = re => { const m = x.match(re); return m ? Object.assign([+m[1], +m[2]], { q: m[0] }) : null; }; const keep = (k, v) => { const g = v.q.replace(/^[^\d]*\d[\d.]*/, ''); if (/will be/i.test(v.q) || /^[^\d]*(?:\d+ (?:hours|days|weeks|months|years)[^\d]*)*\d[\d.]* [(\[]\d+(?:\.\d+)?%/.test(v.q) || /surviv|complete|partial|remission|respon|patients with|unconfirmed|margin|positive|negative|mutat|naive|months|years|and \d+ patients/i.test(g) || /[a-z]\d*[- ](?:positive|mutat)|margin|unconfirmed (?:complete )?response and|C\dD\d|day \d/i.test(v.q) || v[0] == v[1] * 100) return; o[k] = [...v]; o.q ||= {}; o.q[k] = v.q.slice(0, 220); };
  const VS = '\\s*%?(?:\\s*\\([^)]{0,60}\\))?[^.;%]{0,60}?(?:vs?\\.?|versus|and|compared with)[^.;%]{0,60}?(\\d{1,3}(?:\\.\\d+)?)\\s*%';
  const orr = pair(new RegExp('(?:overall|objective) (?:response|remission)(?: rates?)?[^.;%]{0,70}?(\\d{1,3}(?:\\.\\d+)?)' + VS, 'i')); if (orr && Math.max(...orr) <= 100 && Math.min(...orr) > 5) keep('orr', orr);
  const cr = pair(new RegExp('complete (?:metabolic )?(?:response|remission)(?: rates?)?[^.;%]{0,70}?(\\d{1,3}(?:\\.\\d+)?)' + VS, 'i')); if (cr && Math.max(...cr) <= 100) keep('cr', cr);
  const mrd = pair(new RegExp('(?:undetectable (?:minimal|measurable)[^.;%]{0,20}|\\buMRD|MRD[- ]negativ\\w*|undetectable MRD)[^.;%]{0,70}?(\\d{1,3}(?:\\.\\d+)?)' + VS, 'i')); if (mrd && Math.max(...mrd) <= 100) keep('mrd', mrd);
  return o;
}
const kind = t => /pooled|combined analysis|meta-analy|integrated analysis|matching-adjusted/i.test(t) ? 'Pooled analysis'
  : /quality of life|patient-reported|health-related|\bPROs?\b/i.test(t) ? 'Quality of life'
  : /subgroup|post[ -]?hoc|biomarker|\bgenes?\b|genetic|genomic|mutation|predict|prognos|\bPET\b|comorbid|influence|role of|sex\b|gender|transformation|age-related|dose intensity|concentration|circulating|impact of|pharmacokinetic|exposure|exploratory|subset|(?:japan|chin|asia|korea)\w* (?:patients|sub)/i.test(t) ? 'Secondary analysis'
  : /long[- ]term|(?:final|updated|extended|follow[- ]?up) |follow[- ]?up|\d+[- ]year/i.test(t) ? 'Follow-up' : 'Main report';

/* ---------- PubMed ---------- */
const EU = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
export const SEARCH = `(leukemia, lymphocytic, chronic, b-cell[mh] OR lymphoma, large b-cell, diffuse[mh] OR lymphoma, follicular[mh] OR lymphoma, mantle-cell[mh] OR lymphoma, b-cell, marginal zone[mh] OR waldenstrom macroglobulinemia[mh] OR chronic lymphocytic[ti] OR small lymphocytic[ti] OR "large b-cell"[ti] OR follicular lymphoma[ti] OR mantle cell[ti] OR marginal zone[ti] OR waldenstrom[ti] OR (indolent[ti] AND lymphoma[ti])) AND (randomized controlled trial[pt] OR randomized[tiab] OR randomised[tiab] OR "randomly assigned"[tiab]) AND 2000:3000[dp] AND english[la] NOT (review[pt] OR meta-analysis[pt] OR editorial[pt] OR comment[pt] OR letter[pt] OR case reports[pt] OR published erratum[pt])`;
async function searchPubMed() {
  const ids = []; let total = 1;
  for (let s = 0; s < total; s += 1000) { const r = (await get(EU + 'esearch.fcgi', 'json', { method: 'POST', body: new URLSearchParams({ db: 'pubmed', retmode: 'json', retmax: '1000', retstart: String(s), sort: 'pub_date', term: SEARCH }) })).esearchresult; total = +r.count; ids.push(...r.idlist); await wait(400); if (!r.idlist.length) break; }
  return [...new Set(ids)];
}
async function fetchPubMed(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) {
    const xml = await get(EU + 'efetch.fcgi', 'text', { method: 'POST', body: new URLSearchParams({ db: 'pubmed', retmode: 'xml', id: ids.slice(i, i + 150).join(',') }) }); await wait(450);
    for (const a0 of xml.split('<PubmedArticle>').slice(1)) {
      const a = a0.split('<ReferenceList>')[0], g = re => a.match(re)?.[1] || '';
      const dt = a.match(/<ArticleDate[^>]*>\s*<Year>(\d+)<\/Year>\s*<Month>(\d+)<\/Month>\s*<Day>(\d+)/), py = g(/<PubDate>[\s\S]*?<Year>(\d{4})/) || g(/<MedlineDate>(\d{4})/), en = a.match(/PubStatus="entrez">\s*<Year>(\d+)<\/Year>\s*<Month>(\d+)<\/Month>\s*<Day>(\d+)/), d = m => m ? [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-') : '';
      const body = [...a.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map(m => clean(m[2])).join(' ');
      out.push({ pmid: g(/<PMID[^>]*>(\d+)/), t: clean(g(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/)), b: body, a: clean(g(/<LastName>([\s\S]*?)<\/LastName>/)), j: clean(g(/<ISOAbbreviation>([\s\S]*?)<\/ISOAbbreviation>/)).replace(/\./g, ''), d: d(dt) || d(en) || py, en: d(en), doi: g(/<ELocationID EIdType="doi"[^>]*>([^<]+)/) || g(/<ArticleId IdType="doi">([^<]+)/), rct: /Randomized Controlled Trial<\/PublicationType>/.test(a), ncts: [...new Set(a.match(/NCT\d{8}/g) || [])] });
    }
    console.log('  read', Math.min(i + 150, ids.length), 'of', ids.length);
  }
  return out;
}
// Fixed screening rules. Every exclusion is logged with its reason.
function screen(p, linked) {
  const all = p.t + ' ' + p.b;
  if (!p.b) return 'No abstract';
  if (!diseases(p.t).length && !(diseases(p.b).length && /lymphoma|leuk|lympho/i.test(p.t))) return 'Not one of the five diseases';
  if (/\b(protocol|rationale and design|study design)\b/i.test(p.t) || /trial in progress/i.test(all)) return 'Protocol without results';
  if (/in vitro|\bmice\b|\bmurine|xenograft|cell lines?\b/i.test(p.t)) return 'Laboratory study';
  if (/retrospective|real[- ]world|registry|cost|budget|economic|population-based|matching-adjusted|indirect comparison|network meta|meta-analy|systematic review|survey|propensity|emulat|matched/i.test(p.t)) return 'Not a randomized comparison';
  if (/phase (?:1|I)\b(?!\/|b?\/?(?:2|II))/i.test(p.t)) return 'Phase 1 study';
  if (/propensity|\bSEER\b|surveillance, epidemiology|never been (?:tested|compared) in|outside of clinical trials|treated outside/i.test(p.b)) return 'Not a randomized comparison';
  const said = /randomly (?:assigned|allocated)|were (?:\w+ )?randomi[sz]ed|randomi[sz]ed[, -]+(?:\w+[- ]?){0,4}(?:phase|trial|study|controlled|comparison)|patients randomi[sz]ed|random assignment|underwent randomi[sz]ation|we randomi[sz]ed/i.test(all), named = /randomi[sz]ed|phase (?:3|III)|\bversus\b|\bvs\b|with or without|placebo|comparison|compared/i.test(p.t);
  if (!p.rct && !said) return 'Not a randomized comparison';
  if (!p.rct && !named && !linked) return 'Not a randomized comparison';
  if (!linked && !said && !/randomi[sz]ed|phase (?:3|III)|\bversus\b|\bvs\b|with or without|compared with/i.test(p.t)) return 'Not a randomized comparison';
  if (!linked && /review of|surrogate|scoring system|individual patient/i.test(p.t)) return 'Not a randomized comparison';
  if (!linked && /Secondary/.test(kind(p.t))) return 'Secondary analysis with no trial record to link to';
  if (!p.rct && /retrospective|propensity|real-world|systematic|meta-analysis/i.test(p.b)) return 'Not a randomized comparison';
  if (kind(p.t) == 'Pooled analysis' || p.ncts.length > 2) return 'Pooled analysis of several trials';
  return '';
}

/* ---------- ClinicalTrials.gov ---------- */
const CT = 'https://clinicaltrials.gov/api/v2/studies';
async function registryList() {
  const F = 'NCTId,Condition,BriefTitle,OfficialTitle,Acronym,Phase,DesignAllocation,ResultsFirstPostDate,LastUpdatePostDate,ReferencePMID,ReferenceType,HasResults', rows = new Map();
  for (const c of ['chronic lymphocytic leukemia', 'large b-cell lymphoma', 'follicular lymphoma', 'mantle cell lymphoma', 'marginal zone lymphoma', 'waldenstrom macroglobulinemia', 'indolent lymphoma']) {
    let tok = ''; do {
      const r = await get(CT + '?' + new URLSearchParams({ 'query.cond': c, 'query.term': 'AREA[DesignAllocation]RANDOMIZED AND AREA[StudyType]INTERVENTIONAL', pageSize: '1000', fields: F, ...(tok ? { pageToken: tok } : {}) })); await wait(400);
      for (const s of r.studies) rows.set(s.protocolSection.identificationModule.nctId, s); tok = r.nextPageToken;
    } while (tok);
  }
  return rows;
}
const pick = (L, f) => L.find(f);
function registry(s) {
  const p = s.protocolSection, i = p.identificationModule, g = p.designModule || {}, R = s.resultsSection, cut = (x, n = 150) => { x = clean(x); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
  const o = { nct: i.nctId, ac: i.acronym || '', t: clean(i.briefTitle), ot: clean(i.officialTitle), cond: (p.conditionsModule?.conditions || []).join('; '), ph: (g.phases || []).filter(x => x != 'NA').map(x => x.replace('EARLY_PHASE1', 'Phase 1').replace('PHASE', 'Phase ')).join('/'), al: g.designInfo?.allocation || '', mk: g.designInfo?.maskingInfo?.masking || '', n: g.enrollmentInfo?.count || 0, sp: clean(p.sponsorCollaboratorsModule?.leadSponsor?.name), sc: p.sponsorCollaboratorsModule?.leadSponsor?.class || '', sd: p.statusModule?.startDateStruct?.date || '', st: p.statusModule?.overallStatus || '', po: (p.outcomesModule?.primaryOutcomes || []).map(x => cut(x.measure)).slice(0, 3), ar: (p.armsInterventionsModule?.armGroups || []).map(a => ({ l: cut(a.label, 110), k: (a.type || '').replace(/_/g, ' ').toLowerCase() })).slice(0, 6), iv: (p.armsInterventionsModule?.interventions || []).map(x => clean(x.name)).slice(0, 8), up: p.statusModule?.lastUpdatePostDateStruct?.date || '', rp: p.statusModule?.resultsFirstPostDateStruct?.date || '' };
  if (!R) return o;
  const om = R.outcomeMeasuresModule?.outcomeMeasures || [], hz = {}, res = {};
  const BAD = /second progression|PFS2|PFS-2|subgroup|after (?:next|cross)|MRD|duration|among|unmutated|del\(?17|IGHV|crossover|open-label extension|percentage of participants with (?:death|disease)/i;
  const grp = m => Object.fromEntries((m.groups || []).map(x => [x.id, cut(x.title, 110)]));
  for (const [k, re] of [['pfs', /progression[- ]free survival|\bPFS\b/i], ['os', /overall survival|\bOS\b/i], ['efs', /event[- ]free survival|\bEFS\b/i], ['dfs', /disease[- ]free survival|\bDFS\b/i]]) {
    const c = om.filter(m => re.test(m.title) && !BAD.test(m.title)).sort((a, b) => (b.type == 'PRIMARY') - (a.type == 'PRIMARY'));
    for (const m of c) { const a = pick(m.analyses || [], a => /hazard/i.test(a.paramType || '') && +a.paramValue > 0 && +a.ciLowerLimit <= +a.paramValue && +a.paramValue <= +a.ciUpperLimit); if (a && !hz[k]) { const G = grp(m); hz[k] = { hr: +a.paramValue, lo: +a.ciLowerLimit, hi: +a.ciUpperLimit, lv: +a.ciPctValue || 95, p: a.pValue ? 'P' + (/^[<>=]/.test(a.pValue) ? '' : '=') + a.pValue : '', vs: (a.groupIds || []).map(x => G[x]).filter(Boolean), pr: m.type == 'PRIMARY' ? 1 : 0 }; } }
    const med = pick(c, m => m.paramType == 'MEDIAN' && /month|week|day|year/i.test(m.unitOfMeasure || ''));
    if (med) { const f = /week/i.test(med.unitOfMeasure) ? 12 / 52.18 : /day/i.test(med.unitOfMeasure) ? 12 / 365.25 : /year/i.test(med.unitOfMeasure) ? 12 : 1, G = grp(med), v = (med.classes?.[0]?.categories?.[0]?.measurements || []).map(x => ({ g: G[x.groupId], v: isFinite(+x.value) && x.value !== '' ? Math.round(+x.value * f * 10) / 10 : 'not reached' })); if (v.length > 1) (res.med ||= {})[k] = v.slice(0, 4); }
  }
  for (const [k, re, no] of [['orr', /(?:overall|objective|best overall) (?:response|remission)|\bORR\b/i, /duration|time to|complete|MRD/i], ['cr', /complete (?:metabolic )?(?:response|remission)|\bCRR?\b/i, /duration|time to|partial|MRD|overall response/i], ['mrd', /minimal residual|measurable residual|\bMRD\b/i, /duration|time to|survival/i]]) {
    const m = pick(om.filter(m => re.test(m.title) && !no.test(m.title)).sort((a, b) => (b.type == 'PRIMARY') - (a.type == 'PRIMARY')), m => m.classes?.length == 1 && m.classes[0].categories?.length == 1 && m.classes[0].categories[0].measurements?.length > 1 && /percent|participants|patients|subjects|proportion/i.test(m.unitOfMeasure || ''));
    if (!m) continue; const G = grp(m), dn = Object.fromEntries((m.denoms?.[0]?.counts || []).map(c => [c.groupId, +c.value])), pc = /percent|%/i.test(m.unitOfMeasure), pr = /proportion/i.test(m.unitOfMeasure);
    const v = m.classes[0].categories[0].measurements.map(x => ({ g: G[x.groupId], v: x.value === '' || !isFinite(+x.value) ? null : Math.round((pc ? +x.value : pr ? +x.value * (+x.value <= 1 ? 100 : 1) : 100 * x.value / dn[x.groupId]) * 10) / 10 })).filter(x => x.v != null && x.v <= 100);
    if (v.length > 1) res[k] = v.slice(0, 4);
  }
  const ev = R.adverseEventsModule?.eventGroups || [];
  if (ev.length) res.sae = ev.slice(0, 4).map(e => ({ g: cut(e.title, 110), s: e.seriousNumAffected ?? null, d: e.deathsNumAffected ?? null, n: e.seriousNumAtRisk || 0 }));
  return { ...o, hz, res };
}
async function registryFull(ids) {
  const out = {}; const F = 'protocolSection.identificationModule,protocolSection.statusModule,protocolSection.designModule,protocolSection.outcomesModule.primaryOutcomes,protocolSection.armsInterventionsModule,protocolSection.conditionsModule,protocolSection.sponsorCollaboratorsModule,resultsSection.outcomeMeasuresModule,resultsSection.adverseEventsModule.eventGroups';
  for (let i = 0; i < ids.length; i += 20) { const r = await get(CT + '?' + new URLSearchParams({ 'filter.ids': ids.slice(i, i + 20).join(','), pageSize: '20', fields: F })); await wait(350); for (const s of r.studies) { const x = registry(s); out[x.nct] = x; } if (i % 200 == 0) console.log('  registry', i, 'of', ids.length); }
  return out;
}

/* ---------- run ---------- */
const full = process.argv[2] == 'full', today = new Date().toISOString().slice(0, 10);
const old = full ? { reports: {}, reg: {}, out: {} } : await read('living-store.json', { reports: {}, reg: {}, out: {} }), first = !Object.keys(old.reports).length;
const prev = await read('living.json', { trials: [], log: [] }), checked = await read('living-checked.json', {});
console.log('Searching PubMed'); const ids = await searchPubMed(); if (ids.length < 500) throw new Error('PubMed search returned too few records, so nothing was changed');
const fresh = ids.filter(i => !old.reports[i] && !old.out[i]); console.log(ids.length, 'records,', fresh.length, 'not seen before');
const got = await fetchPubMed(fresh);
console.log('Reading ClinicalTrials.gov'); const list = await registryList(); console.log(list.size, 'randomized trials registered');
const byPmid = {}, byAc = {};
for (const [id, s] of list) { for (const r of s.protocolSection.referencesModule?.references || []) if (r.pmid && r.type != 'BACKGROUND') (byPmid[r.pmid] ||= []).push(id); const a = s.protocolSection.identificationModule.acronym; if (a && a.length > 3 && /^[A-Z0-9][A-Za-z0-9\- ]+$/.test(a) && (/\d/.test(a) || a == a.toUpperCase())) (byAc[a.toLowerCase()] ||= []).push(id); }
for (const p of got) {
  let nct = p.ncts[0] || '', how = nct ? 'paper' : '';
  if (!nct && byPmid[p.pmid]?.length == 1) { nct = byPmid[p.pmid][0]; how = 'registry reference list'; }
  if (!nct) for (const [a, L] of Object.entries(byAc)) if (L.length == 1 && new RegExp('(^|[^a-z0-9])' + a.replace(/[-]/g, '[- ]?') + '([^a-z0-9]|$)', 'i').test(p.t)) { nct = L[0]; how = 'trial name in title'; break; }
  const why = screen(p, nct && list.has(nct)); if (why) { old.out[p.pmid] = why; continue; }
  old.reports[p.pmid] = { pmid: p.pmid, t: p.t, a: p.a, j: p.j, d: p.d, doi: p.doi, nct, how, k: kind(p.t), ds: diseases(p.t).length ? diseases(p.t) : diseases(p.b), set: setting(p), cl: CLASSES.filter(([, r]) => r.test(p.t)).map(c => c[0]), ph: norm(p.t + ' ' + p.b).match(/phase\s*(3|III|2|II|4|IV)\b/i)?.[1]?.replace(/III/i, '3').replace(/II/i, '2').replace(/IV/i, '4') || '', x: extract(p.t, p.b), add: first ? '' : today };
}
// Registry records: every trial with a paper, plus every one with posted results, read again only when they change.
const inScope = s => { const p = s.protocolSection; return diseases([p.identificationModule.briefTitle, p.identificationModule.officialTitle, ...(p.conditionsModule?.conditions || [])].join('; ')).length && /lymph|leuk|waldenstr|\bCLL\b|macroglob|\bNHL\b|\bDLBCL\b/i.test(deaccent(p.identificationModule.briefTitle + ' ' + (p.identificationModule.officialTitle || ''))); };
const need = new Set(Object.values(old.reports).map(r => r.nct).filter(Boolean)); for (const [id, s] of list) if (s.hasResults && inScope(s)) need.add(id);
const stale = [...need].filter(i => !old.reg[i] || (list.get(i) && old.reg[i].up != list.get(i).protocolSection.statusModule?.lastUpdatePostDateStruct?.date));
console.log(need.size, 'registry records needed,', stale.length, 'to read'); const neu = await registryFull(stale);
for (const [k, v] of Object.entries(neu)) old.reg[k] = { ...v, add: old.reg[k]?.add ?? (first ? '' : today), res1: old.reg[k]?.res1 || (v.rp && !first && !old.reg[k]?.rp ? today : '') };

// One row per trial
const T = new Map(), drop = {};
for (const r of Object.values(old.reports)) { const g = old.reg[r.nct]; if (g && g.al && g.al != 'RANDOMIZED') { drop[r.pmid] = 'Registry says the trial is not randomized'; continue; } const k = r.nct && g ? r.nct : 'PMID' + r.pmid; (T.get(k) || T.set(k, []).get(k)).push(r); }
for (const [id, g] of Object.entries(old.reg)) if (g.rp && !T.has(id) && g.al == 'RANDOMIZED' && list.has(id) && inScope(list.get(id))) T.set(id, []);
const RANK = { 'Main report': 0, 'Follow-up': 1, 'Quality of life': 2, 'Secondary analysis': 3 }, trials = [];
for (const [id, R] of T) {
  const g = old.reg[id]; R.sort((a, b) => b.d.localeCompare(a.d)); const main = [...R].sort((a, b) => RANK[a.k] - RANK[b.k] || a.d.localeCompare(b.d))[0];
  const ds = g ? diseases([g.t, g.ot, g.cond].join('; ')) : [], hz = {};
  for (const k of ['pfs', 'os', 'efs', 'dfs', 'ttnt', 'ffs']) { // newest whole-population estimate in a main or follow-up paper, else the registry
    const p = R.find(r => RANK[r.k] < 2 && r.x.hz[k] && !r.x.hz[k].sub), q = g?.hz?.[k]; const clash = p && q && (Math.max(p.x.hz[k].lo, q.lo) > Math.min(p.x.hz[k].hi, q.hi) || Math.abs(Math.log(p.x.hz[k].hr / q.hr)) > .4); if (clash) hz[k] = { ...q, src: 'registry', clash: [p.pmid, p.x.hz[k].hr, p.x.hz[k].lo, p.x.hz[k].hi] }; else if (p) hz[k] = { ...p.x.hz[k], src: p.pmid, d: p.d, fu: p.x.fu, ...(q ? { reg: [q.hr, q.lo, q.hi] } : {}) }; else if (q) hz[k] = { ...q, src: 'registry' };
  }
  const cand = R.filter(r => RANK[r.k] < 2).flatMap(r => r.x.ns), nr = g?.n ? cand.filter(v => Math.abs(v - g.n) / g.n <= .25).sort((a, b) => Math.abs(a - g.n) - Math.abs(b - g.n))[0] || 0 : (R.filter(r => RANK[r.k] < 2).length ? Math.max(0, ...main.x.ns) : 0), tx = { t: [g?.t, g?.ot, main?.t].filter(Boolean).join(' '), b: '' }; let se = setting(tx); if (se == 'Not clear' && main) se = main.set;
  const o = { id, nct: g ? id : '', nm: g?.ac || '', t: g?.t || main.t, ds: ds.length ? ds : main?.ds || [], set: se, cl: CLASSES.filter(([, r]) => r.test([tx.t, ...(g?.iv || []), ...(g?.ar || []).map(a => a.l)].join(' '))).map(c => c[0]), ph: g?.ph || (main?.ph ? 'Phase ' + main.ph : ''), mk: g?.mk || '', n: g?.n || nr, nr, sp: g?.sp || '', sc: g?.sc || '', sd: g?.sd || '', po: g?.po || [], ar: g?.ar || [], hz, res: g?.res || {}, pub: R.map(r => ({ p: r.pmid, t: r.t, a: r.a, j: r.j, d: r.d, doi: r.doi, k: r.k, x: r.x, ...(r.how && r.how != 'paper' ? { how: r.how } : {}), ...(r.add ? { add: r.add } : {}) })), rp: g?.rp || '', last: [R[0]?.d, g?.rp].filter(Boolean).sort().at(-1) || '', add: [...R.map(r => r.add), g?.res1].filter(Boolean).sort().at(-1) || '' };
  if (!o.ds.length) continue;
  const c = checked[id]; if (c) { const { by, on, ...v } = c; Object.assign(o, v, { ck: { by, on } }); } trials.push(o);
}
trials.sort((a, b) => b.last.localeCompare(a.last));
const why = {}; for (const w of [...Object.values(old.out), ...Object.values(drop)]) why[w] = (why[w] || 0) + 1;
const both = trials.flatMap(t => Object.values(t.hz)).filter(h => h.reg || h.clash);
const reports = trials.reduce((s, t) => s + t.pub.length, 0), before = new Set(prev.trials.map(t => t.id));
const run = { on: today, found: ids.length, neu: first ? 0 : got.length, kept: first ? reports : got.filter(p => old.reports[p.pmid] && !drop[p.pmid]).length, trials: trials.length, added: first ? 0 : trials.filter(t => !before.has(t.id)).length, res: Object.values(old.reg).filter(r => r.res1 == today).length };
const log = [run, ...prev.log.filter(l => l.on != today)].slice(0, 60);
if (!full && prev.trials.length && trials.length < prev.trials.length * .9) throw new Error('Trial count fell by more than 10%, so nothing was changed');
await writeFile(at('living.json'), JSON.stringify({ at: new Date().toISOString(), search: SEARCH, names: Object.fromEntries(Object.entries(DISEASES).map(([k, v]) => [k, v.n])), flow: { found: ids.length, out: why, reports, trials: trials.length, reg: list.size, both: both.length, agree: both.filter(h => h.reg).length }, log, trials }));
await writeFile(at('living-store.json'), JSON.stringify(old));
// The standard extraction template, one row per trial
const E = ['pfs', 'os', 'efs'], q = v => { v = String(v ?? ''); if (/^[=+@-]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }, G = L => (L || []).map(x => `${x.g}: ${x.v}`).join(' | ');
const H = ['trial_id', 'nct', 'trial_name', 'title', 'disease', 'setting', 'phase', 'masking', 'sponsor', 'sponsor_type', 'start_date', 'n_registry', 'n_randomized_in_paper', 'arms', 'treatment_classes', 'primary_endpoint', ...E.flatMap(k => [k + '_hr', k + '_ci_low', k + '_ci_high', k + '_ci_level', k + '_p', k + '_followup_months', k + '_source']), 'median_pfs_months', 'median_os_months', 'orr_percent', 'cr_percent', 'mrd_percent', 'serious_ae_by_arm', 'deaths_by_arm', 'main_pmid', 'all_pmids', 'latest_report', 'status', 'checked_by', 'checked_on', 'risk_of_bias', 'reviewer_notes'];
const rows = trials.map(t => { const m = [...t.pub].sort((a, b) => RANK[a.k] - RANK[b.k] || a.d.localeCompare(b.d))[0]; return [t.id, t.nct, t.nm, t.t, t.ds.map(d => DISEASES[d].n).join('; '), t.set, t.ph, t.mk, t.sp, t.sc, t.sd, t.n || '', t.nr || '', t.ar.map(a => a.l).join(' | '), t.cl.join('; '), t.po.join(' | '), ...E.flatMap(k => { const h = t.hz[k]; return h ? [h.hr, h.lo, h.hi, h.lv, h.p, h.fu || '', h.src == 'registry' ? 'ClinicalTrials.gov' : 'PMID ' + h.src] : ['', '', '', '', '', '', '']; }), G(t.res.med?.pfs), G(t.res.med?.os), G(t.res.orr), G(t.res.cr), G(t.res.mrd), (t.res.sae || []).map(x => `${x.g}: ${x.s}/${x.n}`).join(' | '), (t.res.sae || []).filter(x => x.d != null).map(x => `${x.g}: ${x.d}`).join(' | '), m?.p || '', t.pub.map(p => p.p).join('; '), t.last, t.ck ? 'Checked' : 'Machine extracted, not checked', t.ck?.by || '', t.ck?.on || '', t.rob || '', t.note || '']; });
await writeFile(at('living.csv'), '\ufeff' + [H, ...rows].map(r => r.map(q).join(',')).join('\r\n') + '\r\n');
const X = Object.entries({ ...old.out, ...drop }).sort((a, b) => b[0] - a[0]);
await writeFile(at('living-excluded.csv'), 'pmid,reason\r\n' + X.map(x => x.join(',')).join('\r\n') + '\r\n');
console.log(run, why);
