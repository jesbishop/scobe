import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')

test('before/after slider wipes between the original page and your edits', async () => {
  const before = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="red"/></svg>')
  const output = await build({stdin:{contents:`
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {RepositoryCompareSlider} from './src/renderer/RepositoryCompareSlider';
    createRoot(document.getElementById('root')).render(<div style={{position:'relative',width:800,height:500,background:'blue'}}>
      <RepositoryCompareSlider rect={{x:0,y:0,width:800,height:500}} zoom={1} before={${JSON.stringify(before)}} beforeLabel="Library"/></div>);
  `,loader:'tsx',resolveDir:process.cwd()},bundle:true,platform:'browser',format:'iife',write:false,loader:{'.css':'empty'},jsx:'automatic'})
  const browser = await chromium.launch({channel:'chrome',headless:true})
  try {
    const page = await browser.newPage({viewport:{width:900,height:600}})
    await page.setContent('<html><body style="margin:0"><div id="root"></div></body></html>')
    await page.addStyleTag({content:await readFile('src/renderer/repositoryCompareSlider.css','utf8')})
    await page.addScriptTag({content:output.outputFiles[0].text})
    const handle = page.getByRole('slider',{name:/compare the original/})
    assert.equal(await handle.getAttribute('aria-valuenow'),'50')
    assert.equal(await page.getByText('Library',{exact:true}).count(),1)
    assert.equal(await page.getByText('Your edits',{exact:true}).count(),1)
    const color = (x) => page.evaluate(([x]) => document.elementsFromPoint(x, 250).some(el => el.tagName === 'IMG'), [x])
    // The original covers the left half only; the edits (underneath) show on the right.
    const clip = () => page.locator('.repo-compare-before').evaluate(el => el.style.clipPath)
    assert.equal(await clip(), 'inset(0px 50% 0px 0px)')
    const box = await handle.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(200, 250, {steps:5})
    await page.mouse.up()
    assert.equal(await handle.getAttribute('aria-valuenow'),'25')
    assert.equal(await clip(), 'inset(0px 75% 0px 0px)')
    await handle.focus(); await page.keyboard.press('ArrowRight')
    assert.equal(await handle.getAttribute('aria-valuenow'),'27')
    // Only the handle takes the pointer: edits underneath stay reachable.
    assert.equal(await page.locator('.repo-compare').evaluate(el => getComputedStyle(el).pointerEvents),'none')
    if (process.env.SCOBE_COMPARE_SCREENSHOT) await page.screenshot({path:process.env.SCOBE_COMPARE_SCREENSHOT})
    void color
  } finally { await browser.close() }
})
