const get=id=>document.getElementById(id)
document.querySelector('a[href="#missing-help"]').addEventListener('click',()=>{get('missing-help').open=true})
function update() {
  const photos=get('photo').checked
  get('headphones').toggleAttribute('hidden',!photos)
  get('missing').hidden=photos
  get('amount').textContent=get('price').checked?'$89':'Price unavailable'
}
get('sample').addEventListener('change',update)
update()
get('sample').hidden=false
