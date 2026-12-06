// Vějíř předků od libovolné osoby, kreslený v prohlížeči (stránka /vejir/?od=<osoba>).
// Rozložení: úhel každého políčka závisí na tom, kolik místa potřebují jeho předci (hluboké větve se rozevřou),
// proto je vějíř od osoby přehlednější než ořez celého vějíře a jde do hloubky až 14 generací.
// Vstup: people = { "<Kekulého číslo>": { n: jméno, y: roky, st: stav, h: odkaz, t: kolikrát je ve stromě } }.

const RINGS = [[0, 230], [230, 420], [420, 620], [620, 830], [830, 1030], [1030, 1270], [1270, 1490], [1490, 1690],
  [1690, 1860], [1860, 2020], [2020, 2170], [2170, 2310], [2310, 2430], [2430, 2570], [2570, 2700]];
const MAXG = RINGS.length - 1;
const C = 2730;
const BASE = { 8: '#EFB45F', 9: '#F09A78', 10: '#E58AA6', 11: '#B99AE0', 12: '#86B8E8', 13: '#6FCBB9', 14: '#9CD17A', 15: '#D3D46A' };
const LIGHT = { 3: 0, 4: 0.18, 5: 0.32, 6: 0.44, 7: 0.55, 8: 0.64, 9: 0.72, 10: 0.78, 11: 0.82, 12: 0.85, 13: 0.87, 14: 0.89 };
const SIDE = { 0: '#E9DFCF', 1: '#D6E2EC' };
const EMPTY = '#ECE8E0';
const MINF = { 5: 15, 6: 13, 7: 11, 8: 9.5, 9: 8.5, 10: 7.5, 11: 6.5, 12: 6, 13: 5.5, 14: 5 };
const MAXF = { 5: 26, 6: 22, 7: 18, 8: 15, 9: 14, 10: 13, 11: 12, 12: 11, 13: 10.5, 14: 10 };
const MINARC = { 4: [190, 110] };   // nejmenší šířka oblouku (známý, neznámý) v px; jinde [26, 7]

const gen = (k) => 31 - Math.clz32(k);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const pt = (r, a) => [C + r * Math.sin(rad(a)), C - r * Math.cos(rad(a))];
const f1 = (x) => x.toFixed(1);

function mix(hex, t) {
  return '#' + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    .map((c) => Math.round(c + (255 - c) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function sector(r0, r1, a0, a1) {
  const large = +(a1 - a0 > 180);
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  if (r0 === 0) return `M${C},${C} L${f1(x0)},${f1(y0)} A${r1},${r1} 0 ${large} 1 ${f1(x1)},${f1(y1)} Z`;
  return `M${f1(x0)},${f1(y0)} A${r1},${r1} 0 ${large} 1 ${f1(x1)},${f1(y1)} L${f1(x2)},${f1(y2)} A${r0},${r0} 0 ${large} 0 ${f1(x3)},${f1(y3)} Z`;
}

function fill(k, relGen, p) {
  if (!p || p.st === 'unk') return EMPTY;
  if (relGen === 0) return '#5B4A3A';
  const g = gen(k);
  if (g <= 2) return SIDE[(k >> (g - 1)) & 1];
  const c = mix(BASE[k >> (g - 3)], LIGHT[g] ?? 0.88);
  return p.st === 'prob' || p.st === 'mh' ? mix(c, 0.45) : c;
}

const fit = (text, avail, fmax, fmin) => Math.max(fmin, Math.min(fmax, avail / (0.56 * Math.max(text.length, 1))));

/** Vrátí text SVG vějíře od osoby s číslem root (1 = celý vějíř). */
export function vejirOd(people, root = 1, lines = {}) {
  const g0 = gen(root);
  const orig = (r) => { const t = gen(r); return (root << t) | (r - (1 << t)); };   // relativní číslo (1 = střed) → původní
  const rel = (k) => { const t = gen(k) - g0; return (1 << t) | (k - (root << t)); };
  const P = (r) => people[orig(r)];

  // políčka: předci osoby + sourozenecká políčka (neznámý druhý rodič), jen s nepřerušeným řetězem ke středu
  const known = Object.keys(people).map(Number)
    .filter((k) => k >= root && gen(k) - g0 <= MAXG && (k >> (gen(k) - g0)) === root).map(rel);
  let slots = new Set(known);
  for (const r of [...slots]) if (r > 1) slots.add(r ^ 1);
  slots = [...slots].filter((r) => { for (let t = 1; t <= gen(r); t++) if (!slots.has(r >> t)) return false; return true; })
    .sort((a, b) => a - b);
  const have = new Set(slots);

  // potřebný úhel: políčko musí být aspoň tak široké, aby se do něj vešel text
  const minAngle = (r) => {
    const g = gen(r);
    if (g < 4) return 0;
    const [a, b] = RINGS[g];
    const p = P(r);
    const ok = p && p.st !== 'unk';
    return deg((MINARC[g] ?? [26, 7])[+!ok] / ((a + b) / 2));
  };
  const need = {};
  for (const r of [...slots].reverse()) need[r] = Math.max(minAngle(r), (need[2 * r] ?? 0) + (need[2 * r + 1] ?? 0)) || 1;
  const ang = { 1: [0, 360] };
  for (const r of slots) {
    if (r === 1) continue;
    const g = gen(r);
    if (g === 1) { const i = r - 2; ang[r] = [180 + i * 180, 180 + (i + 1) * 180]; continue; }
    const [a0, a1] = ang[r >> 1];
    const wa = need[r & -2] ?? 0, wb = need[r | 1] ?? 0;
    const mid = g === 2 ? (a0 + a1) / 2 : a0 + ((a1 - a0) * wa) / (wa + wb || 1);
    ang[r] = r % 2 === 0 ? [a0, mid] : [mid, a1];
  }

  const paths = [], defs = [], links = [], groups = {};
  const put = (g, s) => (groups[g] ??= []).push(s);
  for (const r of slots) {
    const k = orig(r), g = gen(r), p = people[k];
    const [r0, r1] = RINGS[g];
    const [a0, a1] = g === 0 ? [0, 360] : ang[r];
    paths.push(g === 0
      ? `<circle cx="${C}" cy="${C}" r="${r1}" fill="${p ? '#5B4A3A' : EMPTY}" stroke="#fff" stroke-width="3"/>`
      : `<path d="${sector(r0, r1, a0, a1)}" fill="${fill(k, g, p)}" stroke="#FBF8F2" stroke-width="${g < 6 ? 3 : 1.6}"/>`);
    if (!p) continue;
    let name = p.n, yrs = p.y || '';
    const times = p.t ?? 1;
    if (times > 1) yrs = (yrs ? yrs + ' · ' : '') + `${times}×`;
    if (p.h) {
      const shape = g === 0 ? `<circle cx="${C}" cy="${C}" r="${r1}"/>` : `<path d="${sector(r0, r1, a0, a1)}"/>`;
      links.push(`<a href="${esc(p.h)}" data-k="${k}"><title>${esc(p.n)} ${esc(yrs)}</title>${shape}</a>`);
    }
    const style = p.st === 'unk' ? 'font-style="italic" fill="#8A8278"'
      : p.st === 'prob' || p.st === 'mh' ? 'font-style="italic" fill="#2B2620"' : 'fill="#1F1A15"';
    if (g === 0) {
      put(g, `<text x="${C}" y="${C - 8}" text-anchor="middle" font-size="44" font-weight="700" fill="#FFF8EE">${esc(name)}</text>`);
      put(g, `<text x="${C}" y="${C + 46}" text-anchor="middle" font-size="34" fill="#F1E3CF">${esc(yrs)}</text>`);
      continue;
    }
    const am = (a0 + a1) / 2, rm = (r0 + r1) / 2;
    if (g <= 4) {   // text po oblouku
      const rows = [];
      if (g === 3 && root === 1 && lines[k]) rows.push([lines[k].toUpperCase(), 21, 'font-weight="700" letter-spacing="4" fill="#5A4632"']);
      rows.push([name, { 1: 40, 2: 34, 3: 30, 4: 27 }[g], `font-weight="600" ${style}`]);
      if (yrs) rows.push([yrs, { 1: 30, 2: 27, 3: 24, 4: 22 }[g], style]);
      const heights = rows.map(([, s]) => s * 1.25), total = heights.reduce((a, b) => a + b, 0);
      const bottom = am % 360 > 90 && am % 360 < 270;
      let cur = rm + total / 2;
      let placed = rows.map(([t, s, a], i) => { cur -= heights[i]; return [t, s, a, cur + heights[i] * 0.28]; });
      if (bottom) { const rs = placed.map((x) => x[3]).reverse(); placed = placed.map(([t, s, a], i) => [t, s, a, rs[i] + s * 0.55]); }
      placed.forEach(([t, s, a, rr], j) => {
        const id = `fp${k}_${j}`, pad = Math.min(3, (a1 - a0) * 0.04), b0 = a0 + pad, b1 = a1 - pad;
        s = Math.min(s, (rad(b1 - b0) * rr) / (0.56 * Math.max(t.length, 1)));
        const large = +(b1 - b0 > 180);
        const [xa, ya] = pt(rr, bottom ? b1 : b0), [xb, yb] = pt(rr, bottom ? b0 : b1);
        defs.push(`<path id="${id}" d="M${f1(xa)},${f1(ya)} A${f1(rr)},${f1(rr)} 0 ${large} ${+!bottom} ${f1(xb)},${f1(yb)}" fill="none"/>`);
        put(g, `<text font-size="${f1(s)}" ${a}><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(t)}</textPath></text>`);
      });
    } else {   // text po poloměru
      const depth = r1 - r0 - 22, arc = rad(a1 - a0) * rm;
      if (depth / (0.56 * name.length) < MINF[g]) name = name.replace(/\s*\([^)]*\)/g, '').trim() || name;   // krátce bez „(?)“
      let fs = Math.min(fit(name, depth, MAXF[g], MINF[g]), depth / (0.56 * Math.max(name.length, 1)));
      const fy = yrs ? Math.min(fit(yrs, depth, MAXF[g] * 0.85, MINF[g] * 0.9), depth / (0.56 * Math.max(yrs.length, 1))) : 0;
      const two = yrs && arc >= (fs + fy) * 1.15;
      if (!two && times > 1) { name = `${name} ${times}×`; fs = Math.min(fs, depth / (0.56 * name.length)); }
      if (!two) fs = Math.min(fs, arc / 1.25);
      const rot = am % 360 < 180 ? am - 90 : am + 90;
      const [x, y] = pt(rm, am);
      const tf = `transform="translate(${f1(x)},${f1(y)}) rotate(${rot.toFixed(2)})"`;
      if (two) {
        const h = (fs + fy) * 1.08;
        put(g, `<g ${tf}><text y="${f1(-h / 2 + fs * 0.85)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="600" ${style}>${esc(name)}</text>`
          + `<text y="${f1(h / 2 - fy * 0.15)}" text-anchor="middle" font-size="${f1(fy)}" ${style}>${esc(yrs)}</text></g>`);
      } else {
        put(g, `<g ${tf}><text y="${f1(fs * 0.35)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="600" ${style}>${esc(name)}</text></g>`);
      }
    }
  }
  // skupiny textů podle generace; data-f = nejmenší písmo, podle něj se při oddálení texty vypínají
  const body = Object.keys(groups).map(Number).sort((a, b) => a - b)
    .map((g) => `<g class="fan-t" data-f="${MINF[g] ?? 99}">${groups[g].join('')}</g>`).join('');
  const R = RINGS[Math.max(0, ...slots.filter((r) => have.has(r)).map(gen))][1] + 30;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${C - R} ${C - R} ${2 * R} ${2 * R}" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" text-rendering="geometricPrecision" class="fan">`
    + `<defs>${defs.join('')}</defs>${paths.join('')}${body}<g class="fan-links">${links.join('')}</g></svg>`;
}
