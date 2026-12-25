import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
globalThis.window={}
for(const name of ['DOMMatrix','ImageData','Path2D'])globalThis[name]??=class{}
await import('../public/reader/import.mjs')
const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8')
for(const [,method] of source.matchAll(/window\.arenaPDF\.(\w+)/g))
 assert.equal(typeof window.arenaPDF[method],'function',method)
const parts=[[0,0,80,20],[0,20,40,20],[40,20,40,20],[0,40,40,20],[40,40,40,20]]
const box=[10,10,80,60]
assert(window.arenaPDF.validParts(box,parts))
assert(!window.arenaPDF.validParts(box,[...parts.slice(0,4),parts[3]]))
console.log('PDF draft and redraw methods available and crop validation passed')
