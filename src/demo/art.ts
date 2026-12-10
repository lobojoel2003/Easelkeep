/**
 * Generative stand-ins for artwork photos, so the demo and the README
 * screenshots show something lovely without using anyone's real work.
 * Every piece is deterministic for its seed.
 */

export type ArtStyle = 'field' | 'horizon' | 'print' | 'vessel' | 'photo' | 'charcoal';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grain = (id: string, opacity = 0.18, freq = 0.9) => `
  <filter id="${id}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix in="n" type="saturate" values="0"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 ${opacity}"/></feComponentTransfer>
    <feBlend in2="SourceGraphic" mode="multiply"/>
  </filter>`;

function svg(w: number, h: number, defs: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
}

/** Soft-edged colour fields, stacked. */
function field(r: () => number, colors: string[], w: number, h: number): string {
  const [bg, a, b, c] = colors as [string, string, string, string];
  const pad = w * 0.07;
  const split = 0.42 + r() * 0.16;
  const rects = [
    { y: pad, hgt: (h - pad * 3) * split, fill: a },
    { y: pad * 2 + (h - pad * 3) * split, hgt: (h - pad * 3) * (1 - split), fill: b },
  ];
  return svg(
    w,
    h,
    `<filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${w * 0.012}"/></filter>${grain('g', 0.22)}
     <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="${Math.floor(r() * 99)}"/><feDisplacementMap in="SourceGraphic" scale="${w * 0.03}"/></filter>`,
    `<g filter="url(#g)">
      <rect width="${w}" height="${h}" fill="${bg}"/>
      <g filter="url(#soft)"><g filter="url(#rough)">
        ${rects.map((q) => `<rect x="${pad}" y="${q.y}" width="${w - pad * 2}" height="${q.hgt}" rx="${w * 0.02}" fill="${q.fill}" opacity="0.94"/>`).join('')}
        <rect x="${pad * 1.4}" y="${rects[1]!.y + rects[1]!.hgt * (0.55 + r() * 0.2)}" width="${w - pad * 2.8}" height="${h * 0.05}" fill="${c}" opacity="0.55"/>
      </g></g>
    </g>`,
  );
}

function hills(r: () => number, w: number, h: number, base: number, amp: number, n = 3): string {
  const pts: string[] = [];
  const steps = 8;
  const phase = r() * Math.PI * 2;
  for (let i = 0; i <= steps; i++) {
    const x = (w * i) / steps;
    const y = base + Math.sin(phase + (i / steps) * Math.PI * n) * amp + (r() - 0.5) * amp * 0.6;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  // Smooth with quadratic curves through midpoints.
  const coords = pts.map((p) => p.split(',').map(Number) as [number, number]);
  let d = `M0,${h} L${coords[0]![0]},${coords[0]![1]}`;
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]!;
    const [x, y] = coords[i]!;
    d += ` Q${px},${py} ${(px + x) / 2},${(py + y) / 2}`;
  }
  d += ` L${w},${coords.at(-1)![1]} L${w},${h} Z`;
  return d;
}

/** A painted landscape: sky, sun, layered land or sea. */
function horizon(r: () => number, colors: string[], w: number, h: number): string {
  const [sky1, sky2, sun, l1, l2, l3] = colors as string[];
  const sunX = w * (0.25 + r() * 0.5);
  const sunY = h * (0.22 + r() * 0.18);
  return svg(
    w,
    h,
    `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient>
     <radialGradient id="glow"><stop offset="0" stop-color="${sun}" stop-opacity="0.55"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
     <filter id="paint"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" seed="${Math.floor(r() * 99)}"/><feDisplacementMap in="SourceGraphic" scale="${w * 0.018}"/></filter>
     ${grain('g', 0.2)}`,
    `<g filter="url(#g)"><g filter="url(#paint)">
      <rect width="${w}" height="${h}" fill="url(#sky)"/>
      <circle cx="${sunX}" cy="${sunY}" r="${w * 0.32}" fill="url(#glow)"/>
      <circle cx="${sunX}" cy="${sunY}" r="${w * 0.07}" fill="${sun}"/>
      <path d="${hills(r, w, h, h * 0.58, h * 0.05, 2)}" fill="${l1}"/>
      <path d="${hills(r, w, h, h * 0.7, h * 0.04, 3)}" fill="${l2}"/>
      <path d="${hills(r, w, h, h * 0.83, h * 0.03, 2)}" fill="${l3}"/>
    </g></g>`,
  );
}

/** A two-colour relief print: carved arcs and a rising moon. */
function print(r: () => number, colors: string[], w: number, h: number): string {
  const [paper, ink, accent] = colors as [string, string, string];
  const m = w * 0.09;
  const iw = w - m * 2;
  const ih = h - m * 2.4;
  const rows = 7;
  let arcs = '';
  for (let row = 0; row < rows; row++) {
    const y = m + ih * 0.45 + (ih * 0.55 * row) / rows;
    const R = iw / 8;
    for (let i = -1; i <= 8; i++) {
      const cx = m + i * R * 2 + (row % 2 ? R : 0);
      for (let k = 3; k >= 1; k--) {
        arcs += `<circle cx="${cx}" cy="${y + R}" r="${(R * k) / 3}" fill="${k % 2 ? ink : paper}"/>`;
      }
    }
  }
  return svg(
    w,
    h,
    `<clipPath id="plate"><rect x="${m}" y="${m}" width="${iw}" height="${ih}"/></clipPath>
     <filter id="press"><feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves="2" seed="${Math.floor(r() * 99)}"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.4 1.1"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="screen"/></filter>
     ${grain('g', 0.12, 1.2)}`,
    `<g filter="url(#g)">
      <rect width="${w}" height="${h}" fill="${paper}"/>
      <g clip-path="url(#plate)" filter="url(#press)">
        <rect x="${m}" y="${m}" width="${iw}" height="${ih}" fill="${paper}"/>
        <circle cx="${m + iw * (0.3 + r() * 0.4)}" cy="${m + ih * 0.28}" r="${iw * 0.15}" fill="${accent}"/>
        ${arcs}
      </g>
      <text x="${m}" y="${h - m * 0.75}" font-family="Georgia, serif" font-size="${w * 0.022}" fill="${ink}" opacity="0.7">${Math.ceil(r() * 20)}/25</text>
      <text x="${w - m}" y="${h - m * 0.75}" text-anchor="end" font-family="Brush Script MT, cursive" font-style="italic" font-size="${w * 0.032}" fill="${ink}" opacity="0.7">M. Ellison</text>
    </g>`,
  );
}

/** A studio photograph of a ceramic vessel. */
function vessel(r: () => number, colors: string[], w: number, h: number, tall = false): string {
  const [back1, back2, glaze1, glaze2, rimColor] = colors as string[];
  const cx = w / 2;
  const base = h * 0.82;
  const bodyW = w * (tall ? 0.2 : 0.34) * (0.9 + r() * 0.2);
  const neckW = bodyW * (tall ? 0.38 : 0.62);
  const top = h * (tall ? 0.16 : 0.3);
  const belly = top + (base - top) * (tall ? 0.62 : 0.5);
  const footW = bodyW * 0.55;
  const d = `M${cx - neckW},${top}
    C${cx - neckW},${top + (belly - top) * 0.35} ${cx - bodyW * 1.08},${belly - (belly - top) * 0.25} ${cx - bodyW},${belly}
    C${cx - bodyW * 0.92},${belly + (base - belly) * 0.6} ${cx - footW * 1.1},${base - 4} ${cx - footW},${base}
    L${cx + footW},${base}
    C${cx + footW * 1.1},${base - 4} ${cx + bodyW * 0.92},${belly + (base - belly) * 0.6} ${cx + bodyW},${belly}
    C${cx + bodyW * 1.08},${belly - (belly - top) * 0.25} ${cx + neckW},${top + (belly - top) * 0.35} ${cx + neckW},${top} Z`;
  return svg(
    w,
    h,
    `<linearGradient id="bk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${back1}"/><stop offset="0.72" stop-color="${back2}"/><stop offset="1" stop-color="${back1}"/></linearGradient>
     <radialGradient id="gl" cx="0.36" cy="0.38" r="0.75"><stop offset="0" stop-color="${glaze1}"/><stop offset="0.55" stop-color="${glaze2}"/><stop offset="1" stop-color="${rimColor}"/></radialGradient>
     <radialGradient id="sh"><stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
     <linearGradient id="hl" x1="0" y1="0" x2="1" y2="0"><stop offset="0.18" stop-color="#fff" stop-opacity="0"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.42" stop-color="#fff" stop-opacity="0"/></linearGradient>
     <filter id="drip"><feTurbulence type="fractalNoise" baseFrequency="0.015 0.08" numOctaves="2" seed="${Math.floor(r() * 99)}"/><feDisplacementMap in="SourceGraphic" scale="${w * 0.012}"/></filter>
     ${grain('g', 0.12)}`,
    `<g filter="url(#g)">
      <rect width="${w}" height="${h}" fill="url(#bk)"/>
      <ellipse cx="${cx + bodyW * 0.15}" cy="${base + 2}" rx="${bodyW * 1.35}" ry="${h * 0.035}" fill="url(#sh)"/>
      <path d="${d}" fill="url(#gl)" filter="url(#drip)"/>
      <path d="${d}" fill="url(#hl)"/>
      <ellipse cx="${cx}" cy="${top}" rx="${neckW}" ry="${neckW * 0.18}" fill="${rimColor}"/>
      <ellipse cx="${cx}" cy="${top + 1}" rx="${neckW * 0.82}" ry="${neckW * 0.12}" fill="#1b1714" opacity="0.75"/>
    </g>`,
  );
}

/** A misty coastal photograph: receding rows of trees in fog. */
function photo(r: () => number, colors: string[], w: number, h: number): string {
  const [sky, fog, far, mid, near] = colors as string[];
  const ridge = (y: number, size: number, fill: string, opacity: number) => {
    let trees = '';
    let x = -size;
    while (x < w + size) {
      const th = size * (0.6 + r() * 0.9);
      trees += `<path d="M${x},${y} L${x + size * 0.32},${y - th} L${x + size * 0.64},${y} Z"/>`;
      x += size * (0.28 + r() * 0.3);
    }
    return `<g fill="${fill}" opacity="${opacity}">${trees}<rect x="0" y="${y - 1}" width="${w}" height="${h - y + 1}"/></g>`;
  };
  return svg(
    w,
    h,
    `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="${fog}"/></linearGradient>
     <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fog}" stop-opacity="0"/><stop offset="1" stop-color="${fog}" stop-opacity="0.9"/></linearGradient>
     <filter id="blur1"><feGaussianBlur stdDeviation="${w * 0.004}"/></filter>
     ${grain('g', 0.16, 1.4)}`,
    `<g filter="url(#g)">
      <rect width="${w}" height="${h}" fill="url(#s)"/>
      <g filter="url(#blur1)">${ridge(h * 0.56, w * 0.07, far, 0.45)}</g>
      <rect y="${h * 0.42}" width="${w}" height="${h * 0.2}" fill="url(#mist)"/>
      ${ridge(h * 0.7, w * 0.09, mid, 0.75)}
      <rect y="${h * 0.58}" width="${w}" height="${h * 0.18}" fill="url(#mist)" opacity="0.7"/>
      ${ridge(h * 0.9, w * 0.13, near, 1)}
    </g>`,
  );
}

/** A charcoal drawing on paper: gestural strokes. */
function charcoal(r: () => number, colors: string[], w: number, h: number): string {
  const [paper, ink] = colors as [string, string];
  let strokes = '';
  for (let i = 0; i < 26; i++) {
    const x = w * (0.15 + r() * 0.7);
    const y = h * (0.15 + r() * 0.7);
    const dx = (r() - 0.5) * w * 0.5;
    const dy = (r() - 0.5) * h * 0.25;
    strokes += `<path d="M${x},${y} q${dx / 2},${dy - h * 0.1} ${dx},${dy}" stroke="${ink}" stroke-width="${2 + r() * 10}" stroke-linecap="round" fill="none" opacity="${0.25 + r() * 0.6}"/>`;
  }
  return svg(
    w,
    h,
    `<filter id="smudge"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="${Math.floor(r() * 99)}"/><feDisplacementMap in="SourceGraphic" scale="${w * 0.02}"/><feGaussianBlur stdDeviation="1.2"/></filter>
     ${grain('g', 0.22, 1.1)}`,
    `<g filter="url(#g)"><rect width="${w}" height="${h}" fill="${paper}"/><g filter="url(#smudge)">${strokes}</g></g>`,
  );
}

export function artwork(
  style: ArtStyle,
  seed: number,
  colors: string[],
  aspect = 0.8,
  long = 1100,
): string {
  const r = rng(seed);
  const w = aspect >= 1 ? long : Math.round(long * aspect);
  const h = aspect >= 1 ? Math.round(long / aspect) : long;
  switch (style) {
    case 'field':
      return field(r, colors, w, h);
    case 'horizon':
      return horizon(r, colors, w, h);
    case 'print':
      return print(r, colors, w, h);
    case 'vessel':
      return vessel(r, colors, w, h, aspect < 0.7);
    case 'photo':
      return photo(r, colors, w, h);
    case 'charcoal':
      return charcoal(r, colors, w, h);
  }
}
