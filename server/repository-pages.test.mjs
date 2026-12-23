import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
const require=createRequire(import.meta.url)
const {build}=require('esbuild'),{chromium}=require('playwright')
test('discovers nested pages, captures rectangular previews, deduplicates links and skips action routes', {timeout:60000}, async()=>{
  const visited=[]
  const server=createServer((req,res)=>{visited.push(req.url);res.setHeader('content-type','text/html');res.end(`<h1>${req.url==='/'?'Home':'Page '+req.url}</h1><a href="/">Home</a><a href="/products">Products</a><a href="/products#top">Duplicate</a><a href="/logout">Logout</a>${req.url==='/products'?'<a href="/products/details">Details</a>':''}`)})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const browser=await chromium.launch({headless:true,channel:process.env.SCOBE_TEST_BROWSER_CHANNEL || 'chrome'}).catch(error=>{server.close();throw error})
  const windows=[]
  globalThis.__repositoryPageWindow=class{
    constructor(){this.ready=browser.newPage({viewport:{width:1280,height:800}});windows.push(this);this.webContents={setWindowOpenHandler(){},on(){},session:{on(){},setPermissionRequestHandler(){}},stop(){},getURL:()=>this.url,executeJavaScript:async code=>(await this.ready).evaluate(code=>(0,eval)(code),code),capturePage:async()=>{const buffer=await(await this.ready).screenshot();return{resize:()=>({toDataURL:()=>`data:image/png;base64,${buffer.toString('base64')}`})}}}}
    async loadURL(url){const page=await this.ready;await page.goto(url);this.url=page.url()}
    destroy(){this.closed=true}
  }
  try{
    const output=await build({entryPoints:['src/main/repositoryPages.ts'],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'electron-adapter',setup(api){api.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'adapter'}));api.onLoad({filter:/.*/,namespace:'adapter'},()=>({contents:'export const BrowserWindow=globalThis.__repositoryPageWindow'}))}}]})
    const module={exports:{}};new Function('module','exports','require',output.outputFiles[0].text)(module,module.exports,require)
    const result=await module.exports.discoverRepositoryPages(`http://127.0.0.1:${server.address().port}/`)
    assert.deepEqual(result.pages.map(page=>page.path),['/','/products','/products/details'],JSON.stringify(result.skipped))
    assert.equal(result.pages[2].category,'products')
    assert.ok(result.pages.every(page=>page.thumbnail.startsWith('data:image/png;base64,')))
    assert.ok(!visited.includes('/logout'))
    assert.deepEqual(result.skipped,[]);assert.equal(result.limited,false)
    assert.ok(windows.every(window=>window.closed))
    const ui=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{RepositoryPages}from'./src/renderer/RepositoryPages';createRoot(document.getElementById('root')).render(React.createElement(RepositoryPages,{fileId:'fixture',systemId:'repo',repo:{provider:'github',repo:'test/repo'}}));`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'browser',format:'iife',write:false,jsx:'automatic'})
    const page=await browser.newPage({viewport:{width:1000,height:800}})
    await page.setContent('<style>:root{--sidebar:#eee;--line:#ddd;--text:#222;--muted:#777;--hover:#e8e8e8;--hover-2:#ddd}body{font:13px Arial}.prop-copy-link{min-height:30px;background:#e8e8e8;border:1px solid #ccc;border-radius:5px}</style><div id="root" style="width:280px"></div>')
    await page.addStyleTag({path:'src/renderer/designSystemSetup.css'})
    await page.evaluate(catalog=>{window.vanta={repositoryPages:async()=>catalog};window.placements=[];window.addEventListener('scobe:place-repository-pages',event=>window.placements.push(event.detail))},result)
    await page.addScriptTag({content:ui.outputFiles[0].text})
    await page.locator('.page-library-card').first().waitFor()
    // Grouped by section with a count, two cards a row: name, then path.
    assert.equal(await page.locator('.page-library-group h3', { hasText: 'Products' }).locator('span').textContent(), '2')
    assert.equal(await page.locator('.page-library-card').count(), 3)
    await page.getByRole('textbox',{name:'Search pages'}).fill('details')
    assert.equal(await page.locator('.page-library-card').count(),1)
    // One click selects the page and shows its details; Insert is what places it on the canvas.
    await page.locator('.page-library-card').click()
    const details=page.getByRole('dialog',{name:'Page details'})
    await details.waitFor()
    assert.equal(await page.evaluate(()=>window.placements.length),0,'selecting a page does not place it')
    await details.getByRole('button',{name:'Insert'}).click()
    await page.waitForFunction(()=>window.placements.length===1)
    assert.equal(await details.count(),0,'details close after inserting')
    assert.equal(await page.evaluate(()=>window.placements[0].pages[0].path),'/products/details')
    await page.getByRole('textbox',{name:'Search pages'}).fill('')
    await page.getByRole('button',{name:'Generate full flow'}).click()
    await page.waitForFunction(()=>window.placements.length===2)
    assert.equal(await page.evaluate(()=>window.placements[1].pages.length),3)
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));delete globalThis.__repositoryPageWindow}
})
