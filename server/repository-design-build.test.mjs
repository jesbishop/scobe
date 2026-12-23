import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, writeFile, readFile, mkdir, stat, utimes } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')

test('design builds preserve interaction, merge edits, survive reload and restore versions', async () => {
  const result = await build({entryPoints:['src/main/repositoryDesignBuild.ts'], bundle:true, platform:'node', format:'cjs', write:false})
  const module = {exports:{}}
  new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
  const {buildRepositoryDesign, repositoryVersions} = module.exports
  const root = await mkdtemp(path.join(os.tmpdir(),'scobe-design-build-'))
  const entry = path.join(root,'index.html')
  await writeFile(entry, '<html><head></head><body><button id="save" onclick="this.dataset.clicks=String(Number(this.dataset.clicks||0)+1)">Save</button><h1>Original</h1></body></html>')
  const browser = await chromium.launch({channel:'chrome',headless:true})
  try {
    const page = await browser.newPage()
    await page.setContent(await readFile(entry,'utf8'))
    assert.equal(await page.locator('h1').textContent(),'Original')
    const first = await buildRepositoryDesign(root,[{selector:'h1',css:{color:'rgb(255, 0, 0)'},text:'Built title'}])
    await page.setContent(await readFile(entry,'utf8'))
    assert.equal(await page.locator('h1').textContent(),'Built title')
    assert.equal(await page.locator('h1').evaluate(el=>getComputedStyle(el).color),'rgb(255, 0, 0)')
    await page.locator('button').click()
    assert.equal(await page.locator('button').getAttribute('data-clicks'),'1')
    await buildRepositoryDesign(root,[{selector:'button',css:{'border-radius':'20px'}}])
    await page.setContent(await readFile(entry,'utf8'))
    assert.equal(await page.locator('h1').textContent(),'Built title')
    assert.equal(await page.locator('button').evaluate(el=>getComputedStyle(el).borderRadius),'20px')
    await buildRepositoryDesign(root,[],first.id)
    await page.setContent(await readFile(entry,'utf8'))
    assert.notEqual(await page.locator('button').evaluate(el=>getComputedStyle(el).borderRadius),'20px')
    assert.equal((await repositoryVersions(root)).length,4)
    const before = await readFile(entry,'utf8')
    await assert.rejects(buildRepositoryDesign(root,[{selector:'h1',css:{color:'red;display:none'}}]))
    assert.equal(await readFile(entry,'utf8'),before)
    const next = await mkdtemp(path.join(os.tmpdir(),'scobe-next-build-'))
    await mkdir(path.join(next,'app'))
    await writeFile(path.join(next,'app/layout.tsx'),'export default function Layout({children}) { return <html><body>{children}</body></html> }')
    await buildRepositoryDesign(next,[{selector:'h1',css:{color:'red'}}])
    await build({entryPoints:[path.join(next,'app/layout.tsx')],loader:{'.tsx':'tsx'},write:false})
    const layout=path.join(next,'app/layout.tsx')
    assert.match(await readFile(layout,'utf8'),/src="\/__scobe-design.js"/)
    await utimes(layout,new Date(1000000),new Date(1000000))
    const beforeTime=(await stat(layout)).mtimeMs
    await buildRepositoryDesign(next,[{selector:'h1',css:{color:'blue'}}])
    assert.equal((await stat(layout)).mtimeMs,beforeTime,'subsequent builds must not rewrite the Next route layout')
    assert.match(await readFile(path.join(next,'public/__scobe-design.js'),'utf8'),/blue/)

  } finally { await browser.close() }
})

test('page-scoped edits follow navigation and reset cleanly when restored', async () => {
  const result = await build({entryPoints:['src/main/repositoryDesignBuild.ts'], bundle:true, platform:'node', format:'cjs', write:false})
  const module = {exports:{}}
  new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
  const {repositoryRuntime} = module.exports
  const browser = await chromium.launch({channel:'chrome',headless:true})
  try {
    const page = await browser.newPage()
    await page.route('http://scobe.test/**', route => route.fulfill({contentType:'text/html',body:'<html><head></head><body><h1>Original</h1></body></html>'}))
    await page.goto('http://scobe.test/one')
    await page.evaluate(repositoryRuntime([
      {selector:'h1',pathname:'/one',css:{color:'rgb(255, 0, 0)'},text:'Page one'},
      {selector:'h1',pathname:'/two',css:{color:'rgb(0, 0, 255)'},text:'Page two'}
    ]))
    assert.equal(await page.locator('h1').textContent(),'Page one')
    await page.evaluate(() => history.pushState({},'', '/two'))
    assert.equal(await page.locator('h1').textContent(),'Page two')
    assert.equal(await page.locator('h1').evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 255)')
    await page.evaluate(() => history.replaceState({},'', '/three'))
    assert.equal(await page.locator('h1').textContent(),'Original')
    await page.evaluate(() => history.pushState({},'', '/one'))
    assert.equal(await page.locator('h1').textContent(),'Page one')
    await page.evaluate(repositoryRuntime([]))
    assert.equal(await page.locator('h1').textContent(),'Original')
    assert.notEqual(await page.locator('h1').evaluate(el=>getComputedStyle(el).color),'rgb(255, 0, 0)')
  } finally { await browser.close() }
})

test('Build writes project code served after a genuine page reload', async () => {
  const {createServer} = await import('node:http')
  const result=await build({entryPoints:['src/main/repositoryDesignBuild.ts'],bundle:true,platform:'node',format:'cjs',write:false})
  const module={exports:{}}
  new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
  const root=await mkdtemp(path.join(os.tmpdir(),'scobe-live-build-'))
  await writeFile(path.join(root,'index.html'),'<html><head></head><body><h1>Before build</h1><button onclick="this.textContent=\'Clicked\'">Try me</button></body></html>')
  const server=createServer(async (_req,res)=>{res.setHeader('Content-Type','text/html');res.end(await readFile(path.join(root,'index.html'),'utf8'))})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try {
    const page=await browser.newPage()
    await page.goto('http://127.0.0.1:'+server.address().port+'/')
    assert.equal(await page.locator('h1').textContent(),'Before build')
    await module.exports.buildRepositoryDesign(root,[{selector:'h1',pathname:'/',css:{color:'rgb(0, 128, 0)'},text:'Saved in the project'}])
    assert.match(await readFile(path.join(root,'.scobe/design.js'),'utf8'),/Saved in the project/)
    await page.reload()
    assert.equal(await page.locator('h1').textContent(),'Saved in the project')
    assert.equal(await page.locator('h1').evaluate(el=>getComputedStyle(el).color),'rgb(0, 128, 0)')
    await page.getByRole('button',{name:'Try me'}).click()
    assert.equal(await page.locator('button').textContent(),'Clicked')
    await page.reload()
    assert.equal(await page.locator('h1').textContent(),'Saved in the project')
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve))}
})

test('design builds reach an Electron app through its renderer script entry, not its CSP-guarded HTML', async () => {
  const result = await build({entryPoints:['src/main/repositoryDesignBuild.ts'], bundle:true, platform:'node', format:'cjs', write:false})
  const module = {exports:{}}
  new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
  const {buildRepositoryDesign} = module.exports
  const root = await mkdtemp(path.join(os.tmpdir(),'scobe-design-build-electron-'))
  await mkdir(path.join(root,'src/renderer'),{recursive:true})
  await writeFile(path.join(root,'src/renderer/index.html'),'<html><head><meta http-equiv="Content-Security-Policy" content="script-src \'self\'"></head><body><script type="module" src="./main.tsx"></script></body></html>')
  await writeFile(path.join(root,'src/renderer/main.tsx'),"import './app'\n")
  await buildRepositoryDesign(root,[{selector:'h1',css:{color:'rgb(255, 0, 0)'}}])
  assert.match(await readFile(path.join(root,'src/renderer/main.tsx'),'utf8'),/^import '\.\.\/\.\.\/\.scobe\/design\.js'/)
  assert.doesNotMatch(await readFile(path.join(root,'src/renderer/index.html'),'utf8'),/scobe-design/)
  assert.match(await readFile(path.join(root,'.scobe/design.js'),'utf8'),/rgb\(255, 0, 0\)/)
})

test('Build writes shader fills into the live page via the Paper shader runtime', async () => {
  const result = await build({entryPoints:['src/main/repositoryDesignBuild.ts'], bundle:true, platform:'node', format:'cjs', write:false, external:['electron']})
  const module = {exports:{}}
  new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
  const {buildRepositoryDesign} = module.exports
  const root = await mkdtemp(path.join(os.tmpdir(),'scobe-design-build-shader-'))
  const entry = path.join(root,'index.html')
  await writeFile(entry, '<html><head></head><body><section class="hero"><h1>Title</h1></section></body></html>')
  await buildRepositoryDesign(root, [{
    selector: 'section.hero',
    css: { 'background-color': 'transparent' },
    shader: {
      shader: 'mesh-gradient',
      colors: ['#e0eaff', '#241d9a', '#f75092'],
      opacity: 1,
      speed: 1,
      params: { distortion: 0.8, swirl: 0.5, scale: 1, rotation: 0, offsetX: 0, offsetY: 0 }
    }
  }])
  const html = await readFile(entry, 'utf8')
  assert.match(html, /data-scobe-shader-runtime/)
  assert.match(html, /\.scobe\/shader-runtime\.js/)
  assert.match(html, /mesh-gradient/)
  const runtime = await readFile(path.join(root, '.scobe', 'shader-runtime.js'), 'utf8')
  assert.match(runtime, /ScobeShaderRuntime/)
  assert.match(runtime, /ShaderMount/)
  const design = await readFile(path.join(root, '.scobe', 'design.js'), 'utf8')
  assert.match(design, /ScobeShaderRuntime/)
  assert.match(design, /mesh-gradient/)
})
