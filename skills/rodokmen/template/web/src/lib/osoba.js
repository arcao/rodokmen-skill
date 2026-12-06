// Doplňky stránky osoby: povolání, dům, časová osa života, zajímavosti a příběh, které osobu zmiňují.
import GithubSlugger from 'github-slugger';
import { people, domy, config } from './data.js';
import { parseFact } from './zivoty.js';
import { sestavSkupiny, trid } from './povolani.js';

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

/** Časová osa života z faktů * † ×; věk podle narození. */
export function osaZivota(p) {
  const ev = [];
  for (const f of p.facts) {
    const r = parseFact(f);
    if (!r) continue;
    ev.push({ r, text: f.replace(/^\d\.\s*(?=[×⚭])/, '').replace(/^[*†×⚭]\s*/, '') });
  }
  const b = ev.find((e) => e.r.t === 'b')?.r.y;
  const znak = { b: '*', d: '†', m: '×' };
  const stitek = { b: 'narození', d: 'úmrtí', m: 'sňatek' };
  const rows = ev.map((e) => ({
    key: e.r.y * 10000 + (e.r.m ?? 0) * 100 + (e.r.d ?? 0),
    rok: e.r.y, znak: znak[e.r.t], stitek: stitek[e.r.t], text: e.text,
    vek: e.r.t !== 'b' && b && e.r.y >= b ? e.r.y - b : null,
    odh: e.r.approx || e.r.before || e.r.uncertain,
  })).sort((x, y) => x.key - y.key);
  return rows.length >= 2 ? rows : [];
}
