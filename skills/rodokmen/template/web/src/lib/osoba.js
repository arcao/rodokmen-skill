// Doplňky stránky osoby: povolání, dům, časová osa života, zajímavosti a příběh, které osobu zmiňují.
import GithubSlugger from 'github-slugger';
import { people, domy, config, dateKey, href } from './data.js';
import { parseFact } from './zivoty.js';
import { sestavSkupiny, trid } from './povolani.js';
import fanSvg from '../generated/fan.svg?raw';

const raw = (glob) => Object.values(glob)[0] ?? '';
const zajRaw = raw(import.meta.glob('../generated/zajimavosti.md', { query: '?raw', import: 'default', eager: true }));
const pribehRaw = raw(import.meta.glob('../generated/pribeh.md', { query: '?raw', import: 'default', eager: true }));

const strip = (t) => t.replace(/^---[\s\S]*?\n---\n/, '');
const osobaRx = /\]\(\/osoba\/([^/)\s]+)\/?\)/g;

/** Jednoduchý převod markdownu zajímavostí (odstavce, odkazy, tučné, kurzíva, odrážky) na HTML. */
function mdHtml(t) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inl = (s) => esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(„])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return t.trim().split(/\n\s*\n/).map((b) => {
    const lines = b.split('\n');
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inl(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
    return `<p>${inl(lines.join(' '))}</p>`;
  }).join('');
}

const slugger = new GithubSlugger();
const zaj = strip(zajRaw).replace(/<!--[\s\S]*?-->/g, '').split(/^## /m).slice(1).map((s) => {
  const nl = s.indexOf('\n');
  const title = s.slice(0, nl).trim();
  const body = s.slice(nl + 1);
  const links = [...body.matchAll(osobaRx)].map((m) => m[1]);
  return { title, id: slugger.slug(title), body, owner: links[0] ?? null, mentions: new Set(links) };
});
const pribehMentions = new Set([...strip(pribehRaw).matchAll(osobaRx)].map((m) => m[1]));

/** Zajímavosti, které osoba otevírá (první odkaz na osobu), a odkazy na ostatní zmínky. */
export function zmínky(slug) {
  const own = zaj.filter((z) => z.owner === slug).map((z) => ({ title: z.title, html: mdHtml(z.body) }));
  const other = zaj.filter((z) => z.owner !== slug && z.mentions.has(slug)).map((z) => ({ title: z.title, href: `/zajimavosti/#${z.id}` }));
  if (pribehMentions.has(slug) && config?.pribeh) other.push({ title: config.pribeh.menu || 'Příběh', href: '/pribehy/' });
  return { own, other };
}

/** Dům (čp.), kde žilo víc předků – jen ten první, kde osoba je. */
export function dumOsoby(slug) {
  const h = domy.find((x) => x.people?.[slug] && Object.keys(x.people).length > 1);
  return h ? { href: `/dum/${h.slug}/`, label: `${h.obec} čp. ${h.cp}` } : null;
}

/** Povolání osoby podle skupin (s rokem prvního faktu, který ho uvádí). */
const skupiny = sestavSkupiny(config?.povolani);
export function povolani(p) {
  // fakty, které začínají rokem nebo popisují vojenskou službu, nejsou povolání („1931 zvolen do obecního zastupitelstva“)
  const facts = p.facts.filter((x) => !/^(\d{4}\b|italský|v legiích|odveden)/i.test(x));
  const { rows } = trid([{ slug: p.slug, facts }], skupiny);
  const out = [];
  for (const r of rows) {
    const rx = new RegExp(r.rx.source, r.rx.flags.replace(/[gy]/g, ''));   // rx ze skupin může mít příznak g (test() by pak měnil lastIndex)
    const f = facts.find((x) => !/^[*†×⚭]/.test(x) && rx.test(x));
    // zobrazí se slovo z faktu („učitel“), ne název celé skupiny; povolání bez skupiny má název podle textu
    const slovo = (f && f.match(rx)?.[0]?.trim().toLocaleLowerCase('cs')) || r.name.toLocaleLowerCase('cs');
    const y = f?.match(/\b(1[4-9]\d\d)\b/)?.[1];
    const t = y ? `${slovo} (${y})` : slovo;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * Časová osa života: zápisy z matrik (s odkazem na zápis; i zápisy dětí a sourozenců) a fakty * † ×, které žádný zápis
 * nepokrývá (stejný druh a rok). Věk podle narození.
 */
const druhy = { N: ['*', 'křest'], O: ['×', 'sňatek'], Z: ['†', 'úmrtí'], S: ['⌂', 'sčítání'], J: ['•', 'jiné'], I: ['•', 'jiné'] };
export function osaZivota(p, recs = []) {
  const rok = (d) => +((d || '').match(/\d{4}/) || [0])[0];
  const fakty = [];
  for (const f of p.facts) {
    const r = parseFact(f);
    if (r) fakty.push({ r, text: f.replace(/^\d\.\s*(?=[×⚭])/, '').replace(/^[*†×⚭]\s*/, '') });
  }
  const narozeni = fakty.find((e) => e.r.t === 'b')?.r.y;
  const znakFaktu = { b: 'N', d: 'Z', m: 'O' };
  const rows = [];
  for (const r of recs) {
    const y = rok(r.date);
    if (!y) continue;
    const [znak, stitek] = druhy[r.kind] ?? druhy.J;
    rows.push({ key: dateKey(r.date), rok: y, znak, stitek, text: r.title, href: href.record(r.key), meta: r.date, druh: r.kind });
  }
  for (const e of fakty) {
    const druh = znakFaktu[e.r.t];
    if (rows.some((x) => x.druh === druh && x.rok === e.r.y)) continue;   // zápis tohoto druhu a roku už na ose je
    const [znak, stitek] = druhy[druh];
    rows.push({ key: e.r.y * 10000 + (e.r.m ?? 0) * 100 + (e.r.d ?? 0), rok: e.r.y, znak, stitek: e.r.t === 'b' ? 'narození' : stitek, text: e.text, odh: e.r.approx || e.r.before || e.r.uncertain, druh });
  }
  const b = narozeni ?? rows.find((x) => x.druh === 'N' && /^Křest /.test(x.text) && x.href && p.records.includes(x.href.split('/')[2]))?.rok;
  for (const x of rows) x.vek = x.druh !== 'N' || x !== rows.find((y) => y.druh === 'N' && y.rok === b) ? (b && x.rok >= b && !(x.druh === 'N' && x.rok === b) ? x.rok - b : null) : null;
  rows.sort((x, y) => x.key - y.key);
  return rows.length >= 2 ? rows : [];
}

/** Je osoba ve vějíři předků (ne každý hluboký předek nebo alias v něm je)? */
const vevejiri = new Set([...fanSvg.matchAll(/<a href="\/osoba\/([^/"]+)\/"/g)].map((m) => m[1]));
export const vVejiri = (slug) => vevejiri.has(slug);
