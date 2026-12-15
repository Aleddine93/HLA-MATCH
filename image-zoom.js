(()=>{
 let popup,image,active=null;
 const close=()=>{if(popup)popup.hidden=true;active=null};
 const open=target=>{
  const src=target.currentSrc||target.src;
  if(!src)return;
  if(!popup){popup=document.createElement('div');popup.className='image-zoom-popup';popup.hidden=true;popup.setAttribute('aria-hidden','true');image=document.createElement('img');popup.append(image);document.body.append(popup)}
  active=target;image.src=src;image.alt=target.alt||'';popup.hidden=false;
 };
 document.addEventListener('pointerover',event=>{if(event.pointerType!=='mouse')return;const target=event.target.closest?.('img');if(!target||!target.closest('[data-section="typography"],[data-section="pictures"],[data-section="icons"]')||target===active)return;open(target)});
 document.addEventListener('pointerout',event=>{if(active&&event.target===active&&!active.contains(event.relatedTarget))close()});
 document.addEventListener('keydown',event=>{if(event.key==='Escape')close()});
})();
