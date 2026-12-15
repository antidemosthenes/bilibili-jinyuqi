(() => {
  'use strict';
  // Shared by the extension pages and the isolated comment controls.
  const paths={
    fish:'M2 10h2V8h2V6h4V4h6v4h2v2h2V8h2v10h-2v-2h-2v-2h-2v2h-2v2h-4v2H8v-2H6v-2H4v-2H2zm4 0v2h2v-2z',
    eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    at:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0m0-4v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-5.4 8.9',
    people:'M15 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1m10.3-13a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 1 1 7.6 0ZM16 4a3.6 3.6 0 0 1 0 7m2 3.4a5 5 0 0 1 4 4.9v.7',
    shield:'m12 2 8.5 3.6v5.1c0 5.4-3.8 9-8.5 11.3-4.7-2.3-8.5-5.9-8.5-11.3V5.6L12 2Zm-4 10 2.7 2.7 5.4-5.4',
    right:'m9 5 7 7-7 7',back:'m11 5-7 7 7 7M4 12h16',
    out:'M6 18 18 6m-11 0h11v11',
    open:'M14 4h6v6m0-6L10 14M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    scan:'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M2 12h20',
    refresh:'M20 4v6h-6m6 0a8.3 8.3 0 1 0-.6 6',
    close:'M6 6l12 12m0-12L6 18',
    play:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM10 9l5 3-5 3Z',
    add:'M16 20v-1c0-3-2-5-5-5H7c-3 0-5 2-5 5v1M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm6 1v6m-3-3h6',
    trash:'M3 6h18m-12 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14m-9 4v7m4-7v7',
    stop:'M6 6h12v12H6z',
    info:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Zm-9.5-.5V16M12 8v.2'
  };
  function icon(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    svg.setAttribute('width','18');svg.setAttribute('height','18');
    path.setAttribute('d',paths[name]);
    if(name==='fish'){
      path.setAttribute('fill','currentColor');path.setAttribute('fill-rule','evenodd');
    }else{
      path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');
      path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
    }
    svg.append(path);return svg;
  }
  globalThis.JYIcon=icon;
  if(location.protocol==='chrome-extension:'){
    for(const node of document.querySelectorAll('[data-icon]'))node.prepend(icon(node.dataset.icon));
  }
})();
