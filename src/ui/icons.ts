const icons = {
  ridge:'M1 19 9 5l4 7 3-4 7 11ZM5 12l4-1 2 4 2-3 4 2 1-2',
  north:'M12 2v20M2 12h20M12 5l5 12-5-3-5 3Z',
  left:'M15 5l-7 7 7 7', right:'m9 5 7 7-7 7',
  arrow:'M3 12h17m-7-7 7 7-7 7',
  back:'M21 12H4m7-7-7 7 7 7',
  close:'M5 5l14 14M19 5 5 19',
  check:'m4 12 5 5L20 6',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  up:'m5 15 7-7 7 7',down:'m5 9 7 7 7-7',
  pack:'M8 6V5a4 4 0 0 1 8 0v1M5 11a7 7 0 0 1 14 0v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM5 13H2v6h3m14-6h3v6h-3M8 21v-7h8v7M10 9h4',
  cup:'M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3c0 5 1 7 5 7m9-7h4c0 5-1 7-5 7m-4 2v4m-5 3h10m-8 0v-3h6v3',
  group:'M9 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7ZM2 20c0-4 2-6 7-6s7 2 7 6m-.5-16a3.5 3.5 0 0 1 0 7m3 3c2 .7 3.5 2.1 3.5 5',
  menu:'M4 6h16M4 12h12M4 18h16',
  settings:'M3 6h4m4 0h10M3 12h12m4 0h2M3 18h6m4 0h8M7 4h4v4H7zm8 6h4v4h-4zm-6 6h4v4H9z',
  journal:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14m-7-9h4m6 0h4',
  map:'m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2ZM9 3v15m6-12v15',
  watch:'M8 5l1-3h6l1 3m-8 14 1 3h6l1-3M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0ZM12 8v4l3 2m5-4v4',
  volume:'M3 9h4l5-4v14l-5-4H3Zm12-1q4 4 0 8m3-11q7 7 0 14',
  mute:'M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m-6 0 6-6',
  pause:'M7 5h3v14H7zm7 0h3v14h-3z', play:'m7 4 12 8-12 8Z',
  wind:'M3 8h11a3 3 0 1 0-3-3M2 12h17a2 2 0 1 1-2 2M5 16h6a3 3 0 1 1-3 3',
  heat:'M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0ZM12 8v10m5-13h3m-3 4h2',
  heart:'M2 12h5l2-5 3 10 2-5h8M3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3m-2 6-7 6-7-6',
  droplet:'M12 2C8 8 5 11 5 15a7 7 0 0 0 14 0c0-4-3-7-7-13ZM8 15q0 3 3 3',
  food:'M5 11c-2-2-2-6 2-7a5 5 0 0 1 5 0 5 5 0 0 1 5 0c4 1 4 5 2 7v9H5Zm4-5v3m5-3v3',
  bolt:'m14 2-9 12h6l-1 8 9-13h-6Z',
  tent:'M2 20h20L12 5Zm6 0 4-9 4 9M10 2l2 3 2-3',
  oxygen:'M9 5h6v2q3 1 3 5v9H6v-9q0-4 3-5ZM9 2h6m-3 0v3m-6 8h12M9 17h2',
  flag:'M5 22V3m0 1 13-1-2 5 3 5H5',
  camera:'M3 7h5l2-3h4l2 3h5v13H3Zm5 6a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
  eye:'M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
  walk:'M13 3a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm-7 9 2-4 5-1-3 7 5 2v6m-5-8-3 7m6-14 2 4 4 1',
  rope:'M16 3c-4-2-9 2-8 7l1 5c1 5 7 7 10 3 1-1 1-4 0-5m-2-5-1-5M9 15l8-7m-8 7c-3-1-5-1-6 1-2 3 2 6 4 4l9-9',
  low:'M15 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM6 14l5-6 4 4h5M6 14l7 1-3 5h5m-8-6-4 4 3 3',
  rotate:'M3 6v5h5M3 11a9 9 0 1 1 2 7M13 7l4 9-5-2-4 2Z',
  route:'M4 16a3 3 0 1 0 0 6 3 3 0 1 0 0-6Zm13-14a3 3 0 1 0 0 6 3 3 0 1 0 0-6ZM7 19h9c5 0 5-7 0-7H8c-5 0-5-7 0-7h6',
  timer:'M4 13a8 8 0 1 0 16 0 8 8 0 1 0-16 0ZM9 2h6m-3 0v3m0 8 4-4m2-2 2-2',
  save:'M4 3h12l5 5v13H4ZM8 3v6h7V3M8 21v-8h9v8',
  signal:'M4 11a8 8 0 0 1 16 0M7 11a5 5 0 0 1 10 0m-4 0a1 1 0 1 0-2 0 1 1 0 1 0 2 0Zm-1 1L8 22m4-10 4 10M9 19h6',
  sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  focus:'M2 9V4h5m10 0h5v5M2 15v5h5m10 0h5v-5M9 12h6m-3-3v6',
  bag:'M4 7h16l1 14H3ZM9 9V5a3 3 0 1 1 6 0v4m-7 4h8',
  help:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm6-3a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01',
  alert:'M12 3 2 21h20ZM12 9v5m0 3h.01',
  star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  home:'M2 11 12 3l10 8m-17-2v12h5v-7h4v7h5V9',
  radio:'M3 5h18v16H3Zm1 0 13-4M7 14a4 4 0 1 0 8 0 4 4 0 1 0-8 0Zm10-4h1m-1 4h1',
  coin:'M3 9a6 4 0 1 0 12 0 6 4 0 1 0-12 0Zm0 0v5c0 2.200 2.700 4 6 4m6-9v2m-6 4a6 4 0 1 0 12 0 6 4 0 1 0-12 0Zm0 0v3c0 2.200 2.700 4 6 4s6-1.800 6-4v-3',
  lock:'M5 11h14v10H5ZM8 11V7a4 4 0 0 1 8 0v4m-4 4v3',
  coat:'M8 3 3 7v7h3v7h12v-7h3V7l-5-4c-1 3-7 3-8 0Zm4 3v15M6 11h12M6 16h12',
  axe:'M4 8c5-5 12-5 17-1-5-1-9 0-11 3M12 8 5 21M9 6l5 3',
  layers:'m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  target:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0Zm8-10v5m0 10v5M2 12h5m10 0h5',
  brain:'M12 4v16M12 6c-2-4-7-2-7 2-4 2-3 7 0 8 0 4 5 5 7 2m0-12c2-4 7-2 7 2 4 2 3 7 0 8 0 4-5 5-7 2M8 10c2 0 2 2 4 2m4 2c-2 0-2-2-4-2',
  battery:'M3 8h15v8H3Zm15 3h3v2h-3M6 11v2m3-2v2m3-2v2',
  fit:'M8 3 2 6l2 5 3-1v11h10V10l3 1 2-5-6-3c-1 4-7 4-8 0Z',
} as const
export type SymbolName = keyof typeof icons
export function icon(name:SymbolName,size=20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
}
export const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??''))
export const btn=(cmd:string,name:string,symbol?:SymbolName,cls='',attr='')=>
  `<button type="button" data-cmd="${cmd}" class="${cls}" ${attr}>${symbol?icon(symbol):''}${name?`<span>${name}</span>`:''}</button>`
export const round=(cmd:string,title:string,symbol:SymbolName,cls='')=>
  `<button type="button" class="square ${cls}" aria-label="${title}" title="${title}" data-cmd="${cmd}">${icon(symbol,21)}</button>`
export const select=(cmd:string,label:string,on:boolean)=>
  btn(cmd,label,undefined,'choice'+(on?' selected':''),'aria-pressed="'+on+'"')
export const mmss=(seconds:number)=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.floor(seconds%60)).padStart(2,'0')
export const num=(value:number)=>value.toLocaleString('zh-CN',{maximumFractionDigits:2})
