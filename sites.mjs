// Local principal investigators at UT Southwestern, from its public Study Finder (cancer category). Weekly, about 7 pages.
// ClinicalTrials.gov often leaves the local investigator out of company-sponsored trials. If anything fails, the last good copy stays.
import { readFile, writeFile } from 'node:fs/promises';
const f = new URL('./data/utsw.json', import.meta.url), B = 'https://clinicaltrials.utswmed.org/studies?', UA = { 'User-Agent': 'trials-to-practice/1.0 (+https://github.com/MuhammadAbdullahHumayun/trials-to-practice)' };
let old = { pi: {} }; try { old = JSON.parse(await readFile(f, 'utf8')); } catch {}
const text = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
const pi = {}; let pages = 1, total = 0;
try {
  for (let p = 1; p <= pages && p <= 15; p++) {
    const r = await fetch(B + new URLSearchParams({ page: p, 'search[category]': 1 }), { headers: UA, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const h = await r.text(), t = text(h); pages = Math.max(pages, ...[...h.matchAll(/[?&;]page=(\d+)/g)].map(m => +m[1]).filter(n => n <= 15)); total ||= +(t.match(/([\d,]+)\s+study match/i)?.[1] || 0);
    // Each study lists its investigator and then its system ID.
    let who = ''; for (const m of t.matchAll(/Principal Investigator:?\s*([^\n]+)|System ID:?\s*(\S+)/gi)) { if (m[1]) who = m[1].trim(); else { const id = m[2].match(/NCT\d{8}/)?.[0]; if (id && who) pi[id] = who; who = ''; } }
    await new Promise(r => setTimeout(r, 2000));
  }
  const n = Object.keys(pi).length; console.log('pages', pages, 'listed', total, 'with investigator', n);
  if (n < 50 || n < Object.keys(old.pi).length * .6) throw new Error('too few studies read');
  await writeFile(f, JSON.stringify({ at: new Date().toISOString(), src: B + 'search%5Bcategory%5D=1', pi }));
} catch (e) { console.warn('UT Southwestern list kept as it was:', e.message); }
