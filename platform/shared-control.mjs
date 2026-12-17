import { requireThat } from './jobs.mjs'

// One key per take. The remaining TTL is a common clock on every API
// instance. Never extend the deadline when frames or inputs arrive.
// Atomically replace the latest screen and drain inputs once, in order.
const exchange=`
local k = KEYS[1]
local ttl = redis.call('pttl', k)
local publish = ARGV[1] == 'publish'
local listen = ARGV[1] == 'listen'
if ttl < 0 then
  if listen then return false end
  if not publish then return {} end
  if ARGV[3] ~= '1' then return false end
  ttl = 190000
  redis.call('hset', k, 'key', ARGV[2], 'seen', ttl, 'seq', 0)
  redis.call('pexpire', k, ttl)
end
if tonumber(redis.call('hget', k, 'seen')) - ttl >= 20000 then
  redis.call('del', k)
  return false
end
local key = redis.call('hget', k, 'key')
local seq = tonumber(redis.call('hget', k, 'seq'))
local count = tonumber(redis.call('hget', k, 'count') or '0')
if publish or listen then
  if key ~= ARGV[2] then return false end
  if publish then
    if tonumber(ARGV[3]) <= seq then return false end
    redis.call('hset', k, 'seq', ARGV[3], 'screen', ARGV[4])
  elseif seq ~= tonumber(ARGV[3]) then return false end
  if count > 0 then redis.call('hset', k, 'count', 0) end
  local inputs = {}
  for n = 1,count do
    inputs[n] = redis.call('hget', k, 'input' .. n)
    redis.call('hdel', k, 'input' .. n)
  end
  return inputs
end
if ARGV[3] ~= '' then
  local previous = tonumber(redis.call('hget', k, 'inputSeq') or '0')
  if count >= 4 or tonumber(ARGV[3]) ~= previous + 1 then return false end
  redis.call('hset', k, 'inputSeq', ARGV[3], 'count', count + 1, 'input' .. (count + 1), ARGV[4])
end
redis.call('hset', k, 'seen', ttl)
if seq > tonumber(ARGV[2]) then return {key,redis.call('hget', k, 'screen')} end
return {key}
`

export function sharedControl(cache) {
  const name=id=>cache.name('preview',id)
  async function send(id,action,value,envelope) {
    const result=await cache.run(client=>client.eval(exchange,{keys:[name(id)],
      arguments:[action,String(value),envelope?String(envelope.seq):'',envelope?JSON.stringify(envelope):'']}))
    requireThat(Array.isArray(result),409,'Private preview expired. Open a new private browser.')
    return result
  }
  return {
    drop:id=>cache.run(client=>client.del(name(id))),
    async publish(id,key,screen) {
      const inputs=await send(id,'publish',key,screen)
      return {inputs:inputs.map(text=>JSON.parse(text))}
    },
    async listen(id,key,seq) {
      const inputs=await send(id,'listen',key,{seq})
      return {inputs:inputs.map(text=>JSON.parse(text))}
    },
    async poll(id,state,after,input) {
      const [key,screen]=await send(id,'poll',after,input)
      if (!key) {
        requireThat(!input,409)
        return {state}
      }
      return {state,key,screen:screen?JSON.parse(screen):null}
    }
  }
}
