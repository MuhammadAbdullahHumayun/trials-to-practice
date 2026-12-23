// Builds data/search.json, the index behind "Search the site". Run after any refresh.
import { readFile, writeFile } from 'node:fs/promises';
const J = async (f, d) => { try { return JSON.parse(await readFile(new URL(`./data/${f}.json`, import.meta.url), 'utf8')); } catch { return d; } };
const [C, F, W, T, K, L] = await Promise.all([J('cancers', []), J('foundations', {}), J('pathways', {}), J('takeaways', {}), J('care', []), J('living', { trials: [], names: {} })]);
const out = [], seen = new Set(), add = (k, c, t, s, u, x = '') => { const key = k + u + t; if (!t || seen.has(key)) return; seen.add(key); out.push([k, c, t, s, u, x]); };
const link = p => p.doi ? 'https://doi.org/' + p.doi : 'https://pubmed.ncbi.nlm.nih.gov/' + p.pmid;
for (const c of C) {
  add('c', c.id, c.n, c.g, '#' + c.id, c.k.join(' ') + ' ' + c.ct);
  for (const x of F[c.id] || []) add('f', c.id, x.t, `${c.n}, ${x.y}. ${x.c}`, `#${c.id}/found/r${x.pmid}`, x.f + ' ' + x.s + ' ' + (x.a || ''));
  for (const x of T[c.id] || []) add('t', c.id, x.n, `${c.n}. ${x.r}`, `#${c.id}/take`, x.m);
  for (const x of W[c.id] || []) add('w', c.id, x.s, `${c.n}. ${x.x}`, `#${c.id}/path`, x.r.map(r => r[0]).join(' '));
  const d = await J(c.id, {});
  for (const x of d.papers || []) add('p', c.id, x.t, `${x.a}, ${x.j}, ${x.d}`, link(x));
  for (const m of d.meetings || []) for (const x of m.rows) add('m', c.id, x.t, `${m.n} ${m.year}${x.no ? ', abstract ' + x.no : ''}, ${x.a}`, link(x));
  for (const x of [...(d.trials?.open || []), ...(d.trials?.results || [])]) add('r', c.id, x.t, `${x.id}${x.ac ? ', ' + x.ac : ''}, ${x.sp}`, 'https://clinicaltrials.gov/study/' + x.id, x.iv.join(' '));
  for (const x of d.fda || []) add('d', c.id, `${x.b} (${x.g})`, `${x.k}, ${x.d}`, `#${c.id}/fda`);
}
K.forEach((k, i) => add('e', '', k.t, k.s[0], '#supportive-care/' + i, [...k.s, ...k.d, ...k.e].join(' ')));
for (const t of L.trials) add('l', '', (t.nm ? t.nm + ': ' : '') + t.t, [t.ds.map(d => L.names[d]).join(', '), t.set, t.hz.pfs ? `PFS HR ${t.hz.pfs.hr} (${t.hz.pfs.lo}-${t.hz.pfs.hi})` : ''].filter(x => x && x != 'Not clear').join('. '), '#living-evidence//' + t.id.replace('PMID', ''), t.ar.map(a => a.l).join(' ') + ' ' + t.pub.map(p => p.a).join(' '));
await writeFile(new URL('./data/search.json', import.meta.url), JSON.stringify(out));
console.log(out.length, 'searchable items');
