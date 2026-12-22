import assert from 'node:assert/strict'

// What the Claude, ChatGPT and Google reviews check on every tool.
export function storeReady(tools) {
  const names=tools.map(t=>t.name)
  for(const {name,title,description,annotations} of tools){
    assert.ok(name.length<=64,name)
    assert.ok(title&&annotations.title===title,name+' needs a title on the tool and in its annotations')
    for(const hint of ['readOnlyHint','destructiveHint','idempotentHint','openWorldHint'])
      assert.equal(typeof annotations[hint],'boolean',name+' needs '+hint)
    for(const other of names)assert.ok(!description.includes(other),name+' names the tool '+other)
  }
}
