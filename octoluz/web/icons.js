const paths={
  down:'M6 9l6 6 6-6',right:'m9 6 6 6-6 6',undo:'M9 5 3 11l6 6M4 11h10q7 0 7 8',redo:'m15 5 6 6-6 6m5-6H10q-7 0-7 8',
  link:'m9 15 6-6M6 11l-2 2a5 5 0 0 0 7 7l2-2m-2-12 2-2a5 5 0 0 1 7 7l-2 2',
  export:'M3 15v5h18v-5M12 16V3m-5 5 5-5 5 5',plus:'M4 12h16M12 4v16',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  grid:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18',
  bone:'M9 18c0 5-7 4-6-1-4-3 0-8 4-6l5-5c-1-5 5-5 6-2 5-1 6 6 1 7l-7 7z',
  camera:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  pin:'M5 3h14l-2 9 3 3H4l3-3zM12 15v7',expand:'M3 9V3h6M15 3h6v6M9 21H3v-6m18 0v6h-6',
  film:'M3 3h18v18H3zM7 3v18M17 3v18M3 9h4m-4 6h4m10-6h4m-4 6h4',
  first:'M5 5v14M19 5 8 12l11 7z',last:'M19 5v14M5 5l11 7-11 7z',prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',
  play:'M6 4v16l13-8z',pause:'M7 5v14M17 5v14',key:'M12 3 21 12 12 21 3 12Z',close:'M5 5l14 14M19 5 5 19',
  select:'m4 3 5 18 3-8 9-3Z',translate:'M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m4 4 3 3 3-3m4-10 3 3-3 3',
  rotate:'M4 9a9 9 0 1 1 1 9M4 3v6h6',scale:'M4 13v7h7v-7zM14 4h6v6m0-6-8 8M4 9V4h5m6 16h5v-5',
  eye:'M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',off:'M3 3l18 18M3 11q5-7 10-6t8 7M4 12q6 10 13 5',
  cube:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',actor:'M4 7h16v12H4zM12 7V3M10 3h4M8 11v3m8-3v3M2 11v4m20-4v4',
  group:'M2 5h8l2 3h10v12H2z',file:'M5 2h9l5 5v15H5zM14 2v6h5',import:'M12 3v13M7 11l5 5 5-5M3 16v5h18v-5',
  focus:'M2 8V3h5m10 0h5v5M2 16v5h5m10 0h5v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',trash:'M3 6h18M9 6V3h6v3m-10 0 2 15h10l2-15M10 10v7m4-7v7',
  sphere:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q8 9 0 18-8-9 0-18'
}
export function icon(name){
  const i=document.createElement('i')
  i.innerHTML='<svg viewBox="0 0 24 24" fill="'+(name==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[name]||paths.cube)+'"/></svg>'
  return i
}
document.querySelectorAll('[data-i]').forEach(n=>n.replaceWith(icon(n.dataset.i)))

