// Pure design-system importer: reads tokens out of CSS/SCSS/LESS, Tailwind configs,
// design-token JSON (DTCG, Tokens Studio, Style Dictionary, Figma variables),
// JS/TS theme objects and package.json, without executing any project code.

export type ImportedColor = { name: string; group: string; light: { hex: string; opacity: number }; dark?: { hex: string; opacity: number }; source: string; cssVar?: string }
export type ImportedNumber = { name: string; group: 'Spacing' | 'Radius' | 'Size' | 'Border' | 'Breakpoint' | 'Other'; value: number; source: string; cssVar?: string }
export type ImportedFont = { name: string; family: string; source: string; cssVar?: string }
export type ImportedTextStyle = { name: string; fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number | 'Auto'; letterSpacing: number; source: string }
export type ImportedShadowLayer = { x: number; y: number; blur: number; spread: number; hex: string; opacity: number; inset: boolean }
export type ImportedShadow = { name: string; layers: ImportedShadowLayer[]; source: string; cssVar?: string }
export type RepositoryElement = { tag: string; text?: string; label?: string; classes?: string; role?: string; svg?: string; children?: RepositoryElement[] }
export type ScannedComponent = { name: string; path: string; exportName?: string; label?: string; buttonClasses?: string; heading?: string; description?: string; items?: string[]; tree?: RepositoryElement[] }
export type ImportedComponent = ScannedComponent & { kind: string }
export type ImportedDesignSystem = {
  name: string
  sources: string[]
  colors: ImportedColor[]
  numbers: ImportedNumber[]
  fonts: ImportedFont[]
  textStyles: ImportedTextStyle[]
  shadows: ImportedShadow[]
  components: ImportedComponent[]
  warnings: string[]
}
export type SourceFile = { path: string; content: string }

/** Filename / display-name heuristics for UI component kinds. */
export function componentKindFromName(name: string): string {
  const n = name.toLowerCase().replace(/\s+/g, '-')
  if (/button/.test(n)) return 'button'
  if (/input|textfield|textarea|field/.test(n)) return 'input'
  if (/select|dropdown|menu|combobox|popover/.test(n)) return 'dropdown'
  if (/dialog|modal/.test(n)) return 'dialog'
  if (/alert/.test(n)) return 'alert'
  if (/card/.test(n)) return 'card'
  if (/checkbox/.test(n)) return 'checkbox'
  if (/switch|toggle/.test(n)) return 'switch'
  if (/tabs|tab/.test(n)) return 'tabs'
  if (/avatar/.test(n)) return 'avatar'
  if (/badge|tag|chip/.test(n)) return 'badge'
  if (/nav|navbar|header|sidebar/.test(n)) return 'nav'
  if (/toast|sonner|notification/.test(n)) return 'notification'
  if (/radio/.test(n)) return 'radio'
  if (/slider/.test(n)) return 'slider'
  if (/table/.test(n)) return 'table'
  if (/accordion|collapsible/.test(n)) return 'accordion'
  return 'generic'
}

export function attachImportedComponents(
  ds: ImportedDesignSystem,
  components: ScannedComponent[]
): ImportedDesignSystem {
  return {
    ...ds,
    components: components.map((c) => ({ ...c, kind: componentKindFromName(c.name) }))
  }
}

type Rgba = { hex: string; opacity: number }
type Vec3 = [number, number, number]
type NumberGroup = ImportedNumber['group']

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const NAMED: Record<string, string> = {
  black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', cyan: '00FFFF', aqua: '00FFFF',
  magenta: 'FF00FF', fuchsia: 'FF00FF', gray: '808080', grey: '808080', silver: 'C0C0C0', maroon: '800000', olive: '808000', lime: '00FF00',
  navy: '000080', purple: '800080', teal: '008080', orange: 'FFA500', pink: 'FFC0CB', brown: 'A52A2A', gold: 'FFD700', indigo: '4B0082',
  violet: 'EE82EE', coral: 'FF7F50', salmon: 'FA8072', tomato: 'FF6347', crimson: 'DC143C', khaki: 'F0E68C', beige: 'F5F5DC', ivory: 'FFFFF0',
  lavender: 'E6E6FA', turquoise: '40E0D0', tan: 'D2B48C', chocolate: 'D2691E', orchid: 'DA70D6', plum: 'DDA0DD', skyblue: '87CEEB',
  steelblue: '4682B4', royalblue: '4169E1', slategray: '708090', slategrey: '708090', darkgray: 'A9A9A9', darkgrey: 'A9A9A9',
  lightgray: 'D3D3D3', lightgrey: 'D3D3D3', dimgray: '696969', dimgrey: '696969', whitesmoke: 'F5F5F5', gainsboro: 'DCDCDC',
  rebeccapurple: '663399', darkblue: '00008B', darkred: '8B0000', darkgreen: '006400', lightblue: 'ADD8E6', lightgreen: '90EE90',
  hotpink: 'FF69B4', deeppink: 'FF1493', firebrick: 'B22222', forestgreen: '228B22', seagreen: '2E8B57', midnightblue: '191970',
  aliceblue: 'F0F8FF', ghostwhite: 'F8F8FF', snow: 'FFFAFA', mintcream: 'F5FFFA', honeydew: 'F0FFF0', linen: 'FAF0E6', orangered: 'FF4500',
  dodgerblue: '1E90FF', deepskyblue: '00BFFF', limegreen: '32CD32', goldenrod: 'DAA520', sienna: 'A0522D', peru: 'CD853F', wheat: 'F5DEB3',
}

const round = (n: number, d = 2) => { const f = 10 ** d; return Math.round(n * f) / f }
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)
const byte = (n: number) => Math.round(clamp01(n) * 255).toString(16).padStart(2, '0')
function out(r: number, g: number, b: number, a = 1): Rgba {
  return { hex: ('#' + byte(r) + byte(g) + byte(b)).toUpperCase(), opacity: round(clamp01(a), 3) }
}

const NUM_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i
function num(tok: string | undefined): { v: number; u: string } | null {
  if (tok === undefined) return null
  const t = tok.trim()
  if (/^none$/i.test(t)) return { v: 0, u: '' }
  const m = NUM_RE.exec(t)
  return m ? { v: parseFloat(m[1]), u: m[2].toLowerCase() } : null
}
function hueOf(tok: string | undefined): number | null {
  const n = num(tok)
  if (!n) return null
  switch (n.u) {
    case '': case 'deg': return n.v
    case 'turn': return n.v * 360
    case 'rad': return (n.v * 180) / Math.PI
    case 'grad': return n.v * 0.9
    default: return null
  }
}
/** Number or percentage; percentages are mapped onto `scale`. */
function pct(tok: string | undefined, scale: number): number | null {
  const n = num(tok)
  if (!n) return null
  if (n.u === '%') return (n.v / 100) * scale
  return n.u === '' ? n.v : null
}
function alphaOf(tok: string | undefined): number | null {
  if (tok === undefined || tok.trim() === '') return 1
  const n = num(tok)
  if (!n || (n.u !== '' && n.u !== '%')) return null
  return clamp01(n.u === '%' ? n.v / 100 : n.v)
}
function colorArgs(inner: string, channels = 3): { c: string[]; a?: string } {
  let main = inner.trim()
  let alpha: string | undefined
  const slash = main.indexOf('/')
  if (slash >= 0) { alpha = main.slice(slash + 1).trim(); main = main.slice(0, slash) }
  const c = main.split(/[\s,]+/).filter(Boolean)
  if (alpha === undefined && c.length === channels + 1) alpha = c.pop()
  return { c, a: alpha }
}

function mul(m: number[], v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
}
const OKLAB_TO_LMS = [1, 0.3963377774, 0.2158037573, 1, -0.1055613458, -0.0638541728, 1, -0.0894841775, -1.291485548]
const LMS_TO_LRGB = [4.0767416621, -3.3077115913, 0.2309699292, -1.2684380046, 2.6097574011, -0.3413193965, -0.0041960863, -0.7034186147, 1.707614701]
const XYZ_TO_LMS = [0.819022437996703, 0.3619062600528904, -0.1288737815209879, 0.0329836539323885, 0.9292868615863434, 0.0361446663506424, 0.0481771893596242, 0.2642395317527308, 0.6335478284694309]
const LMS_TO_OKLAB = [0.210454268309314, 0.7936177747023054, -0.0040720430116193, 1.9779985324311684, -2.4285922420485799, 0.450593709617411, 0.0259040424655478, 0.7827717124575296, -0.8086757660925994]
const D50_TO_D65 = [0.9554734527042182, -0.023098536874261423, 0.0632593086610217, -0.028369706963208136, 1.0099954580058226, 0.021041398966943008, 0.012314001688319899, -0.020507696433477912, 1.3303659366080753]
const P3_TO_XYZ = [0.4865709486482162, 0.26566769316909306, 0.1982172852343625, 0.2289745640697488, 0.6917385218365064, 0.079286914093745, 0, 0.04511338185890264, 1.043944368900976]
const SRGB_TO_XYZ = [0.41239079926595934, 0.357584339383878, 0.1804807884018343, 0.21263900587151027, 0.715168678767756, 0.07219231536073371, 0.01933081871559182, 0.11919477979462598, 0.9505321522496607]

const encode = (c: number) => { const x = Math.abs(c); const v = x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; return c < 0 ? -v : v }
const decode = (c: number) => { const x = Math.abs(c); const v = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); return c < 0 ? -v : v }

function oklabToSrgbUnclipped(L: number, a: number, b: number): Vec3 {
  const lms = mul(OKLAB_TO_LMS, [L, a, b])
  const lin = mul(LMS_TO_LRGB, [lms[0] ** 3, lms[1] ** 3, lms[2] ** 3])
  return [encode(lin[0]), encode(lin[1]), encode(lin[2])]
}
/** OKLCH -> gamma-encoded sRGB with CSS-style gamut mapping (reduce chroma at constant L/H, then clip). */
function oklchToSrgb(L: number, C: number, H: number): Vec3 {
  if (L >= 1) return [1, 1, 1]
  if (L <= 0) return [0, 0, 0]
  const h = (H * Math.PI) / 180, cos = Math.cos(h), sin = Math.sin(h)
  const at = (c: number) => oklabToSrgbUnclipped(L, c * cos, c * sin)
  const inGamut = (v: Vec3) => v.every(x => x >= -0.0005 && x <= 1.0005)
  const chroma = Math.max(0, C)
  let rgb = at(chroma)
  if (!inGamut(rgb)) {
    let lo = 0, hi = chroma
    for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (inGamut(at(mid))) lo = mid; else hi = mid }
    rgb = at(lo)
  }
  return [clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])]
}
function xyzToSrgb(xyz: Vec3): Vec3 {
  const lms = mul(XYZ_TO_LMS, xyz).map(Math.cbrt) as Vec3
  const [L, a, b] = mul(LMS_TO_OKLAB, lms)
  return oklchToSrgb(L, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI)
}
function labToSrgb(L: number, a: number, b: number): Vec3 {
  const k = 24389 / 27, e = 216 / 24389
  const f1 = (L + 16) / 116, f0 = a / 500 + f1, f2 = f1 - b / 200
  const x = f0 ** 3 > e ? f0 ** 3 : (116 * f0 - 16) / k
  const y = L > k * e ? ((L + 16) / 116) ** 3 : L / k
  const z = f2 ** 3 > e ? f2 ** 3 : (116 * f2 - 16) / k
  const d50: Vec3 = [x * 0.3457 / 0.3585, y, z * (1 - 0.3457 - 0.3585) / 0.3585]
  return xyzToSrgb(mul(D50_TO_D65, d50))
}
function hslToRgb(h: number, s: number, l: number): Vec3 {
  h = ((h % 360) + 360) % 360
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}

function parseColorFunction(fn: string, inner: string): Rgba | null {
  if (/var\(|calc\(/i.test(inner)) return null
  if (fn === 'color') {
    const { c, a } = colorArgs(inner, 4)
    const alpha = alphaOf(a)
    if (alpha === null || c.length !== 4) return null
    const v = c.slice(1).map(t => pct(t, 1))
    if (v.some(x => x === null)) return null
    const [r, g, b] = v as number[]
    switch (c[0].toLowerCase()) {
      case 'srgb': return out(r, g, b, alpha)
      case 'srgb-linear': return out(encode(r), encode(g), encode(b), alpha)
      case 'display-p3': return out(...xyzToSrgb(mul(P3_TO_XYZ, [decode(r), decode(g), decode(b)])), alpha)
      case 'xyz': case 'xyz-d65': return out(...xyzToSrgb([r, g, b]), alpha)
      case 'xyz-d50': return out(...xyzToSrgb(mul(D50_TO_D65, [r, g, b])), alpha)
      default: return null
    }
  }
  const { c, a } = colorArgs(inner)
  const alpha = alphaOf(a)
  if (alpha === null || c.length !== 3) return null
  switch (fn) {
    case 'rgb': case 'rgba': {
      const v = c.map(t => pct(t, 255))
      if (v.some(x => x === null)) return null
      return out((v[0] as number) / 255, (v[1] as number) / 255, (v[2] as number) / 255, alpha)
    }
    case 'hsl': case 'hsla': {
      const h = hueOf(c[0]), s = num(c[1]), l = num(c[2])
      if (h === null || !s || !l) return null
      return out(...hslToRgb(h, clamp01(s.v / 100), clamp01(l.v / 100)), alpha)
    }
    case 'hwb': {
      const h = hueOf(c[0]), w0 = num(c[1]), b0 = num(c[2])
      if (h === null || !w0 || !b0) return null
      let w = clamp01(w0.v / 100), bl = clamp01(b0.v / 100)
      if (w + bl >= 1) { const g = w / (w + bl); return out(g, g, g, alpha) }
      const rgb = hslToRgb(h, 1, 0.5).map(x => x * (1 - w - bl) + w) as Vec3
      return out(...rgb, alpha)
    }
    case 'oklch': {
      const L = num(c[0]), C = num(c[1]), H = hueOf(c[2])
      if (!L || !C || H === null) return null
      const l = L.u === '%' ? L.v / 100 : L.v > 1 ? L.v / 100 : L.v
      return out(...oklchToSrgb(l, C.u === '%' ? (C.v / 100) * 0.4 : C.v, H), alpha)
    }
    case 'oklab': {
      const L = num(c[0]), A = pct(c[1], 0.4), B = pct(c[2], 0.4)
      if (!L || A === null || B === null) return null
      const l = L.u === '%' ? L.v / 100 : L.v > 1 ? L.v / 100 : L.v
      return out(...oklchToSrgb(l, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI), alpha)
    }
    case 'lab': {
      const L = pct(c[0], 100), A = pct(c[1], 125), B = pct(c[2], 125)
      if (L === null || A === null || B === null) return null
      return out(...labToSrgb(L, A, B), alpha)
    }
    case 'lch': {
      const L = pct(c[0], 100), C = pct(c[1], 150), H = hueOf(c[2])
      if (L === null || C === null || H === null) return null
      const h = (H * Math.PI) / 180
      return out(...labToSrgb(L, C * Math.cos(h), C * Math.sin(h)), alpha)
    }
    default: return null
  }
}

const N = String.raw`(?:\d+\.?\d*|\.\d+)`
const BARE_HSL_RE = new RegExp(String.raw`^[+-]?${N}(?:deg)?(?:\s*,\s*|\s+)${N}%(?:\s*,\s*|\s+)${N}%(?:\s*\/\s*${N}%?)?$`)

/** Parses any CSS color (hex, rgb, hsl, hwb, oklch, oklab, lab, lch, color(), named, bare shadcn HSL triple) to `#RRGGBB` + opacity. */
export function parseColor(input: string): { hex: string; opacity: number } | null {
  if (typeof input !== 'string') return null
  const s = input.trim().replace(/\s*!important$/i, '')
  if (!s) return null
  const lower = s.toLowerCase()
  if (lower === 'transparent') return { hex: '#000000', opacity: 0 }
  if (NAMED[lower]) return { hex: '#' + NAMED[lower], opacity: 1 }
  if (s[0] === '#') {
    const h = s.slice(1)
    if (!/^[0-9a-f]+$/i.test(h)) return null
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a = 'f'] = h.split('')
      return { hex: ('#' + r + r + g + g + b + b).toUpperCase(), opacity: round(parseInt(a + a, 16) / 255, 3) }
    }
    if (h.length === 6 || h.length === 8) return { hex: '#' + h.slice(0, 6).toUpperCase(), opacity: h.length === 8 ? round(parseInt(h.slice(6), 16) / 255, 3) : 1 }
    return null
  }
  const fm = /^([a-z][a-z0-9-]*)\(([\s\S]*)\)$/i.exec(s)
  if (fm) return parseColorFunction(fm[1].toLowerCase(), fm[2])
  if (BARE_HSL_RE.test(s)) return parseColorFunction('hsl', s)
  return null
}

const sameColor = (a: Rgba, b: Rgba) => a.hex === b.hex && Math.abs(a.opacity - b.opacity) < 0.002

// ---------------------------------------------------------------------------
// Lengths (calc/min/max/clamp aware, px output)
// ---------------------------------------------------------------------------

type LenVal = { n: number; dim: boolean }
const ROOT_PX = 16

function evalLength(src: string, em = ROOT_PX): LenVal | null {
  const toks = src.trim().match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[a-z%]*|[a-z-]+\(|[()+\-*/,]|[^\s()+\-*/,]+/gi)
  if (!toks) return null
  let i = 0
  const peek = () => toks[i]
  const factor = (): LenVal | null => {
    const t = toks[i++]
    if (t === undefined) return null
    if (t === '-') { const f = factor(); return f && { n: -f.n, dim: f.dim } }
    if (t === '+') return factor()
    if (t === '(') { const e = expr(); return toks[i++] === ')' ? e : null }
    if (/^[a-z-]+\($/i.test(t)) {
      const fn = t.slice(0, -1).toLowerCase()
      const args: (LenVal | null)[] = []
      for (;;) {
        const start = i
        let v = expr()
        if (v === null || (peek() !== ',' && peek() !== ')')) {
          v = null; i = start
          let d = 0
          while (i < toks.length) { const x = toks[i]; if (d === 0 && (x === ',' || x === ')')) break; if (x === '(' || x.endsWith('(')) d++; else if (x === ')') d--; i++ }
        }
        args.push(v)
        const sep = toks[i++]
        if (sep === ')') break
        if (sep !== ',') return null
      }
      const ok = args.filter((a): a is LenVal => a !== null)
      if (fn === 'calc') return args[0] ?? null
      if (fn === 'min') return ok.length ? ok.reduce((a, b) => (b.n < a.n ? b : a)) : null
      if (fn === 'max') return ok.length ? ok.reduce((a, b) => (b.n > a.n ? b : a)) : null
      if (fn === 'clamp') return args[2] ?? args[1] ?? args[0] ?? null
      return null
    }
    const m = /^((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/i.exec(t)
    if (!m) return null
    const v = parseFloat(m[1])
    switch (m[2].toLowerCase()) {
      case '': return { n: v, dim: false }
      case 'px': return { n: v, dim: true }
      case 'rem': return { n: v * ROOT_PX, dim: true }
      case 'em': return { n: v * em, dim: true }
      case 'pt': return { n: (v * 4) / 3, dim: true }
      case 'ch': case 'ex': return { n: v * em * 0.5, dim: true }
      default: return null
    }
  }
  const term = (): LenVal | null => {
    let l = factor()
    while (l && (peek() === '*' || peek() === '/')) {
      const op = toks[i++], r = factor()
      if (!r) return null
      if (op === '*') { if (l.dim && r.dim) return null; l = { n: l.n * r.n, dim: l.dim || r.dim } }
      else { if (r.n === 0 || (r.dim && !l.dim)) return null; l = { n: l.n / r.n, dim: l.dim && !r.dim } }
    }
    return l
  }
  const expr = (): LenVal | null => {
    let l = term()
    while (l && (peek() === '+' || peek() === '-')) {
      const op = toks[i++], r = term()
      if (!r) return null
      if (l.dim !== r.dim && l.n !== 0 && r.n !== 0) return null
      l = { n: op === '+' ? l.n + r.n : l.n - r.n, dim: l.dim || r.dim }
    }
    return l
  }
  const r = expr()
  return r && i === toks.length ? r : null
}

/** px from a number, CSS length string or `{ value, unit }` token. Unitless numbers pass through. */
function lengthPx(v: unknown, em = ROOT_PX): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? round(v) : null
  if (v && typeof v === 'object' && 'value' in v) {
    const o = v as { value: unknown; unit?: unknown }
    return lengthPx(typeof o.value === 'number' ? `${o.value}${typeof o.unit === 'string' ? o.unit : 'px'}` : o.value, em)
  }
  if (typeof v !== 'string') return null
  const r = evalLength(v, em)
  return r ? round(r.n) : null
}
/** Like lengthPx but requires a real dimension (or 0). */
function dimensionPx(v: string): number | null {
  const r = evalLength(v)
  return r && (r.dim || r.n === 0) ? round(r.n) : null
}
function lineHeightPx(raw: unknown, size: number): number | 'Auto' | null {
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw === 'number') return round(raw <= 4 ? size * raw : raw)
  if (typeof raw === 'object') return lineHeightPx((raw as { value?: unknown }).value ?? null, size)
  const s = String(raw).trim()
  if (/^(auto|normal)$/i.test(s)) return 'Auto'
  const p = /^(-?[\d.]+)%$/.exec(s)
  if (p) return round((size * parseFloat(p[1])) / 100)
  const r = evalLength(s, size)
  if (!r) return null
  return round(r.dim ? r.n : r.n <= 4 ? size * r.n : r.n)
}
function letterSpacingPx(raw: unknown, size: number): number | null {
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw === 'number') return round(raw)
  if (typeof raw === 'object') return letterSpacingPx((raw as { value?: unknown }).value ?? null, size)
  const s = String(raw).trim()
  if (/^normal$/i.test(s)) return 0
  const p = /^(-?[\d.]+)%$/.exec(s)
  if (p) return round((size * parseFloat(p[1])) / 100)
  const r = evalLength(s, size)
  return r ? round(r.n) : null
}
const WEIGHTS: Record<string, number> = {
  thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, regular: 400, normal: 400, book: 400, roman: 400,
  medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900,
}
function weightOf(raw: unknown, named?: Map<string, number>): number | null {
  if (typeof raw === 'number') return raw
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (/^\d{3}$/.test(s)) return parseInt(s, 10)
  const key = s.toLowerCase().replace(/italic/g, '').replace(/[\s_-]/g, '')
  return WEIGHTS[key] ?? named?.get(s) ?? named?.get(key) ?? null
}

// ---------------------------------------------------------------------------
// Shadows and font families
// ---------------------------------------------------------------------------

/** Splits on `sep` (',' or whitespace) at paren depth 0, outside quotes. */
function splitTop(s: string, sep: ',' | ' '): string[] {
  const parts: string[] = []
  let depth = 0, quote = '', cur = ''
  for (const ch of s) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue }
    if (ch === '(') depth++
    else if (ch === ')') depth--
    const isSep = sep === ',' ? ch === ',' : /\s/.test(ch)
    if (isSep && depth === 0) { if (cur.trim()) parts.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

function parseBoxShadow(value: string): ImportedShadowLayer[] | null {
  const v = value.trim()
  if (!v || /^none$/i.test(v)) return null
  const layers: ImportedShadowLayer[] = []
  for (const part of splitTop(v, ',')) {
    let inset = false, color: Rgba | null = null
    const lens: number[] = []
    for (const t of splitTop(part, ' ')) {
      if (/^inset$/i.test(t)) { inset = true; continue }
      const L = dimensionPx(t)
      if (L !== null) { lens.push(L); continue }
      const c = parseColor(t)
      if (c && !color) { color = c; continue }
      return null
    }
    if (lens.length < 2 || lens.length > 4) return null
    layers.push({ x: lens[0], y: lens[1], blur: lens[2] ?? 0, spread: lens[3] ?? 0, hex: color?.hex ?? '#000000', opacity: color?.opacity ?? 1, inset })
  }
  return layers.length ? layers : null
}

const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'blinkmacsystemfont', 'emoji', 'math', 'fangsong'])
const ACRONYMS: Record<string, string> = { ibm: 'IBM', jetbrains: 'JetBrains', dm: 'DM', pt: 'PT', eb: 'EB', ui: 'UI', sf: 'SF', im: 'IM' }
function titleCase(slug: string): string {
  return slug.split(/[-_\s]+/).filter(Boolean).map(w => ACRONYMS[w.toLowerCase()] ?? w[0].toUpperCase() + w.slice(1)).join(' ')
}
/** `--font-geist-sans` -> `Geist`, `--font-geist-mono` -> `Geist Mono` (next/font style variables). */
function familyFromVarName(name: string): string {
  return titleCase(name.replace(/^--/, '').replace(/^font-(family-)?/, '').replace(/-(sans|variable|var)$/, ''))
}
function isFontStack(value: string): boolean {
  if (/^\s*["'][A-Za-z][^"']*["']/.test(value)) return true
  return splitTop(value, ',').some(p => GENERIC_FAMILIES.has(p.replace(/["']/g, '').trim().toLowerCase()))
}
function primaryFamily(value: string): string | null {
  const items = splitTop(value, ',')
  const first = items[0]
  if (!first) return null
  const vm = /^var\(\s*(--[\w-]+)/.exec(first)
  if (vm) return familyFromVarName(vm[1])
  const name = first.replace(/^["']|["']$/g, '').trim()
  if (!name || /[(){}]/.test(name)) return null
  const lower = name.toLowerCase()
  if (lower === 'ui-monospace' || lower === 'monospace') return 'monospace'
  if (lower === 'ui-serif' || lower === 'serif') return 'serif'
  if (GENERIC_FAMILIES.has(lower)) return 'system-ui'
  return name
}

// ---------------------------------------------------------------------------
// Naming helpers
// ---------------------------------------------------------------------------

function colorNameFromVar(varName: string): { group: string; name: string } {
  const s = varName.replace(/^(--|\$|@)/, '').replace(/^(colors?|colours?|clr)-/i, '')
  const m = /^(.+?)-(\d{2,3}|DEFAULT|default)$/.exec(s)
  if (m) return { group: m[1], name: /^default$/i.test(m[2]) ? m[1] : m[2] }
  return { group: 'Semantic', name: s }
}
function colorNameFromPath(segs: string[]): { group: string; name: string } {
  let s = segs.filter(Boolean)
  if (s.length > 1 && /^(colou?rs?|palette|colou?r-?palette|base-?colou?rs?)$/i.test(s[0])) s = s.slice(1)
  let hadDefault = false
  if (s.length > 1 && /^default$/i.test(s[s.length - 1])) { s = s.slice(0, -1); hadDefault = true }
  if (s.length === 1) return { group: hadDefault ? s[0] : 'Colors', name: s[0] }
  return { group: s.slice(0, -1).join('/'), name: s[s.length - 1] }
}
const CATEGORY_RE = /^(spacing|space|spacers?|sizes?|sizing|radius|radii|border-?radius|rounded|border-?width|borders?|breakpoints?|screens|dimensions?|numbers?|font-?sizes?|typography|containers?|shadows?|box-?shadows?|elevations?|fonts?|font-?famil(?:y|ies)|famil(?:y|ies)|text-?styles?)$/i
function nameFromPath(segs: string[], joiner = '-'): string {
  let s = segs.filter(Boolean)
  for (let i = 0; i < 2 && s.length > 1 && CATEGORY_RE.test(s[0]); i++) s = s.slice(1)
  const kept = s.filter(x => !/^default$/i.test(x))
  return kept.join(joiner) || (s.length ? 'default' : segs[segs.length - 1] ?? 'default')
}
function numberGroupFor(text: string, type = ''): NumberGroup {
  const t = (text + ' ' + type).toLowerCase()
  if (/radius|radii|rounded|corner/.test(t)) return 'Radius'
  if (/border-?width|borderwidth|stroke/.test(t)) return 'Border'
  if (/breakpoint|screen|viewport|media/.test(t)) return 'Breakpoint'
  if (/spac|gap|gutter|padding|margin|inset/.test(t)) return 'Spacing'
  if (/size|sizing|width|height|container|icon|avatar/.test(t)) return 'Size'
  return 'Other'
}

// ---------------------------------------------------------------------------
// Collector
// ---------------------------------------------------------------------------

type FontSizeTok = { key: string; size: number; lineHeight?: number | 'Auto'; letterSpacing?: number; fontWeight?: number; family?: string; source: string }
type VarDef = { value: string; source: string }

class Ctx {
  colors = new Map<string, ImportedColor>()
  numbers = new Map<string, ImportedNumber>()
  fonts = new Map<string, ImportedFont>()
  textStyles = new Map<string, ImportedTextStyle>()
  shadows = new Map<string, ImportedShadow>()
  fontSizes = new Map<string, FontSizeTok>()
  companions = new Map<string, { lineHeight?: string; letterSpacing?: string; fontWeight?: string }>()
  weights = new Map<string, number>()
  pendingDark = new Map<string, { dark: Rgba; source: string; group: string; name: string }>()
  warnings: string[] = []
  sources = new Set<string>()
  light = new Map<string, VarDef>()
  dark = new Map<string, VarDef>()
  sassVars = new Map<string, VarDef>()
  fnUsage = new Map<string, string>()
  colorVars = new Set<string>()
  private warned = new Set<string>()

  warn(msg: string) {
    if (this.warned.has(msg) || this.warnings.length >= 100) return
    this.warned.add(msg)
    this.warnings.push(msg)
  }
  addColor(c: ImportedColor) {
    const key = c.group + '/' + c.name
    const prev = this.colors.get(key)
    if (prev && !c.dark && prev.dark && sameColor(prev.light, c.light)) c = { ...c, dark: prev.dark }
    if (prev && !c.cssVar && prev.cssVar) c = { ...c, cssVar: prev.cssVar }
    this.colors.set(key, c)
    if (c.cssVar?.startsWith('--')) this.colorVars.add(c.cssVar.slice(2))
    this.sources.add(c.source)
  }
  addNumber(n: ImportedNumber) { this.numbers.set(n.group + '/' + n.name, n); this.sources.add(n.source) }
  addFont(f: ImportedFont) { this.fonts.set(f.name, f); this.sources.add(f.source) }
  addShadow(s: ImportedShadow) { this.shadows.set(s.name, s); this.sources.add(s.source) }
  addTextStyle(t: ImportedTextStyle) { this.textStyles.set(t.name, t); this.sources.add(t.source) }
  addFontSize(t: FontSizeTok) { this.fontSizes.set(t.key, { ...this.fontSizes.get(t.key), ...t }); this.sources.add(t.source) }

  /** Resolves `var(--x, fallback)`, SCSS `$x`, LESS `@x` and `#{}` interpolation. */
  resolve(value: string, dark: boolean, seen: Set<string> = new Set()): string {
    let v = value.replace(/#\{([^}]*)\}/g, '$1').replace(/\s*!(important|default|global)\b/gi, '')
    v = replaceVarRefs(v, (name, fallback) => {
      const def = (dark ? this.dark.get(name) : undefined) ?? this.light.get(name)
      if (def && !seen.has(name)) return this.resolve(def.value, dark, new Set([...seen, name]))
      if (fallback !== undefined) return this.resolve(fallback, dark, seen)
      return null
    })
    if (/[$@]/.test(v)) {
      v = v.replace(/(^|[^\w-])([$@])([\w-]+)/g, (m, pre: string, sigil: string, n: string) => {
        const key = sigil + n
        const def = this.sassVars.get(key)
        if (!def || seen.has(key)) return m
        return pre + this.resolve(def.value, dark, new Set([...seen, key]))
      })
    }
    return v.trim()
  }
  /** Color from a resolved value; bare channel triples use the function the var is wrapped in elsewhere. */
  colorOf(value: string, varName?: string): Rgba | null {
    const v = value.replace(/\s*\/\s*<alpha-value>/g, '').replace(/<alpha-value>/g, '1').trim()
    const direct = parseColor(v)
    if (direct) return direct
    if (varName && !/[()]/.test(v) && /^[\d.\s%,/a-z-]+$/i.test(v)) {
      const fn = this.fnUsage.get(varName.replace(/^--/, ''))
      if (fn) return parseColor(`${fn}(${v})`)
    }
    return null
  }
}

function replaceVarRefs(v: string, fn: (name: string, fallback: string | undefined) => string | null): string {
  let outStr = '', i = 0
  for (;;) {
    const idx = v.toLowerCase().indexOf('var(', i)
    if (idx < 0) return outStr + v.slice(i)
    let d = 0, j = idx + 3
    for (; j < v.length; j++) { if (v[j] === '(') d++; else if (v[j] === ')') { d--; if (d === 0) break } }
    if (j >= v.length) return outStr + v.slice(i)
    const inner = v.slice(idx + 4, j)
    const parts = splitTop(inner, ',')
    const comma = inner.indexOf(',')
    const name = (parts[0] ?? '').trim().replace(/^--/, '')
    const fallback = comma >= 0 ? inner.slice(comma + 1).trim() : undefined
    const rep = fn(name, fallback)
    outStr += v.slice(i, idx) + (rep ?? v.slice(idx, j + 1))
    i = j + 1
  }
}

// ---------------------------------------------------------------------------
// CSS / SCSS / LESS
// ---------------------------------------------------------------------------

function stripComments(src: string, lineComments: boolean): string {
  let out2 = '', quote = ''
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quote) { out2 += ch; if (ch === '\\') { out2 += src[++i] ?? '' } else if (ch === quote || ch === '\n') quote = ''; continue }
    if (ch === '"' || ch === "'") { quote = ch; out2 += ch; continue }
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 1; continue }
    if (lineComments && ch === '/' && src[i + 1] === '/' && !/[:(]/.test(src[i - 1] ?? '')) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e - 1; continue }
    out2 += ch
  }
  return out2
}

function classifySelectorList(prelude: string): 'root' | 'light' | 'dark' | null {
  const results = splitTop(prelude, ',').map(raw => {
    const s = raw.trim().replace(/^&/, '').replace(/:not\([^)]*\)/g, '').trim()
    if (!s) return 'root' as const
    if (/^(:root|html|:host|body|\*)$/i.test(s)) return 'root' as const
    if (/[\s>+~]/.test(s.replace(/\[[^\]]*\]|\([^)]*\)/g, ''))) return null
    if (/dark/i.test(s)) return 'dark' as const
    if (/light/i.test(s)) return 'light' as const
    return null
  })
  if (results.some(r => r === 'root' || r === 'light')) return 'root'
  if (results.some(r => r === 'dark')) return 'dark'
  return null
}
/** null = not a design-token scope; otherwise whether the scope is dark. */
function scopeOf(stack: string[]): { dark: boolean } | null {
  let dark = false
  for (const p of stack) {
    if (p.startsWith('@')) {
      const kw = (/^@([\w-]+)/.exec(p)?.[1] ?? '').toLowerCase()
      if (kw === 'media') {
        if (/prefers-color-scheme\s*:\s*dark/i.test(p)) { dark = true; continue }
        if (/prefers-color-scheme\s*:\s*light/i.test(p)) continue
        return null
      }
      if (kw === 'layer' || kw === 'supports' || kw === 'theme') continue
      return null
    }
    const sel = classifySelectorList(p)
    if (!sel) return null
    if (sel === 'dark') dark = true
  }
  return { dark }
}

type ElementDecl = { el: string; prop: string; value: string; source: string }

function parseStylesheet(ctx: Ctx, file: SourceFile, kind: 'css' | 'scss' | 'less', elementDecls: ElementDecl[]) {
  const src = stripComments(file.content, kind !== 'css')
  for (const m of src.matchAll(/fonts\.googleapis\.com\/css2?\?([^'")\s;]+)/g)) {
    for (const fam of m[1].split('&').filter(p => p.startsWith('family='))) {
      const family = decodeURIComponent(fam.slice(7).split(':')[0].replace(/\+/g, ' ')).trim()
      if (family) ctx.addFont({ name: family, family, source: file.path })
    }
  }
  const stack: string[] = []
  const altThemes = new Set<string>()
  let buf = '', quote = '', depth = 0
  const decl = (text: string) => {
    const t = text.trim()
    if (!t) return
    const colon = t.indexOf(':')
    if (t.startsWith('--') && colon > 0) {
      const name = t.slice(2, colon).trim(), value = t.slice(colon + 1).trim()
      const scope = scopeOf(stack)
      if (!scope) {
        const last = stack[stack.length - 1] ?? ''
        if (/\[data-[\w-]+=|\.theme-/.test(last)) altThemes.add(last)
        return
      }
      ;(scope.dark ? ctx.dark : ctx.light).set(name, { value, source: file.path })
      return
    }
    if (stack.length === 0) {
      const sm = kind === 'scss' ? /^\$([\w-]+)\s*:\s*([\s\S]+)$/.exec(t) : kind === 'less' ? /^@([\w-]+)\s*:\s*([\s\S]+)$/.exec(t) : null
      if (sm) ctx.sassVars.set((kind === 'scss' ? '$' : '@') + sm[1], { value: sm[2].trim(), source: file.path })
      return
    }
    const top = stack[stack.length - 1]
    if (colon < 0) return
    const prop = t.slice(0, colon).trim().toLowerCase(), value = t.slice(colon + 1).trim()
    if (/^@font-face$/i.test(top) && prop === 'font-family') {
      const family = value.replace(/["']/g, '').trim()
      if (family && !/[$@(]/.test(family)) ctx.addFont({ name: family, family, source: file.path })
      return
    }
    if (stack.length > 2 || (stack.length === 2 && !/^@layer/i.test(stack[0]))) return
    for (const sel of splitTop(top, ',')) {
      const el = sel.trim().toLowerCase()
      if (/^(h[1-6]|body|html|:root)$/.test(el)) elementDecls.push({ el: el === ':root' ? 'html' : el, prop, value, source: file.path })
    }
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quote) { buf += ch; if (ch === '\\') buf += src[++i] ?? ''; else if (ch === quote) quote = ''; continue }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue }
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (depth > 0) { buf += ch; continue }
    if (ch === '{') {
      if (buf.endsWith('#')) {
        let d = 1, j = i + 1
        for (; j < src.length && d > 0; j++) { if (src[j] === '{') d++; else if (src[j] === '}') d-- }
        buf += src.slice(i, j); i = j - 1; continue
      }
      stack.push(buf.trim().replace(/\s+/g, ' ')); buf = ''; continue
    }
    if (ch === '}') { decl(buf); buf = ''; stack.pop(); continue }
    if (ch === ';') { decl(buf); buf = ''; continue }
    buf += ch
  }
  decl(buf)
  for (const t of altThemes) ctx.warn(`${file.path}: skipped variables in alternate theme scope "${t}" (only light/dark are imported)`)
}

/** Indented `.sass` syntax: top-level `$var: value` and custom properties. */
function parseSassIndented(ctx: Ctx, file: SourceFile) {
  for (const line of stripComments(file.content, true).split(/\r?\n/)) {
    const m = /^\$([\w-]+)\s*:\s*(.+?)\s*;?$/.exec(line)
    if (m) { ctx.sassVars.set('$' + m[1], { value: m[2], source: file.path }); continue }
    const v = /^\s*--([\w-]+)\s*:\s*(.+?)\s*;?$/.exec(line)
    if (v) ctx.light.set(v[1], { value: v[2], source: file.path })
  }
}

const SKIP_VAR_RE = /^(tw-|animate|animation|ease|transition|duration|delay|z-?index|z-|perspective|aspect|blur|backdrop|opacity|default-|tracking|leading|line-height|letter-spacing|ring-offset-width|ring-width|cursor|scroll|content-)/

/** Classifies a resolved named variable (CSS custom property or SCSS/LESS var). */
function classifyVar(ctx: Ctx, rawName: string, value: string, darkValue: string | undefined, source: string, cssVar: string) {
  const name = rawName.replace(/^(--|\$|@)/, '')
  const lname = name.toLowerCase()
  if (!value || /^(initial|inherit|unset|revert|none)$/i.test(value)) return
  let m = /^(?:text|font-size|fs)-(.+?)--(line-height|letter-spacing|font-weight)$/.exec(lname)
  if (m) {
    const key = m[2] === 'line-height' ? 'lineHeight' : m[2] === 'letter-spacing' ? 'letterSpacing' : 'fontWeight'
    ctx.companions.set(m[1], { ...ctx.companions.get(m[1]), [key]: value })
    return
  }
  if (lname.includes('--') || SKIP_VAR_RE.test(lname)) return
  const isFontName = /^(font|ff|typeface)(-|$)/.test(lname) && !/colou?r/.test(lname)
  if (!isFontName) {
    const c = ctx.colorOf(value, cssVar)
    if (c) {
      const d = darkValue !== undefined && darkValue !== value ? ctx.colorOf(darkValue, cssVar) : null
      const { group, name: n } = colorNameFromVar(rawName)
      ctx.addColor({ name: n, group, light: c, dark: d && !sameColor(c, d) ? d : undefined, source, cssVar })
      return
    }
  }
  m = /^(?:text|font-size|fs|type-size)-(.+)$/.exec(lname) ?? /^(h[1-6]|display(?:-\d)?)-font-size$/.exec(lname) ?? (/^font-?size$/.test(lname) ? ['', 'base'] as unknown as RegExpExecArray : null)
  if (m) {
    const size = dimensionPx(value)
    if (size !== null && size > 0) ctx.addFontSize({ key: m[1], size, source })
    return
  }
  m = /^(?:font-weight|fw)-(.+)$/.exec(lname)
  if (m) { const w = weightOf(value); if (w) ctx.weights.set(m[1], w); return }
  if (isFontName || isFontStack(value)) {
    const family = primaryFamily(value)
    if (family) {
      const fname = isFontName ? lname.replace(/^(font|ff|typeface)-?(family-?)?/, '') || 'default' : lname
      ctx.addFont({ name: fname, family, source, cssVar })
    }
    return
  }
  const isShadowName = /(^|-)(shadow|elevation)/.test(lname)
  const layers = parseBoxShadow(value)
  if (isShadowName || (layers && layers.length && /[a-z#(]/i.test(value) && splitTop(value, ' ').length >= 4)) {
    if (layers) ctx.addShadow({ name: lname.replace(/^(box-)?(shadow|elevation)-?/, '') || 'default', layers, source, cssVar })
    else if (isShadowName) ctx.warn(`${source}: could not parse shadow ${cssVar}: ${value.slice(0, 60)}`)
    return
  }
  const px = /^(radius|rounded|border-radius|corner|space|spacing|spacer|gap|gutter|breakpoint|screen|bp|border-width|size|container)/.test(lname) || /grid-breakpoints/.test(lname)
    ? lengthPx(value) : dimensionPx(value)
  if (px === null) {
    if (/var\(--/.test(value)) {
      const ref = /var\(\s*(--[\w-]+)/.exec(value)?.[1]
      if (ref && /colou?r|bg|background|foreground|border|primary|accent/i.test(lname)) ctx.warn(`${source}: could not resolve ${ref} (used by ${cssVar})`)
    }
    return
  }
  const strip = (re: RegExp) => lname.replace(re, '') || 'default'
  let group: NumberGroup, nname: string
  if (/^(radius|rounded|border-radius|corner)/.test(lname) || /-radius(-|$)/.test(lname)) { group = 'Radius'; nname = strip(/^(border-)?(radius|rounded|corner)(-|$)/) }
  else if (/^(space|spacing|spacer|gap|gutter|padding|margin|inset)s?(-|$)/.test(lname)) { group = 'Spacing'; nname = lname === 'spacing' || lname === 'spacer' ? lname : strip(/^(space|spacing|spacer|gap|gutter)s?-/) }
  else if (/^(breakpoint|screen|bp)s?(-|$)/.test(lname) || /grid-breakpoints/.test(lname)) { group = 'Breakpoint'; nname = strip(/^(grid-)?(breakpoint|screen|bp)s?-/) }
  else if (/^(border-width|border|stroke|outline)(-|$)/.test(lname)) { group = 'Border'; nname = lname }
  else if (/^(size|sizes|container|width|height|max-width|icon|avatar)(-|$)/.test(lname) || /-(size|width|height)$/.test(lname)) { group = 'Size'; nname = strip(/^sizes?-/) }
  else { group = 'Other'; nname = lname }
  ctx.addNumber({ name: nname, group, value: px, source, cssVar })
}

function flattenSassMap(value: string): [string, string][] | null {
  const v = value.trim()
  if (!v.startsWith('(') || !v.endsWith(')') || !v.includes(':')) return null
  const pairs: [string, string][] = []
  for (const part of splitTop(v.slice(1, -1), ',')) {
    const colon = part.indexOf(':')
    if (colon < 0) return null
    const k = part.slice(0, colon).trim().replace(/["']/g, ''), val = part.slice(colon + 1).trim()
    const nested = flattenSassMap(val)
    if (nested) pairs.push(...nested.map(([nk, nv]) => [k + '-' + nk, nv] as [string, string]))
    else pairs.push([k, val])
  }
  return pairs
}

function processCssVariables(ctx: Ctx) {
  const names = new Set([...ctx.light.keys(), ...ctx.dark.keys()])
  for (const name of names) {
    const l = ctx.light.get(name), d = ctx.dark.get(name)
    const def = (l ?? d) as VarDef
    const lv = ctx.resolve(def.value, !l, new Set([name]))
    const dv = ctx.resolve((d ?? def).value, true, new Set([name]))
    classifyVar(ctx, '--' + name, lv, dv, def.source, '--' + name)
  }
  for (const [key, def] of ctx.sassVars) {
    const map = flattenSassMap(def.value)
    if (map) {
      for (const [k, v] of map) classifyVar(ctx, key + '-' + k, ctx.resolve(v, false, new Set([key])), undefined, def.source, key + '-' + k)
      continue
    }
    const v = ctx.resolve(def.value, false, new Set([key]))
    if (/^[a-z-]+\(.*\$/i.test(def.value) && !parseColor(v)) continue
    classifyVar(ctx, key, v, undefined, def.source, key)
  }
}

function processElementDecls(ctx: Ctx, decls: ElementDecl[]) {
  const byEl = new Map<string, Map<string, { value: string; source: string }>>()
  for (const d of decls) {
    const m = byEl.get(d.el) ?? new Map()
    m.set(d.prop, { value: ctx.resolve(d.value, false), source: d.source })
    byEl.set(d.el, m)
  }
  for (const [el, props] of byEl) {
    const fam = props.get('font-family')
    if (fam && !/var\(/.test(fam.value)) {
      const family = primaryFamily(fam.value)
      if (family) {
        const name = /^h[1-6]$/.test(el) ? 'heading' : 'body'
        if (name === 'body' || !ctx.fonts.has('heading')) ctx.addFont({ name, family, source: fam.source })
      }
    }
    if (!/^h[1-6]$/.test(el)) continue
    const fs = props.get('font-size')
    const size = fs ? dimensionPx(fs.value) : null
    if (!fs || size === null || size <= 0) continue
    const lh = props.get('line-height'), ls = props.get('letter-spacing'), fw = props.get('font-weight')
    const lineHeight = lh ? lineHeightPx(lh.value, size) : null
    const letterSpacing = ls ? letterSpacingPx(ls.value, size) : null
    const fontWeight = fw ? weightOf(fw.value, ctx.weights) : null
    const family = fam ? primaryFamily(fam.value) : null
    ctx.addFontSize({ key: el, size, source: fs.source, ...(lineHeight !== null ? { lineHeight } : {}), ...(letterSpacing !== null ? { letterSpacing } : {}), ...(fontWeight ? { fontWeight } : {}), ...(family && !/var\(/.test(fam!.value) ? { family } : {}) })
  }
}

// ---------------------------------------------------------------------------
// Tolerant JS object-literal parser (no code execution)
// ---------------------------------------------------------------------------

type Tok = { k: 's' | 't' | 'n' | 'i' | 'p'; v: string }
const SKIP = Symbol('skip')
type JsVal = any // eslint-disable-line @typescript-eslint/no-explicit-any

function tokenizeObjectAt(src: string, start: number): Tok[] {
  const toks: Tok[] = []
  let i = start, depth = 0
  const numRe = /(?:0x[0-9a-f]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/iy
  const idRe = /[A-Za-z_$][\w$]*/y
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue }
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue }
    if (ch === '"' || ch === "'") {
      let j = i + 1, s = ''
      while (j < src.length && src[j] !== ch && src[j] !== '\n') { if (src[j] === '\\') { s += src[j + 1] ?? ''; j += 2; continue } s += src[j++] }
      toks.push({ k: 's', v: s }); i = j + 1; continue
    }
    if (ch === '`') {
      let j = i + 1, s = '', dyn = false
      while (j < src.length && src[j] !== '`') {
        if (src[j] === '\\') { s += src[j + 1] ?? ''; j += 2; continue }
        if (src[j] === '$' && src[j + 1] === '{') { dyn = true; let d = 1; j += 2; while (j < src.length && d > 0) { if (src[j] === '{') d++; else if (src[j] === '}') d--; j++ } continue }
        s += src[j++]
      }
      toks.push({ k: dyn ? 't' : 's', v: s }); i = j + 1; continue
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] ?? ''))) {
      numRe.lastIndex = i
      const m = numRe.exec(src)
      if (m) { toks.push({ k: 'n', v: m[0] }); i += m[0].length; continue }
    }
    idRe.lastIndex = i
    const id = idRe.exec(src)
    if (id) { toks.push({ k: 'i', v: id[0] }); i += id[0].length; continue }
    if (src.startsWith('...', i)) { toks.push({ k: 'p', v: '...' }); i += 3; continue }
    if (src.startsWith('=>', i)) { toks.push({ k: 'p', v: '=>' }); i += 2; continue }
    toks.push({ k: 'p', v: ch }); i++
    if ('{[('.includes(ch)) depth++
    else if ('}])'.includes(ch)) { depth--; if (depth <= 0) break }
  }
  return toks
}

class JsParser {
  i = 0
  constructor(private t: Tok[], private onSkip: (path: string, text: string) => void) {}
  private peek(o = 0): Tok | undefined { return this.t[this.i + o] }
  private isP(v: string) { const t = this.peek(); return !!t && t.k === 'p' && t.v === v }
  private skipBalanced() {
    let d = 0
    do {
      const t = this.t[this.i++]
      if (!t) return
      if (t.k === 'p') { if ('{[('.includes(t.v)) d++; else if ('}])'.includes(t.v)) d-- }
    } while (d > 0)
  }
  private skipExpr(): string {
    const start = this.i
    let d = 0
    while (this.i < this.t.length) {
      const t = this.t[this.i]
      if (t.k === 'p') {
        if (d === 0 && (t.v === ',' || '}])'.includes(t.v))) break
        if ('{[('.includes(t.v)) d++
        else if ('}])'.includes(t.v)) d--
      }
      this.i++
    }
    return this.t.slice(start, this.i).map(x => x.v).join(' ').slice(0, 60)
  }
  value(path: string): JsVal {
    const t = this.peek()
    if (!t) return SKIP
    let v: JsVal
    if (t.k === 'p' && t.v === '{') v = this.object(path)
    else if (t.k === 'p' && t.v === '[') v = this.array(path)
    else if (t.k === 's') { this.i++; v = t.v }
    else if (t.k === 'n') { this.i++; v = Number(t.v) }
    else if (t.k === 'p' && t.v === '-' && this.peek(1)?.k === 'n') { this.i += 2; v = -Number(this.t[this.i - 1].v) }
    else if (t.k === 'i' && (t.v === 'true' || t.v === 'false')) { this.i++; v = t.v === 'true' }
    else if (t.k === 'i' && (t.v === 'null' || t.v === 'undefined')) { this.i++; v = null }
    else { const text = this.skipExpr(); if (text) this.onSkip(path, text); return SKIP }
    const n = this.peek()
    if (n && !(n.k === 'p' && (n.v === ',' || '}])'.includes(n.v)))) {
      if (n.k === 'i' && (n.v === 'as' || n.v === 'satisfies')) { this.skipExpr(); return v }
      const text = this.skipExpr()
      this.onSkip(path, (typeof v === 'string' ? `'${v}' ` : '') + text)
      return SKIP
    }
    return v
  }
  object(path: string): Record<string, JsVal> {
    this.i++
    const o: Record<string, JsVal> = {}
    while (this.i < this.t.length) {
      const t = this.peek() as Tok
      if (t.k === 'p' && t.v === '}') { this.i++; break }
      if (t.k === 'p' && t.v === ',') { this.i++; continue }
      if (t.k === 'p' && t.v === '...') { this.i++; this.onSkip(path, '...' + this.skipExpr()); continue }
      let key: string | null = null
      if (t.k === 's' || t.k === 'n' || t.k === 'i') { key = t.v; this.i++ }
      else if (t.k === 'p' && t.v === '[') { this.skipBalanced() }
      else { this.i++; continue }
      if ((key === 'get' || key === 'set' || key === 'async') && this.peek()?.k === 'i') { key = (this.peek() as Tok).v; this.i++ }
      const sub = path ? `${path}.${key ?? '[computed]'}` : String(key)
      if (this.isP('(')) { this.skipBalanced(); if (this.isP('{')) this.skipBalanced(); this.onSkip(sub, 'method'); continue }
      if (this.isP(':')) { this.i++; const v = this.value(sub); if (key !== null && v !== SKIP) o[key] = v; continue }
      if (key !== null) this.onSkip(sub, key)
    }
    return o
  }
  array(path: string): JsVal[] {
    this.i++
    const a: JsVal[] = []
    while (this.i < this.t.length) {
      const t = this.peek() as Tok
      if (t.k === 'p' && t.v === ']') { this.i++; break }
      if (t.k === 'p' && t.v === ',') { this.i++; continue }
      if (t.k === 'p' && t.v === '...') { this.i++; this.onSkip(path, '...' + this.skipExpr()); continue }
      const start = this.i
      const v = this.value(path + '[]')
      if (v !== SKIP) a.push(v)
      if (this.i === start) this.i++
    }
    return a
  }
}

/** Finds `module.exports = {`, `export default {`, `export const x = {`, `const x: T = fn({` object literals. */
function findObjectLiterals(src: string, onSkip: (path: string, text: string) => void): { name: string; value: Record<string, JsVal> }[] {
  const clean = stripComments(src, true)
  const re = /(module\.exports\s*=|export\s+default|(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::\s*[^=;{]+?)?=)\s*(?:[A-Za-z_$][\w$.]*\s*\(\s*)?\{/g
  const found: { name: string; value: Record<string, JsVal> }[] = []
  for (const m of clean.matchAll(re)) {
    const brace = (m.index ?? 0) + m[0].length - 1
    const name = m[2] ?? 'default'
    const parser = new JsParser(tokenizeObjectAt(clean, brace), (p, t) => onSkip(name + (p ? '.' + p : ''), t))
    const value = parser.value('')
    if (value && typeof value === 'object' && !Array.isArray(value)) found.push({ name, value })
  }
  return found
}

// ---------------------------------------------------------------------------
// Theme objects (Tailwind theme, Chakra/styled-system style themes)
// ---------------------------------------------------------------------------

type Section = 'colors' | 'fonts' | 'fontSizes' | 'spacing' | 'radius' | 'shadows' | 'breakpoints' | 'sizes' | 'border' | 'weights'
const SECTIONS: [RegExp, Section][] = [
  [/^(colors?|colours?|palette)$/i, 'colors'],
  [/^(fontfamily|fontfamilies|fonts|typefaces?)$/i, 'fonts'],
  [/^(fontsize|fontsizes|textsizes?)$/i, 'fontSizes'],
  [/^(spacing|space|spacings|spacers?)$/i, 'spacing'],
  [/^(borderradius|radii|radius|rounded|radiuses)$/i, 'radius'],
  [/^(boxshadow|boxshadows|shadows?|elevations?)$/i, 'shadows'],
  [/^(screens|breakpoints)$/i, 'breakpoints'],
  [/^(sizes|sizing|maxwidth|containers?)$/i, 'sizes'],
  [/^(borderwidth|borderwidths)$/i, 'border'],
  [/^(fontweight|fontweights)$/i, 'weights'],
]
const sectionOf = (key: string): Section | null => SECTIONS.find(([re]) => re.test(key))?.[1] ?? null
const isObj = (v: unknown): v is Record<string, JsVal> => !!v && typeof v === 'object' && !Array.isArray(v)

function flattenLeaves(v: JsVal, prefix: string[], out2: [string[], JsVal][]) {
  if (isObj(v)) for (const [k, x] of Object.entries(v)) flattenLeaves(x, [...prefix, k], out2)
  else if (v !== null && v !== undefined) out2.push([prefix, v])
}

function handleSection(ctx: Ctx, section: Section, val: JsVal, source: string) {
  const leaves: [string[], JsVal][] = []
  const keyName = (segs: string[]) => segs.filter(s => !/^default$/i.test(s)).join('-') || 'default'
  switch (section) {
    case 'colors': {
      flattenLeaves(val, [], leaves)
      for (const [segs, raw] of leaves) {
        if (typeof raw !== 'string') continue
        const ref = /^\s*(?:[a-z]+\()?\s*var\(\s*--([\w-]+)\s*\)/i.exec(raw)?.[1]
        if (ref && ctx.colorVars.has(ref)) continue
        const c = ctx.colorOf(ctx.resolve(raw, false))
        if (!c) continue
        const d = ref ? ctx.colorOf(ctx.resolve(raw, true)) : null
        const { group, name } = segs.length > 2 ? { group: segs[0], name: keyName(segs.slice(1)) } : colorNameFromPath(segs)
        ctx.addColor({ name, group, light: c, dark: d && !sameColor(c, d) ? d : undefined, source })
      }
      return
    }
    case 'fonts': {
      if (!isObj(val)) return
      for (const [k, raw] of Object.entries(val)) {
        const list = Array.isArray(raw) ? (Array.isArray(raw[0]) ? raw[0] : raw) : [raw]
        const joined = list.filter((x: JsVal) => typeof x === 'string').map((x: string) => (/[\s]/.test(x) && !/^["']|var\(|,/.test(x) ? `"${x}"` : x)).join(', ')
        const family = joined ? primaryFamily(ctx.resolve(joined, false)) ?? primaryFamily(joined) : null
        if (family) ctx.addFont({ name: k, family, source })
      }
      return
    }
    case 'fontSizes': {
      if (!isObj(val)) return
      for (const [k, raw] of Object.entries(val)) {
        let sizeRaw: JsVal = raw, extra: JsVal = undefined
        if (Array.isArray(raw)) { sizeRaw = raw[0]; extra = raw[1] }
        else if (isObj(raw) && 'fontSize' in raw) { sizeRaw = raw.fontSize; extra = raw }
        const size = lengthPx(typeof sizeRaw === 'string' ? ctx.resolve(sizeRaw, false) : sizeRaw)
        if (size === null || size <= 0) continue
        const tok: FontSizeTok = { key: k, size, source }
        const lhRaw = typeof extra === 'string' ? extra : isObj(extra) ? extra.lineHeight : undefined
        const lh = lineHeightPx(lhRaw, size)
        if (lh !== null) tok.lineHeight = lh
        if (isObj(extra)) {
          const ls = letterSpacingPx(extra.letterSpacing, size)
          if (ls !== null) tok.letterSpacing = ls
          const fw = weightOf(extra.fontWeight, ctx.weights)
          if (fw) tok.fontWeight = fw
        }
        ctx.addFontSize(tok)
      }
      return
    }
    case 'shadows': {
      if (!isObj(val)) return
      flattenLeaves(val, [], leaves)
      for (const [segs, raw] of leaves) {
        const s = Array.isArray(raw) ? raw.filter((x: JsVal) => typeof x === 'string').join(', ') : typeof raw === 'string' ? raw : ''
        const layers = s ? parseBoxShadow(ctx.resolve(s, false)) : null
        if (layers) ctx.addShadow({ name: keyName(segs), layers, source })
        else if (s && !/^none$/i.test(s)) ctx.warn(`${source}: could not parse shadow "${keyName(segs)}"`)
      }
      return
    }
    case 'weights': {
      if (!isObj(val)) return
      for (const [k, raw] of Object.entries(val)) { const w = weightOf(raw); if (w) ctx.weights.set(k, w) }
      return
    }
    default: {
      const group: NumberGroup = section === 'spacing' ? 'Spacing' : section === 'radius' ? 'Radius' : section === 'breakpoints' ? 'Breakpoint' : section === 'border' ? 'Border' : 'Size'
      if (Array.isArray(val)) val.forEach((x: JsVal, i: number) => leaves.push([[String(i)], x]))
      else flattenLeaves(val, [], leaves)
      for (const [segs, raw0] of leaves) {
        let raw = raw0
        if (segs.length > 1 && /^(min|max|raw)$/.test(segs[segs.length - 1])) segs.pop()
        if (typeof raw === 'string') raw = ctx.resolve(raw, false)
        const px = lengthPx(raw)
        if (px !== null) ctx.addNumber({ name: keyName(segs), group, value: px, source })
      }
    }
  }
}

function walkThemeObject(ctx: Ctx, obj: Record<string, JsVal>, source: string, path: string[], depth: number) {
  for (const [k, v] of Object.entries(obj)) {
    const sec = sectionOf(k)
    if (sec) { handleSection(ctx, sec, v, source); continue }
    if (isObj(v) && depth < 4) { walkThemeObject(ctx, v, source, [...path, k], depth + 1); continue }
    if (typeof v === 'string') {
      const c = parseColor(v)
      if (c) { const { group, name } = colorNameFromPath([...path, k]); ctx.addColor({ name, group, light: c, source }) }
    }
  }
}

function processTailwindConfig(ctx: Ctx, file: SourceFile) {
  const skipped: string[] = []
  const objects = findObjectLiterals(file.content, (p, t) => skipped.push(`${p}: ${t}`))
  const config = objects.find(o => isObj(o.value.theme)) ?? objects.find(o => 'content' in o.value || 'plugins' in o.value)
  if (!config) { ctx.warn(`${file.path}: no static Tailwind config object found`); return }
  const theme: Record<string, JsVal> = isObj(config.value.theme) ? { ...config.value.theme } : {}
  const extend = isObj(theme.extend) ? theme.extend : {}
  delete theme.extend
  for (const [k, v] of Object.entries(extend)) theme[k] = isObj(theme[k]) && isObj(v) ? { ...theme[k], ...v } : v
  const order: Section[] = ['weights', 'colors', 'fonts', 'fontSizes', 'spacing', 'radius', 'shadows', 'breakpoints', 'border']
  for (const sec of order) for (const [k, v] of Object.entries(theme)) if (sectionOf(k) === sec) handleSection(ctx, sec, v, file.path)
  ctx.sources.add(file.path)
  const relevant = skipped.filter(s => /theme/.test(s))
  if (relevant.length) ctx.warn(`${file.path}: skipped ${relevant.length} dynamic expression(s) (spreads/functions/identifiers), e.g. ${relevant.slice(0, 3).join('; ')}`)
}

function processThemeModule(ctx: Ctx, file: SourceFile) {
  const skipped: string[] = []
  const objects = findObjectLiterals(file.content, (p, t) => skipped.push(`${p}: ${t}`))
  for (const { name, value } of objects) {
    const sec = sectionOf(name)
    if (sec) handleSection(ctx, sec, value, file.path)
    else walkThemeObject(ctx, value, file.path, /^(theme|tokens?|default|config|designTokens|palette)$/i.test(name) ? [] : [name], 0)
  }
  if (skipped.length) ctx.warn(`${file.path}: skipped ${skipped.length} dynamic expression(s), e.g. ${skipped.slice(0, 3).join('; ')}`)
}

// ---------------------------------------------------------------------------
// Token JSON (DTCG, Tokens Studio, Style Dictionary, Figma variables, WP theme.json)
// ---------------------------------------------------------------------------

type Leaf = { path: string[]; value: JsVal; type?: string; dark: boolean; source: string }
const LEAF_META = new Set(['type', 'description', 'comment', 'attributes', 'extensions', 'name', 'themeable', 'filePath', 'isSource', 'original', 'path', '$extensions', '$description', '$type', 'id'])

function collectLeaves(data: JsVal, source: string, fileDark: boolean, out2: Leaf[]) {
  const walk = (node: JsVal, path: string[], inherited: string | undefined, dark: boolean) => {
    if (!isObj(node)) return
    if ('$value' in node) { out2.push({ path, value: node.$value, type: typeof node.$type === 'string' ? node.$type : inherited, dark, source }); return }
    if ('value' in node && Object.keys(node).every(k => k === 'value' || LEAF_META.has(k))) {
      const t = typeof node.type === 'string' ? node.type : typeof node.$type === 'string' ? node.$type : inherited
      out2.push({ path, value: node.value, type: t, dark, source })
      return
    }
    const t = typeof node.$type === 'string' ? node.$type : inherited
    for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...path, k], t, dark)
  }
  if (!isObj(data)) return
  const top = Object.keys(data).filter(k => !k.startsWith('$'))
  const studio = '$themes' in data || '$metadata' in data
  const modeSplit = top.some(k => /^dark$/i.test(k)) && top.some(k => /^(light|default|base|global|core)$/i.test(k))
  if (studio || modeSplit) for (const k of top) walk(data[k], [], undefined, fileDark || /dark/i.test(k))
  else walk(data, [], undefined, fileDark)
}

function tokenColor(v: JsVal): Rgba | null {
  if (typeof v === 'string') return parseColor(v)
  if (!isObj(v)) return null
  if (typeof v.r === 'number' && typeof v.g === 'number' && typeof v.b === 'number') return out(v.r, v.g, v.b, typeof v.a === 'number' ? v.a : 1)
  const alpha = typeof v.alpha === 'number' ? v.alpha : 1
  if (typeof v.hex === 'string' && (!v.colorSpace || v.colorSpace === 'srgb')) { const c = parseColor(v.hex); return c && { hex: c.hex, opacity: round(alpha, 3) } }
  if (Array.isArray(v.components) && typeof v.colorSpace === 'string') {
    const c = v.components.map((x: JsVal) => (typeof x === 'number' ? x : 0))
    const space = v.colorSpace.toLowerCase()
    const css = space === 'oklch' ? `oklch(${c[0]} ${c[1]} ${c[2]})` : space === 'oklab' ? `oklab(${c[0]} ${c[1]} ${c[2]})`
      : space === 'hsl' ? `hsl(${c[0]} ${c[1]}% ${c[2]}%)` : space === 'lab' ? `lab(${c[0]} ${c[1]} ${c[2]})` : space === 'lch' ? `lch(${c[0]} ${c[1]} ${c[2]})`
      : `color(${space} ${c[0]} ${c[1]} ${c[2]})`
    const p = parseColor(css)
    return p && { hex: p.hex, opacity: round(alpha, 3) }
  }
  return null
}

function shadowLayersFrom(v: JsVal): ImportedShadowLayer[] | null {
  if (typeof v === 'string') return parseBoxShadow(v)
  const arr = Array.isArray(v) ? v : [v]
  const layers: ImportedShadowLayer[] = []
  for (const s of arr) {
    if (typeof s === 'string') { const p = parseBoxShadow(s); if (!p) return null; layers.push(...p); continue }
    if (!isObj(s)) return null
    const c = tokenColor(s.color) ?? { hex: '#000000', opacity: 1 }
    const x = lengthPx(s.offsetX ?? s.x ?? 0), y = lengthPx(s.offsetY ?? s.y ?? 0)
    const blur = lengthPx(s.blur ?? s.blurRadius ?? 0), spread = lengthPx(s.spread ?? s.spreadRadius ?? 0)
    if (x === null || y === null || blur === null || spread === null) return null
    layers.push({ x, y, blur, spread, hex: c.hex, opacity: c.opacity, inset: s.inset === true || /inner/i.test(String(s.type ?? '')) })
  }
  return layers.length ? layers : null
}

function textStyleFrom(ctx: Ctx, name: string, v: JsVal, source: string): ImportedTextStyle | null {
  if (!isObj(v)) return null
  const fontSize = lengthPx(v.fontSize ?? v['font-size'] ?? v.fontSizes)
  if (fontSize === null || fontSize <= 0) return null
  const famRaw = v.fontFamily ?? v.fontFamilies ?? v['font-family']
  const family = (Array.isArray(famRaw) ? primaryFamily(famRaw.map((x: JsVal) => String(x)).join(', ')) : typeof famRaw === 'string' ? primaryFamily(famRaw) : null) ?? 'Inter'
  return {
    name, fontFamily: family, fontSize,
    fontWeight: weightOf(v.fontWeight ?? v.fontWeights ?? v['font-weight'], ctx.weights) ?? 400,
    lineHeight: lineHeightPx(v.lineHeight ?? v.lineHeights ?? v['line-height'], fontSize) ?? 'Auto',
    letterSpacing: letterSpacingPx(v.letterSpacing ?? v['letter-spacing'], fontSize) ?? 0,
    source,
  }
}

function processTokenLeaves(ctx: Ctx, leaves: Leaf[]) {
  const light = new Map<string, Leaf>(), light2 = new Map<string, Leaf>(), dark = new Map<string, Leaf>(), dark2 = new Map<string, Leaf>()
  for (const l of leaves) {
    const k = l.path.join('.')
    ;(l.dark ? dark : light).set(k, l)
    if (l.path.length > 1) { const k2 = l.path.slice(1).join('.'); const m = l.dark ? dark2 : light2; if (!m.has(k2)) m.set(k2, l) }
  }
  const lookup = (ref: string, isDark: boolean): Leaf | undefined => {
    const k = ref.trim()
    return (isDark ? dark.get(k) ?? dark2.get(k) : undefined) ?? light.get(k) ?? light2.get(k) ?? dark.get(k) ?? dark2.get(k)
  }
  const resolve = (v: JsVal, isDark: boolean, depth = 0): JsVal => {
    if (depth > 16) return v
    if (typeof v === 'string') {
      const whole = /^\{([^{}]+)\}$/.exec(v.trim())
      if (whole) { const l = lookup(whole[1], isDark); if (l) return resolve(l.value, isDark, depth + 1); ctx.warn(`Unresolved token alias ${v}`); return v }
      if (!v.includes('{')) return v
      let s = v.replace(/\{([^{}]+)\}/g, (m, r: string) => {
        const l = lookup(r, isDark)
        if (!l) return m
        const rv = resolve(l.value, isDark, depth + 1)
        return typeof rv === 'string' || typeof rv === 'number' ? String(rv) : isObj(rv) && 'value' in rv ? `${rv.value}${rv.unit ?? ''}` : m
      })
      if (!/[{}]/.test(s) && /[*/+]|\s-\s/.test(s)) { const L = evalLength(s); if (L) s = L.dim ? `${round(L.n)}px` : String(round(L.n, 4)) }
      return s
    }
    if (Array.isArray(v)) return v.map(x => resolve(x, isDark, depth + 1))
    if (isObj(v)) { const o: Record<string, JsVal> = {}; for (const [k, x] of Object.entries(v)) o[k] = resolve(x, isDark, depth + 1); return o }
    return v
  }
  const typeOf = (l: Leaf, depth = 0): string | undefined => {
    if (l.type || depth > 8 || typeof l.value !== 'string') return l.type
    const whole = /^\{([^{}]+)\}$/.exec(l.value.trim())
    const target = whole ? lookup(whole[1], l.dark) : undefined
    return target && target !== l ? typeOf(target, depth + 1) : undefined
  }
  // weights first so typography can reference names like "Bold"
  for (const l of leaves) {
    const type = (typeOf(l) ?? '').toLowerCase().replace(/[\s_-]/g, '')
    if (!l.dark && (type === 'fontweight' || type === 'fontweights')) { const w = weightOf(resolve(l.value, false)); if (w) ctx.weights.set(l.path[l.path.length - 1], w) }
  }
  for (const l of leaves) {
    const type = (typeOf(l) ?? '').toLowerCase().replace(/[\s_-]/g, '')
    const value = resolve(l.value, l.dark)
    const pathStr = l.path.join('.').toLowerCase()
    const isColorType = type === 'color' || (!type && tokenColor(value) !== null)
    if (l.dark) {
      if (!isColorType) continue
      const c = tokenColor(value)
      if (!c) continue
      const { group, name } = colorNameFromPath(l.path)
      ctx.pendingDark.set(group + '/' + name, { dark: c, source: l.source, group, name })
      continue
    }
    if (isColorType) {
      const c = tokenColor(value)
      if (!c) { ctx.warn(`${l.source}: could not parse color token ${l.path.join('.')}`); continue }
      const { group, name } = colorNameFromPath(l.path)
      ctx.addColor({ name, group, light: c, source: l.source })
      continue
    }
    const isTypography = type === 'typography' || (!type && isObj(value) && ('fontSize' in value || 'fontFamily' in value))
    if (isTypography) {
      const ts = textStyleFrom(ctx, nameFromPath(l.path, '/'), value, l.source)
      if (ts) ctx.addTextStyle(ts)
      continue
    }
    const isShadow = type === 'shadow' || type === 'boxshadow' || (!type && (Array.isArray(value) || isObj(value)) && /shadow|elevation/.test(pathStr))
    if (isShadow) {
      const layers = shadowLayersFrom(value)
      if (layers) ctx.addShadow({ name: nameFromPath(l.path), layers, source: l.source })
      else ctx.warn(`${l.source}: could not parse shadow token ${l.path.join('.')}`)
      continue
    }
    if (type === 'fontfamily' || type === 'fontfamilies' || (!type && /font-?famil|(^|\.)fonts?\./.test(pathStr) && typeof value === 'string')) {
      const family = Array.isArray(value) ? primaryFamily(value.map(String).join(', ')) : typeof value === 'string' ? primaryFamily(value) : null
      if (family) ctx.addFont({ name: nameFromPath(l.path), family, source: l.source })
      continue
    }
    if (/^(fontweights?|lineheights?|letterspacing|paragraphspacing|paragraphindent|opacity|duration|cubicbezier|transition|textcase|textdecoration|border|gradient|strokestyle|asset|boolean|composition|other)$/.test(type)) continue
    if (/line-?height|letter-?spacing|tracking|leading|opacity|duration|z-?index|font-?weight/.test(pathStr)) continue
    if (type === 'fontsizes' || type === 'fontsize' || /font-?size/.test(pathStr)) {
      const size = lengthPx(value)
      if (size !== null && size > 0) ctx.addFontSize({ key: nameFromPath(l.path), size, source: l.source })
      continue
    }
    if (type && !/^(dimension|spacing|sizing|size|borderradius|borderwidth|number|breakpoint|float)$/.test(type)) continue
    const px = lengthPx(value)
    if (px === null) continue
    ctx.addNumber({ name: nameFromPath(l.path), group: numberGroupFor(pathStr, type), value: px, source: l.source })
  }
}

function processFigmaVariables(ctx: Ctx, data: JsVal, source: string): boolean {
  const meta = isObj(data?.meta) && isObj(data.meta.variables) ? data.meta : isObj(data?.variables) && isObj(data?.variableCollections) ? data : null
  if (meta) {
    const vars = meta.variables as Record<string, JsVal>, cols = meta.variableCollections as Record<string, JsVal>
    const resolveVal = (v: JsVal, modeName: string, depth = 0): JsVal => {
      if (!isObj(v) || v.type !== 'VARIABLE_ALIAS' || depth > 10) return v
      const target = vars[v.id]
      if (!target) return null
      const col = cols[target.variableCollectionId]
      const mode = (col?.modes ?? []).find((m: JsVal) => m.name === modeName) ?? (col?.modes ?? []).find((m: JsVal) => m.modeId === col?.defaultModeId)
      return resolveVal(target.valuesByMode?.[mode?.modeId], modeName, depth + 1)
    }
    for (const v of Object.values(vars)) {
      if (!isObj(v) || typeof v.name !== 'string') continue
      const col = cols[v.variableCollectionId]
      const modes: JsVal[] = col?.modes ?? []
      const lightMode = modes.find(m => /light/i.test(m.name)) ?? modes.find(m => m.modeId === col?.defaultModeId) ?? modes[0]
      const darkMode = modes.find(m => /dark/i.test(m.name))
      if (!lightMode) continue
      const segs = v.name.split('/').map((s: string) => s.trim())
      const lv = resolveVal(v.valuesByMode?.[lightMode.modeId], lightMode.name)
      if (v.resolvedType === 'COLOR') {
        const c = tokenColor(lv)
        if (!c) continue
        const d = darkMode ? tokenColor(resolveVal(v.valuesByMode?.[darkMode.modeId], darkMode.name)) : null
        const { group, name } = colorNameFromPath(segs)
        ctx.addColor({ name, group, light: c, dark: d && !sameColor(c, d) ? d : undefined, source })
      } else if (v.resolvedType === 'FLOAT' && typeof lv === 'number') {
        const pathStr = segs.join('.').toLowerCase()
        if (/font-?size/.test(pathStr)) ctx.addFontSize({ key: nameFromPath(segs), size: lv, source })
        else if (!/weight|line-?height|opacity|duration/.test(pathStr)) ctx.addNumber({ name: nameFromPath(segs), group: numberGroupFor(pathStr), value: lv, source })
      } else if (v.resolvedType === 'STRING' && typeof lv === 'string' && /font|family|typeface/i.test(v.name)) {
        ctx.addFont({ name: nameFromPath(segs), family: lv, source })
      }
    }
    return true
  }
  // Plugin export: { collections: [{ name, modes: [{ name, variables: [{ name, type, value }] }] }] }
  if (Array.isArray(data?.collections) && data.collections.some((c: JsVal) => Array.isArray(c?.modes) && c.modes.some((m: JsVal) => Array.isArray(m?.variables)))) {
    const byName = new Map<string, JsVal>()
    for (const c of data.collections) for (const m of c.modes ?? []) for (const v of m.variables ?? []) if (!byName.has(v.name)) byName.set(v.name, v)
    const deref = (v: JsVal, depth = 0): JsVal => (isObj(v) && typeof v.name === 'string' && depth < 10 ? deref(byName.get(v.name)?.value, depth + 1) : v)
    for (const c of data.collections) {
      const modes: JsVal[] = c.modes ?? []
      const lightMode = modes.find(m => /light/i.test(m.name)) ?? modes[0]
      const darkMode = modes.find(m => /dark/i.test(m.name))
      if (!lightMode) continue
      for (const v of lightMode.variables ?? []) {
        const segs = String(v.name).split('/')
        const val = deref(v.value)
        if (/colou?r/i.test(v.type)) {
          const col = tokenColor(val)
          if (!col) continue
          const dv = darkMode?.variables?.find((x: JsVal) => x.name === v.name)
          const d = dv ? tokenColor(deref(dv.value)) : null
          const { group, name } = colorNameFromPath(segs)
          ctx.addColor({ name, group, light: col, dark: d && !sameColor(col, d) ? d : undefined, source })
        } else if (/number|float/i.test(v.type) && typeof val === 'number') {
          const pathStr = segs.join('.').toLowerCase()
          if (!/weight|line-?height|opacity|duration/.test(pathStr)) ctx.addNumber({ name: nameFromPath(segs), group: numberGroupFor(pathStr), value: val, source })
        } else if (/string/i.test(v.type) && typeof val === 'string' && /font|family/i.test(v.name)) {
          ctx.addFont({ name: nameFromPath(segs), family: val, source })
        }
      }
    }
    return true
  }
  return false
}

function processWordPressThemeJson(ctx: Ctx, data: JsVal, source: string): boolean {
  const settings = data?.settings
  if (!isObj(settings) || (!isObj(settings.color) && !isObj(settings.typography))) return false
  for (const p of settings.color?.palette ?? []) {
    const c = typeof p?.color === 'string' ? parseColor(p.color) : null
    if (c) ctx.addColor({ name: String(p.slug ?? p.name), group: 'Palette', light: c, source, cssVar: p.slug ? `--wp--preset--color--${p.slug}` : undefined })
  }
  for (const f of settings.typography?.fontFamilies ?? []) {
    const family = typeof f?.fontFamily === 'string' ? primaryFamily(f.fontFamily) : null
    if (family) ctx.addFont({ name: String(f.slug ?? f.name ?? family), family, source })
  }
  for (const s of settings.typography?.fontSizes ?? []) {
    const size = lengthPx(typeof s?.size === 'string' ? s.size : s?.size)
    if (size) ctx.addFontSize({ key: String(s.slug ?? s.name), size, source })
  }
  for (const s of settings.spacing?.spacingSizes ?? []) {
    const px = lengthPx(s?.size)
    if (px !== null) ctx.addNumber({ name: String(s.slug ?? s.name), group: 'Spacing', value: px, source })
  }
  return true
}

function parseJsonTolerant(text: string): JsVal | undefined {
  try { return JSON.parse(text) } catch { /* try relaxed */ }
  try { return JSON.parse(stripComments(text, true).replace(/,\s*([}\]])/g, '$1')) } catch { return undefined }
}

// ---------------------------------------------------------------------------
// package.json
// ---------------------------------------------------------------------------

function processPackageJson(ctx: Ctx, file: SourceFile): string | undefined {
  const pkg = parseJsonTolerant(file.content)
  if (!isObj(pkg)) return undefined
  const deps = { ...(isObj(pkg.dependencies) ? pkg.dependencies : {}), ...(isObj(pkg.devDependencies) ? pkg.devDependencies : {}) }
  for (const dep of Object.keys(deps)) {
    const m = /^@fontsource(?:-variable)?\/(.+)$/.exec(dep)
    if (m) { const family = titleCase(m[1]); ctx.addFont({ name: family, family, source: file.path }); continue }
    if (dep === 'geist') { ctx.addFont({ name: 'Geist', family: 'Geist', source: file.path }); ctx.addFont({ name: 'Geist Mono', family: 'Geist Mono', source: file.path }) }
  }
  return typeof pkg.name === 'string' && pkg.name.trim() ? pkg.name.trim() : undefined
}

// ---------------------------------------------------------------------------
// Text style synthesis and entry point
// ---------------------------------------------------------------------------

function synthesizeTextStyles(ctx: Ctx) {
  if (ctx.textStyles.size || !ctx.fontSizes.size) return
  const fonts = [...ctx.fonts.values()]
  const find = (re: RegExp) => fonts.find(f => re.test(f.name))?.family
  const body = find(/^(body|sans|base|text|default|primary|main|copy|ui)$/i) ?? fonts.find(f => !/mono|code/i.test(f.name + ' ' + f.family))?.family ?? 'Inter'
  const heading = find(/^(heading|headings|display|title|headline|serif-display)$/i) ?? body
  for (const t of [...ctx.fontSizes.values()].sort((a, b) => b.size - a.size)) {
    const comp = ctx.companions.get(t.key)
    const key = t.key
    const hTag = /^h([1-6])$/i.exec(key)
    const isHeading = !!hTag || /(display|heading|title|hero|headline|jumbo)/i.test(key) || (!/(caption|label|small|tiny|micro|body|base|xs|sm|md|overline|lg)$/i.test(key) && t.size >= 20)
    const name = hTag ? `Heading/H${hTag[1]}` : `${isHeading ? 'Heading' : 'Body'}/${key}`
    const lineHeight = t.lineHeight ?? (comp?.lineHeight ? lineHeightPx(comp.lineHeight, t.size) : null) ?? Math.round(t.size * (isHeading ? (t.size >= 36 ? 1.1 : 1.25) : 1.5))
    const letterSpacing = t.letterSpacing ?? (comp?.letterSpacing ? letterSpacingPx(comp.letterSpacing, t.size) : null) ?? 0
    const fontWeight = t.fontWeight ?? (comp?.fontWeight ? weightOf(comp.fontWeight, ctx.weights) : null) ?? (isHeading ? (t.size >= 36 ? 700 : 600) : 400)
    ctx.addTextStyle({ name, fontFamily: t.family ?? (isHeading ? heading : body), fontSize: t.size, fontWeight, lineHeight, letterSpacing, source: t.source })
  }
}

type FileKind = 'css' | 'scss' | 'sass' | 'less' | 'tailwind' | 'json' | 'package' | 'js' | 'components'
function kindOf(f: SourceFile): FileKind | null {
  const p = f.path.replace(/\\/g, '/').toLowerCase()
  const base = p.slice(p.lastIndexOf('/') + 1)
  if (base === 'package.json') return 'package'
  if (base === 'components.json') return 'components'
  if (/^tailwind\.config\.[cm]?[jt]s$/.test(base)) return 'tailwind'
  if (/\.(css|pcss|postcss)$/.test(base)) return 'css'
  if (base.endsWith('.scss')) return 'scss'
  if (base.endsWith('.sass')) return 'sass'
  if (base.endsWith('.less')) return 'less'
  if (base.endsWith('.json')) return 'json'
  if (/\.[cm]?[jt]sx?$/.test(base)) return /\btheme\s*:/.test(f.content) && /\b(content|plugins|darkMode)\s*:/.test(f.content) ? 'tailwind' : 'js'
  const t = f.content.trimStart()
  if (t.startsWith('{')) return 'json'
  if (/:root|@theme|--[\w-]+\s*:/.test(t)) return 'css'
  return null
}

function defaultName(files: SourceFile[], pkgName?: string): string {
  if (pkgName) return pkgName
  const dirs = files.map(f => f.path.replace(/\\/g, '/').split('/').slice(0, -1))
  if (!dirs.length) return 'Imported design system'
  const common: string[] = []
  for (let i = 0; i < dirs[0].length; i++) { const seg = dirs[0][i]; if (dirs.every(d => d[i] === seg)) common.push(seg); else break }
  const last = common.filter(s => s && s !== '.' && !/^[a-z]:$/i.test(s)).pop()
  return last ?? 'Imported design system'
}

/** Parses a set of project files into a neutral design-system model. Later files override earlier ones. */
export function parseDesignSystemFiles(files: SourceFile[], name?: string): ImportedDesignSystem {
  const ctx = new Ctx()
  const typed = files.map(f => ({ f, kind: kindOf(f) }))
  let pkgName: string | undefined
  for (const { f, kind } of typed) if (kind === 'package') pkgName = processPackageJson(ctx, f) ?? pkgName

  for (const { f } of typed) {
    for (const m of f.content.matchAll(/\b(oklch|oklab|hsla?|rgba?|lab|lch|hwb)\(\s*var\(\s*--([\w-]+)\s*\)/gi)) {
      const fn = m[1].toLowerCase().replace(/a$/, '')
      if (!ctx.fnUsage.has(m[2])) ctx.fnUsage.set(m[2], fn)
    }
  }

  const elementDecls: ElementDecl[] = []
  for (const { f, kind } of typed) {
    try {
      if (kind === 'css' || kind === 'scss' || kind === 'less') parseStylesheet(ctx, f, kind, elementDecls)
      else if (kind === 'sass') parseSassIndented(ctx, f)
    } catch (e) { ctx.warn(`${f.path}: failed to parse stylesheet (${(e as Error).message})`) }
  }
  processCssVariables(ctx)
  processElementDecls(ctx, elementDecls)

  const leaves: Leaf[] = []
  for (const { f, kind } of typed) {
    if (kind !== 'json') continue
    const data = parseJsonTolerant(f.content)
    if (data === undefined) { ctx.warn(`${f.path}: invalid JSON`); continue }
    if (processFigmaVariables(ctx, data, f.path)) continue
    if (/(^|\/)theme\.json$/i.test(f.path) && processWordPressThemeJson(ctx, data, f.path)) continue
    collectLeaves(data, f.path, /dark/i.test(f.path.split('/').pop() ?? ''), leaves)
  }
  processTokenLeaves(ctx, leaves)

  for (const { f, kind } of typed) {
    try {
      if (kind === 'tailwind') processTailwindConfig(ctx, f)
      else if (kind === 'js') processThemeModule(ctx, f)
    } catch (e) { ctx.warn(`${f.path}: failed to parse (${(e as Error).message})`) }
  }

  for (const [key, p] of ctx.pendingDark) {
    const c = ctx.colors.get(key)
    if (c) { if (!sameColor(c.light, p.dark)) ctx.colors.set(key, { ...c, dark: p.dark }) }
    else { ctx.addColor({ name: p.name, group: p.group, light: p.dark, dark: p.dark, source: p.source }); ctx.warn(`Color ${key} only has a dark value; used it for light too`) }
  }
  synthesizeTextStyles(ctx)

  const usedSources = new Set(ctx.sources)
  return {
    name: name?.trim() || defaultName(files, pkgName),
    sources: files.map(f => f.path).filter(p => usedSources.has(p)),
    colors: [...ctx.colors.values()],
    numbers: [...ctx.numbers.values()],
    fonts: [...ctx.fonts.values()],
    textStyles: [...ctx.textStyles.values()],
    shadows: [...ctx.shadows.values()],
    components: [],
    warnings: ctx.warnings,
  }
}
