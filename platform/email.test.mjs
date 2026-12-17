import test from 'node:test'
import assert from 'node:assert/strict'
import { render,templates } from './email/templates.mjs'

const origin='https://studio.itsademo.app'
const url=kind=>origin+'/#'+kind+'='+encodeURIComponent('tok.en_1')

test('every email has a subject, both parts, the link and the brand',()=>{
  for (const kind of Object.keys(templates)) {
    const {subject,html,text}=render(kind,{name:'Sam Rivera',url:url(kind),origin})
    assert.ok(subject.length>10 && subject.length<70,kind+' subject length')
    assert.ok(html.startsWith('<!doctype html>'),kind+' html')
    assert.ok(html.includes('href="'+url(kind)+'"'),kind+' button link')
    assert.ok(html.includes('Hi Sam,') && text.includes('Hi Sam,'),kind+' greeting')
    // Gmail clips messages over 102 KB and hides the rest behind a link.
    assert.ok(Buffer.byteLength(html)<60_000,kind+' size')
    // The account tests read the link from the first # in the text part.
    assert.equal(text.split('#')[1].split('\n')[0],kind+'=tok.en_1')
    assert.ok(!/<script|javascript:/i.test(html),kind+' script')
  }
})

test('names are escaped and optional',()=>{
  const {html,text}=render('verify',{name:'<img src=x onerror=alert(1)> Doe',url:url('verify'),origin})
  assert.ok(!html.includes('<img src=x'))
  assert.ok(html.includes('Hi &lt;img,'))
  assert.ok(text.includes('Hi <img,'))
  for (const name of ['',undefined,'   '])
    assert.ok(render('reset',{name,url:url('reset'),origin}).html.includes('Hi there,'))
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
