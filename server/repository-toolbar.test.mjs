import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')

test('repository toolbar switches preview, displays pending edits and stays above the canvas toolbar', async () => {
  const output = await build({stdin:{contents:`
    import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
    import {RepositoryPageToolbar} from './src/renderer/RepositoryPageToolbar';
    function App(){ const [live,setLive]=useState(false); const [changes,setChanges]=useState(['Heading color','Card spacing']);
      const mark=name=>window.lastAction=name;
      return <RepositoryPageToolbar size={{width:1280,height:800}} onResize={()=>{}} onOpenAgent={()=>{}} live={live} busy="" changes={changes} onToggle={()=>setLive(!live)} onSelect={()=>mark('select')} onExtract={element=>mark(element?'element':'page')} onFullscreen={()=>mark('fullscreen')} onCompare={()=>mark('compare')} onDiscard={()=>setChanges([])} onBuild={()=>{mark('build');setChanges([])}} onBranch={()=>mark('branch')}/> }
    createRoot(document.getElementById('root')).render(<App/>);
  `,loader:'tsx',resolveDir:process.cwd()},bundle:true,platform:'browser',format:'iife',write:false,loader:{'.css':'empty'},jsx:'automatic'})
  const browser = await chromium.launch({channel:'chrome',headless:true})
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}})
    await page.setContent('<html><head></head><body style="margin:0;background:#e7e7e7;font-family:Arial"><div id="root"></div><div class="canvas-toolbar-stack" style="position:fixed;bottom:20px;left:50%;transform:translateX(-50%);width:500px;height:44px;background:#fafafa;border-radius:12px"></div></body></html>')
    await page.addStyleTag({content:await readFile('src/renderer/repositoryPageToolbar.css','utf8')})
    await page.addScriptTag({content:output.outputFiles[0].text})
    await page.getByRole('button',{name:'Play live preview',exact:true}).click()
    await page.getByRole('button',{name:'Stop preview and design',exact:true}).click()
    await page.getByRole('button',{name:'2 pending edits'}).click()
    assert.equal(await page.getByText('Heading color',{exact:true}).count(),1)
    await page.getByRole('button',{name:'Snapshot',exact:true}).click()
    await page.getByRole('button',{name:'Snapshot page',exact:true}).click()
    assert.equal(await page.evaluate(()=>window.lastAction),'page')
    const box=await page.getByRole('toolbar',{name:'Repository page'}).boundingBox()
    const lower=await page.locator('.canvas-toolbar-stack').boundingBox()
    assert.ok(box.y+box.height<=lower.y-7)
    assert.ok(box.x>=0 && box.x+box.width<=1440)
    if(process.env.SCOBE_TOOLBAR_SCREENSHOT) await page.screenshot({path:process.env.SCOBE_TOOLBAR_SCREENSHOT})
    await page.getByRole('button',{name:'Build',exact:true}).click()
    assert.equal(await page.evaluate(()=>window.lastAction),'build')
    assert.equal(await page.getByRole('button',{name:'Build',exact:true}).isDisabled(),true)
  } finally { await browser.close() }
})
