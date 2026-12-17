import test from 'node:test'
import assert from 'node:assert/strict'
import { render,templates } from './email/templates.mjs'
import { samples } from './email/preview.mjs'

const origin='https://studio.itsademo.app'
const url=kind=>origin+'/#'+kind+'='+encodeURIComponent('tok.en_1')
const escaped=link=>link.replaceAll('&','&amp;')

test('every email has a subject, both parts, its links and the brand',()=>{
  assert.deepEqual(Object.keys(samples).sort(),Object.keys(templates).sort())
  for (const [kind,data] of Object.entries(samples)) {
    const {subject,html,text}=render(kind,data)
    assert.ok(subject.length>10 && subject.length<80,kind+' subject length')
    assert.ok(html.startsWith('<!doctype html>'),kind+' html')
    for (const link of [data.url,data.retry].filter(Boolean)) {
      assert.ok(html.includes('href="'+escaped(link)+'"'),kind+' button link')
      assert.ok(text.includes(link),kind+' text link')
    }
    assert.ok(html.includes('Hi Sam,') && text.includes('Hi Sam,'),kind+' greeting')
    // Gmail clips messages over 102 KB and hides the rest behind a link.
    assert.ok(Buffer.byteLength(html)<60_000,kind+' size')
    assert.ok(!/<script|javascript:/i.test(html),kind+' script')
  }
})

test('account emails keep their link first in the text part',()=>{
  for (const kind of ['verify','reset']) {
    const {html,text}=render(kind,{name:'Sam',url:url(kind),origin})
    assert.ok(html.includes('href="'+url(kind)+'"'))
    // The account tests read the link from the first # in the text part.
    assert.equal(text.split('#')[1].split('\n')[0],kind+'=tok.en_1')
  }
})

test('names and project titles are escaped and optional',()=>{
  const {html,text}=render('verify',{name:'<img src=x onerror=alert(1)> Doe',url:url('verify'),origin})
  assert.ok(!html.includes('<img src=x'))
  assert.ok(html.includes('Hi &lt;img,'))
  assert.ok(text.includes('Hi <img,'))
  for (const name of ['',undefined,'   '])
    assert.ok(render('reset',{name,url:url('reset'),origin}).html.includes('Hi there,'))
  const ready=render('ready',{...samples.ready,project:'<b>Evil</b> & co'}).html
  assert.ok(!ready.includes('<b>Evil') && ready.includes('&lt;b&gt;Evil&lt;/b&gt; &amp; co'))
})

test('export emails show the length, the time and the reason',()=>{
  const ready=render('ready',{...samples.ready,seconds:48.4}).text
  assert.ok(ready.includes('Length: 48 s') && ready.includes('Finished: Dec 16, 2026 · 17:42 UTC'))
  const full=render('failed',{...samples.failed,reason:'storage'})
  assert.ok(full.text.includes('Not enough video storage') && full.text.includes('Free up space:'))
  assert.ok(render('failed',samples.failed).text.includes('JOB 7F3A21C0'))
})

test('links other than http and https are refused',()=>{
  assert.throws(()=>render('verify',{name:'A',url:'javascript:alert(1)',origin}),/http or https/)
  assert.throws(()=>render('nope',{}),/Unknown email/)
})

test('images and fonts come only from the asset origin',()=>{
  const {html}=render('verify',{name:'A',url:url('verify'),origin},{assets:'https://assets.example'})
  const sources=[...html.matchAll(/(?:src="|url\(')([^"']+)/g)].map(m=>new URL(m[1]).origin)
  assert.ok(sources.length>=4)
  assert.deepEqual([...new Set(sources)],['https://assets.example'])
})
