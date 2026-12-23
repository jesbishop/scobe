import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const output = await build({
  stdin: { contents: "export * from './src/shared/designSystemCommands'; export * from './src/shared/designSystemOps'; export * from './src/shared/courseDesignSystem'; export * from './src/shared/variables'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', write: false
})
const module = { exports: {} }
new Function('module', 'exports', 'require', output.outputFiles[0].text)(module, module.exports, require)
const { parseDesignRequest, runDesignOp, resolveTextStyleBindings, COURSE_TOKEN_STEPS, emptyVariables, resolveVariable, findVariable, findCollection, generateColorScale } = module.exports

/** Runs the course the way Jev would: one plain request at a time. */
function buildCourse() {
  let state = emptyVariables()
  const styles = []
  for (const step of COURSE_TOKEN_STEPS) {
    const op = parseDesignRequest(step)
    assert.ok(op, `Jev should understand: “${step}”`)
    if (op.kind === 'text-style') {
      styles.push({ name: op.spec.name, values: op.spec.values, bindings: resolveTextStyleBindings(state, op.spec) })
      continue
    }
    state = runDesignOp(state, op).state
  }
  return { state, styles }
}

test('color scales follow the course method (opacity over white and black)', () => {
  const scale = generateColorScale('#7F56D9')
  assert.equal(scale[500], '#7F56D9')
  assert.equal(scale[50].length, 7)
  // Lighter steps get lighter, darker steps get darker.
  const lum = (hex) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16)
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800].map((s) => lum(scale[s]))
  assert.ok(steps.every((v, i) => i === 0 || v < steps[i - 1]), 'each step is darker than the one before')
})

test('every course step parses and builds the three-tier tokens', () => {
  const { state } = buildCourse()
  const names = state.collections.map((c) => c.name)
  assert.deepEqual(names, ['Brand', 'Alias', 'Mapped', 'Responsive'])
  const modes = (name) => findCollection(state, name).modes.map((m) => m.name)
  assert.deepEqual(modes('Alias'), ['Brand 1', 'Brand 2'])
  assert.deepEqual(modes('Mapped'), ['Light', 'Dark'])
  assert.deepEqual(modes('Responsive'), ['Desktop', 'Mobile'])
  const brand = findCollection(state, 'Brand')
  assert.equal(state.variables.filter((v) => v.collectionId === brand.id && v.type === 'color').length, 6 * 9 + 2)
  // Brand scale numbers.
  assert.equal(resolveVariable(state, findVariable(state, 'Brand/scale/1100').id), 64)
})

test('aliases resolve through the tiers and brands', () => {
  const { state } = buildCourse()
  const alias = findCollection(state, 'Alias')
  const primary = findVariable(state, 'Alias/primary/default')
  const purple500 = resolveVariable(state, findVariable(state, 'Brand/purple/500').id)
  const red500 = resolveVariable(state, findVariable(state, 'Brand/red/500').id)
  assert.deepEqual(resolveVariable(state, primary.id, alias.modes[0].id), purple500)
  assert.deepEqual(resolveVariable(state, primary.id, alias.modes[1].id), red500, 'Brand 2 swaps the primary color')
  // Mapped → Alias → Brand, per mode.
  const mapped = findCollection(state, 'Mapped')
  const action = findVariable(state, 'Mapped/surface/action')
  assert.deepEqual(resolveVariable(state, action.id, mapped.modes[0].id), purple500)
  const headings = findVariable(state, 'Mapped/text/headings')
  const light = resolveVariable(state, headings.id, mapped.modes[0].id)
  const dark = resolveVariable(state, headings.id, mapped.modes[1].id)
  assert.notDeepEqual(light, dark, 'dark mode inverts the neutrals')
  assert.equal(resolveVariable(state, findVariable(state, 'Alias/border-radius/large').id), 8)
  assert.equal(resolveVariable(state, findVariable(state, 'Alias/border-width/small').id), 1)
})

test('responsive sizes change by device, paragraphs stay put', () => {
  const { state } = buildCourse()
  const responsive = findCollection(state, 'Responsive')
  const [desktop, mobile] = responsive.modes
  const h1 = findVariable(state, 'Responsive/h1/font-size')
  assert.equal(resolveVariable(state, h1.id, desktop.id), 60)
  assert.equal(resolveVariable(state, h1.id, mobile.id), 48)
  const body = findVariable(state, 'Responsive/paragraph/medium/font-size')
  assert.equal(resolveVariable(state, body.id, desktop.id), resolveVariable(state, body.id, mobile.id))
  assert.equal(resolveVariable(state, findVariable(state, 'device-size').id, mobile.id), 440)
})

test('text styles are fully bound to variables', () => {
  const { state, styles } = buildCourse()
  assert.equal(styles.length, 6 + 12)
  const h1 = styles.find((s) => s.name === 'headings/h1')
  assert.deepEqual(Object.keys(h1.bindings).sort(), ['fontFamily', 'fontSize', 'fontStyle', 'lineHeight'])
  assert.equal(resolveVariable(state, h1.bindings.fontSize), 60)
  assert.equal(resolveVariable(state, h1.bindings.fontStyle), 'Semi Bold')
  assert.equal(styles.find((s) => s.name === 'body/medium-link').values.textDecoration, 'underline')
})

test('scoping hides brand values and limits borders', () => {
  const { state } = buildCourse()
  assert.ok(findVariable(state, 'Brand/purple/500').hiddenFromPublishing)
  assert.ok(!findVariable(state, 'Brand/scale/400').hiddenFromPublishing, 'the scale stays available')
  assert.deepEqual(findVariable(state, 'Alias/border-radius/medium').scopes, ['Corner radius'])
  assert.deepEqual(findVariable(state, 'Alias/border-width/medium').scopes, ['Stroke width'])
})

test('everyday phrasings Jev will hear', () => {
  const cases = [
    ['make a new collection named Tokens', 'collection'],
    ['add a mode called Tablet to Responsive', 'modes'],
    ['rename the Brand 1 mode to Coke in Alias', 'rename-mode'],
    ['apply surface/action to the fill', 'bind'],
    ['bind border-radius/medium to the corner radius', 'bind'],
    ['use scale/300 for the padding', 'bind'],
    ['set text/headings to neutral/900 in Mapped for Dark mode', 'variable'],
    ['create a color variable brand/accent = #FF00AA', 'variable'],
    ['scope surface to frame fill and shape fill', 'scope']
  ]
  for (const [text, kind] of cases) assert.equal(parseDesignRequest(text)?.kind, kind, text)
  assert.equal(parseDesignRequest('bind border-radius/medium to the corner radius').spec.field, 'radius')
  assert.equal(parseDesignRequest('use scale/300 for the padding').spec.field, 'layout.padding')
})
