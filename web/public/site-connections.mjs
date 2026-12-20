const get=id=>document.getElementById(id)
document.querySelector('a[href="#missing-help"]').addEventListener('click',()=>{get('missing-help').open=true})
function update() {
  const photos=get('photo').checked
  get('headphones').toggleAttribute('hidden',!photos)
  get('missing').hidden=photos
  get('amount').textContent=get('price').checked?'$89':'Price unavailable'
  const missing=[]
  if(!get('price').checked)missing.push('App data (API) for prices at api.shop.example')
  if(!photos)missing.push('Pictures at images.shop.example')
  get('site-clue').textContent=missing.length?'In the blocked list, look for '+missing.join(' and ')+'.':'The sample has its price and photo. No more sites are needed.'
}
get('sample').addEventListener('change',update)
update()
get('sample').hidden=false
