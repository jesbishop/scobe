/**
 * The UI Collective "Build a Design System" course (see docs/design-system-course-spec.md), written as
 * the plain requests a designer would give Jev, in the order the course builds them. Running these
 * through `parseDesignRequest` builds the whole token setup and text styles.
 */

const BRAND_COLORS: Array<[string, string]> = [
  ['purple', '#7F56D9'],
  ['red', '#D92D20'],
  ['green', '#079455'],
  ['gray', '#667085'],
  ['orange', '#E04F16'],
  ['blue', '#1570EF']
]

const ROLES: Array<[string, string]> = [
  ['primary', 'purple'],
  ['error', 'red'],
  ['success', 'green'],
  ['neutral', 'gray'],
  ['warning', 'orange'],
  ['information', 'blue']
]

/** Mapped tokens: [path, light, dark]. */
const MAPPED: Array<[string, string, string]> = [
  ['text/headings', 'neutral/800', 'neutral/50'],
  ['text/body', 'neutral/700', 'neutral/100'],
  ['text/action', 'primary/default', 'primary/default'],
  ['text/action-hover', 'primary/600', 'primary/400'],
  ['text/disabled', 'neutral/400', 'neutral/400'],
  ['text/placeholder', 'neutral/500', 'neutral/400'],
  ['text/information', 'information/default', 'information/300'],
  ['text/warning', 'warning/default', 'warning/300'],
  ['text/success', 'success/default', 'success/300'],
  ['text/error', 'error/default', 'error/300'],
  ['text/on-action', 'neutral/white', 'neutral/white'],
  ['icon/default', 'neutral/700', 'neutral/100'],
  ['icon/action', 'primary/default', 'primary/default'],
  ['icon/action-hover', 'primary/600', 'primary/400'],
  ['icon/disabled', 'neutral/400', 'neutral/400'],
  ['icon/information', 'information/default', 'information/300'],
  ['icon/warning', 'warning/default', 'warning/300'],
  ['icon/success', 'success/default', 'success/300'],
  ['icon/error', 'error/default', 'error/300'],
  ['icon/on-action', 'neutral/white', 'neutral/white'],
  ['surface/page', 'neutral/white', 'neutral/black'],
  ['surface/default', 'neutral/50', 'neutral/800'],
  ['surface/action', 'primary/default', 'primary/default'],
  ['surface/action-hover', 'primary/600', 'primary/400'],
  ['surface/action-hover-light', 'primary/50', 'primary/800'],
  ['surface/disabled', 'neutral/100', 'neutral/700'],
  ['surface/success', 'success/50', 'success/800'],
  ['surface/warning', 'warning/50', 'warning/800'],
  ['surface/information', 'information/50', 'information/800'],
  ['surface/error', 'error/50', 'error/800'],
  ['border/default', 'neutral/100', 'neutral/700'],
  ['border/success', 'success/200', 'success/600'],
  ['border/information', 'information/200', 'information/600'],
  ['border/warning', 'warning/200', 'warning/600'],
  ['border/error', 'error/200', 'error/600'],
  ['border/action', 'primary/default', 'primary/default'],
  ['border/action-hover', 'primary/600', 'primary/400'],
  ['border/disabled', 'neutral/300', 'neutral/600'],
  ['border/focus', 'primary/default', 'primary/default']
]

/** Responsive type scale: [group, desktop size, desktop line, mobile size, mobile line, paragraph spacing]. */
const TYPE_SCALE: Array<[string, number, number, number, number, number]> = [
  ['h1', 60, 72, 48, 56, 64],
  ['h2', 48, 56, 40, 48, 64],
  ['h3', 40, 48, 32, 40, 48],
  ['h4', 32, 40, 28, 32, 48],
  ['h5', 24, 28, 24, 28, 32],
  ['h6', 20, 24, 20, 24, 32],
  ['paragraph/large', 20, 24, 20, 24, 20],
  ['paragraph/medium', 16, 20, 16, 20, 20],
  ['paragraph/small', 14, 16, 14, 16, 20],
  ['paragraph/x-small', 12, 16, 12, 16, 20]
]

export const COURSE_TOKEN_STEPS: string[] = [
  // 1. Brand — everything in its purest form.
  'create a collection called Brand',
  ...BRAND_COLORS.map(([name, hex]) => `add a ${name} color scale from ${hex} in Brand`),
  'create a string variable font-family/headings = Inter in Brand',
  'create a string variable font-family/body = Inter in Brand',
  'create a string variable font-weight/regular = Regular in Brand',
  'create a string variable font-weight/medium = Medium in Brand',
  'create a string variable font-weight/semi-bold = Semi Bold in Brand',
  'create a string variable font-weight/bold = Bold in Brand',
  'create a number scale called scale in Brand: 0=0, 25=1, 50=2, 100=4, 200=8, 300=12, 400=16, 500=20, 600=24, 700=28, 800=32, 900=40, 1000=48, 1100=64',
  'create a color variable foundation/white = #FFFFFF in Brand',
  'create a color variable foundation/black = #000000 in Brand',

  // 2. Alias — roles, borders, and a second brand.
  'create a collection called Alias with modes Brand 1 and Brand 2',
  ...ROLES.map(([role, source]) => `create alias ${role} from ${source} in Alias`),
  'create alias primary from red in Alias for Brand 2 mode',
  'set neutral/white to foundation/white in Alias',
  'set neutral/black to foundation/black in Alias',
  'set border-width/none to scale/0 in Alias',
  'set border-width/small to scale/25 in Alias',
  'set border-width/medium to scale/50 in Alias',
  'set border-width/large to scale/100 in Alias',
  'set border-radius/none to scale/0 in Alias',
  'set border-radius/small to scale/50 in Alias',
  'set border-radius/medium to scale/100 in Alias',
  'set border-radius/large to scale/200 in Alias',

  // 3. Mapped — what components use, with light and dark modes.
  'create a collection called Mapped with modes Light and Dark',
  ...MAPPED.flatMap(([path, light, dark]) => [
    `set ${path} to ${light} in Mapped`,
    ...(dark !== light ? [`set ${path} to ${dark} in Mapped for Dark mode`] : [])
  ]),

  // 4. Responsive — sizes that change across devices.
  'create a collection called Responsive with modes Desktop and Mobile',
  ...TYPE_SCALE.flatMap(([group, ds, dl, ms, ml, ps]) => [
    `set ${group}/font-size to ${ds} in Responsive for Desktop mode`,
    `set ${group}/font-size to ${ms} in Responsive for Mobile mode`,
    `set ${group}/line-height to ${dl} in Responsive for Desktop mode`,
    `set ${group}/line-height to ${ml} in Responsive for Mobile mode`,
    `set ${group}/paragraph-spacing to ${ps} in Responsive`
  ]),
  'create a number variable device-size = 1440 in Responsive for Desktop mode',
  'create a number variable device-size = 440 in Responsive for Mobile mode',

  // 5. Text styles, every value bound to a variable.
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((h) =>
    `create text style headings/${h} with font family font-family/headings, weight font-weight/semi-bold, size ${h}/font-size, line height ${h}/line-height`),
  ...['x-small', 'small', 'medium', 'large'].flatMap((size) => [
    `create text style body/${size} with font family font-family/body, weight font-weight/regular, size paragraph/${size}/font-size, line height paragraph/${size}/line-height`,
    `create text style body/${size}-semi-bold with font family font-family/body, weight font-weight/semi-bold, size paragraph/${size}/font-size, line height paragraph/${size}/line-height`,
    `create text style body/${size}-link with font family font-family/body, weight font-weight/regular, size paragraph/${size}/font-size, line height paragraph/${size}/line-height, underline`
  ]),

  // 6. Scoping, so pickers only offer what makes sense.
  'hide Brand from publishing',
  'show Brand/scale in pickers',
  'scope border-width to stroke width',
  'scope border-radius to corner radius'
]
