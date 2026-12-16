const paths = {
  annotate:'M4 20l1-5L16 4a2.8 2.8 0 0 1 4 4L9 19l-5 1Zm10-14 4 4M4 4h6M4 9h2',
  type:'M4 8V4h16v4M12 4v16M8 20h8',
  callout:'M4 4h16v11H10l-5 5v-5H4ZM8 9h8',
  outline:'M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3Z',
  audio:'M3 10v4m4-9v14m5-17v20m5-15v10m4-7v4',
  music:'M9 18V6l12-3v12M9 10l12-3M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0m12-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo:'m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  split:'M12 3v18M8 6H3v12h5m8-12h5v12h-5',
  film:'M3 5h18v14H3zM7 5v14M17 5v14M3 10h4m10 0h4M3 14h4m10 0h4',
  mask:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M6 9h12v6H6zM9 9v6m3-6v6m3-6v6',
  link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  northeast:'M5 19 19 5M6 5h13v13',
  play:'M6 4 19 12 6 20Z',
  pause:'M6 5h3v14H6zm9 0h3v14h-3z',
  expand:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
  menu:'M3 6h18M3 12h18M3 18h18',
  close:'M5 5l14 14M19 5 5 19',
  terminal:'m4 5 7 7-7 7m9 0h7',
  script:'M6 3h8l5 5v13H5V3h1Zm7 0v6h6M9 13h6m-6 4h4',
  record:'M5 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1Zm12 5 5-3v10l-5-3',
  repeat:'M21 11a9 9 0 0 0-15.5-5L3 9m0-6v6h6m-6 4a9 9 0 0 0 15.5 5l2.5-3m0 6v-6h-6',
  plus:'M12 4v16M4 12h16',
  check:'m4 12 5 5L20 6',
  code:'m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  down:'m6 9 6 6 6-6', up:'m6 15 6-6 6 6',
  delete:'M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  upload:'M12 15V3M7 8l5-5 5 5M4 16v5h16v-5',
  folder:'M2 6a2 2 0 0 1 2-2h6l2 3h8a2 2 0 0 1 2 2v11H2Z',
  frame:'M3 3h18v18H3zM7 7h10v10H7Z',
  zoom:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2 6 6 6M6 10h8m-4-4v8',
  voice:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1m-7 8v4',
  captions:'M2 5h20v14H2zM10 10H6v4h4m8-4h-4v4h4',
  cursor:'M5 3l15 10-7 1 4 6-3 2-4-7-5 5Z',
  back:'M20 12H4m6-6-6 6 6 6'
}
export function icon(name) {
  const fill = ['play','pause'].includes(name) ? 'currentColor' : 'none'
  return `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="${fill}" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}
for (const el of document.querySelectorAll('[data-icon]')) el.outerHTML = icon(el.dataset.icon)
for (const btn of document.querySelectorAll('[data-dialog]')) {
  btn.onclick = () => document.getElementById(btn.dataset.dialog).showModal()
}
for (const btn of document.querySelectorAll('.close')) btn.onclick = () => btn.closest('dialog').close()
