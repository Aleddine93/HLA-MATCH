(()=>{
 const $=s=>document.querySelector(s),toast=$('#toast');let timer;
 const initOverviewCarousel=()=>{
  const track=$('.overview-grid'),section=track?.closest('#overview');
  if(!track||!section||!window.gsap||!window.Draggable||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  gsap.registerPlugin(Draggable);
  const cards=gsap.utils.toArray('.overview-card',track);
  if(cards.length<2)return;
  const gallery=document.createElement('div');gallery.className='overview-carousel gallery';track.parentNode.insertBefore(gallery,track);gallery.append(track);
  track.classList.add('cards');
  const controls=document.createElement('div');controls.className='overview-carousel-controls';
  controls.innerHTML='<button class="btn overview-carousel-prev" type="button" aria-label="Previous overview card">←</button><span>Scroll or drag to browse</span><button class="btn overview-carousel-next" type="button" aria-label="Next overview card">→</button>';
  gallery.append(controls);
  const dragProxy=document.createElement('span');dragProxy.className='overview-drag-proxy drag-proxy';dragProxy.setAttribute('aria-hidden','true');gallery.append(dragProxy);
  let position=0;
  const renderPosition=value=>{
   position=gsap.utils.wrap(0,cards.length,value);
   cards.forEach((card,index)=>{
    const distance=gsap.utils.wrap(-cards.length/2,cards.length/2,index-position),distanceAbs=Math.abs(distance),opacity=distanceAbs<1?1-distanceAbs*.58:distanceAbs<2?.42*(2-distanceAbs):0;
    card.classList.toggle('is-centered',distanceAbs<.5);
    card.classList.toggle('is-preview',distanceAbs>=.5&&distanceAbs<1.5);
    gsap.set(card,{xPercent:-50+distance*110,autoAlpha:opacity,scale:distanceAbs<1?.96+(.04*(1-distanceAbs)):.82,zIndex:distanceAbs<.5?3:1});
   });
  };
  renderPosition(0);
  controls.querySelector('.overview-carousel-next').addEventListener('click',()=>renderPosition(position+1));
  controls.querySelector('.overview-carousel-prev').addEventListener('click',()=>renderPosition(position-1));
  Draggable.create(dragProxy,{type:'x',trigger:track,onPress(){this.startOffset=position},onDrag(){renderPosition(this.startOffset+(this.startX-this.x)/300)}});
  ScrollTrigger.refresh();
 };
 initOverviewCarousel();
 const themeButton=$('#theme-toggle'),root=document.documentElement;
 const moon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8a8.6 8.6 0 1 0 11.6 11.6Z"/></svg>';
 const sun='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
 const currentTheme=()=>root.dataset.theme||'light';
 const updateThemeButton=()=>{if(!themeButton)return;const dark=currentTheme()==='dark',label=`Switch to ${dark?'light':'dark'} theme`;themeButton.innerHTML=dark?sun:moon;themeButton.setAttribute('aria-label',label);themeButton.title=label;themeButton.setAttribute('aria-pressed',String(dark))};
 updateThemeButton();
 themeButton?.addEventListener('click',()=>{root.dataset.theme=currentTheme()==='dark'?'light':'dark';updateThemeButton()});
 const showToast=m=>{if(!toast)return;toast.textContent=m;toast.classList.add('on');clearTimeout(timer);timer=setTimeout(()=>toast.classList.remove('on'),1600)};
 const copy=async value=>{try{await navigator.clipboard.writeText(value)}catch{const el=document.createElement('textarea');el.value=value;document.body.append(el);el.select();try{document.execCommand('copy')}catch{}el.remove()}showToast('Copied '+value)};
 const prep=()=>document.querySelectorAll('.c').forEach(el=>{el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label','Copy '+el.textContent.trim())});
 prep();const content=$('#brand-content');if(content)new MutationObserver(prep).observe(content,{childList:true,subtree:true});
 document.addEventListener('click',e=>{const color=e.target.closest('.c');if(color)copy(color.dataset.hex||color.textContent.trim())});
 document.addEventListener('keydown',e=>{const color=e.target.closest?.('.c');if(color&&(e.key==='Enter'||e.key===' ')){e.preventDefault();copy(color.textContent.trim())}});
 const navLinks=[...document.querySelectorAll('[data-section-link]')];
 const selectSection=key=>{const sections=[...document.querySelectorAll('[data-section]')];if(!sections.length)return;const active=sections.some(section=>section.dataset.section===key)?key:'overview';sections.forEach(section=>{section.hidden=section.dataset.section!==active});navLinks.forEach(link=>{if(link.dataset.sectionLink===active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')})};
 if(navLinks.length){selectSection(location.hash.slice(1));navLinks.forEach(link=>link.addEventListener('click',event=>{event.preventDefault();const key=link.dataset.sectionLink;if(location.hash!=='#'+key)history.pushState(null,'','#'+key);selectSection(key);document.getElementById(key)?.scrollIntoView({behavior:'smooth',block:'start'})}));addEventListener('popstate',()=>selectSection(location.hash.slice(1)));addEventListener('hashchange',()=>selectSection(location.hash.slice(1)))}
 const id=document.body.dataset.brandId;if(!id)return;
 let db,assets,download,record;
 const status=$('#brandbook-status');
 const update=()=>{const name=$('#brandbook-name'),description=$('#brandbook-description'),actions=$('#brandbook-actions');let preview=$('#brandbook-preview');if(!preview){preview=document.createElement('div');preview.id='brandbook-preview';preview.className='brandbook-pdf-preview';$('.brandbook-card')?.after(preview)}if(!record){name.textContent='Brandbook';description.textContent='No brandbook is available yet.';actions.hidden=true;preview.hidden=true;preview.replaceChildren();return}const src=record.url||('/_blob/'+encodeURIComponent(record.fid));name.textContent=record.name;description.textContent='Browse the brandbook below or download the PDF.';actions.hidden=false;$('#brandbook-open').href=src;preview.hidden=false;if(preview.dataset.src!==src){preview.dataset.src=src;if(window.DAMFlipbook)window.DAMFlipbook.mount(preview,src,record.name||'Brandbook');else{const frame=document.createElement('iframe');frame.title=`${record.name||'Brandbook'} PDF preview`;frame.src=`${src}#toolbar=1&navpanes=0&view=FitH`;preview.replaceChildren(frame)}}};
 const message=m=>{if(status)status.textContent=m};
 (async()=>{try{if(window.DAMCloud?.configured){document.querySelector('.upload-label')?.setAttribute('hidden','');record=await window.DAMCloud.getBrandbook(id);update();window.DAMCloud.watchBrandbook(id,value=>{record=value;update()});return}db=await window.claude?.use('db');assets=await window.claude?.use('assets');download=await window.claude?.use('downloads');if(db)db.collection('brandbooks').onSnapshot(s=>{record=s.docs.find(d=>d.id===id)?.data();update()})}catch(error){message('Could not load the brandbook from Supabase.')}})();
 $('#brandbook-download')?.addEventListener('click',async()=>{if(!record)return;try{if(record.url){const response=await fetch(record.url);if(!response.ok)throw new Error('Download failed.');const objectUrl=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=objectUrl;link.download=record.name;link.click();URL.revokeObjectURL(objectUrl);return}const blob=await(await fetch('/_blob/'+record.fid)).blob();if(!download)throw 0;await download.save({filename:record.name,data:blob})}catch(e){if(e?.code!=='declined')message('Download is not available here. Use Open instead.')}});
 $('#brandbook-file')?.addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;if(file.type!=='application/pdf'){message('Choose a PDF file.');return}if(!db||!assets){message('Uploading a brandbook needs editor access.');return}message('Uploading…');try{const uploaded=await assets.upload(file);await db.doc('brandbooks/'+id).set({fid:uploaded.id,name:file.name,updated:Date.now()});message('Brandbook uploaded.')}catch(error){message('Upload failed: '+(error?.message||'you may need edit access.'))}});
})();
