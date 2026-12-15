(()=>{
 const pdfVersion='6.5.438',flipVersion='2.0.7';
 let pdfjsPromise,flipPromise;
 const loadPdfjs=()=>pdfjsPromise||(pdfjsPromise=import(`https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfVersion}/build/pdf.mjs`).then(pdfjs=>{pdfjs.GlobalWorkerOptions.workerSrc=`https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfVersion}/build/pdf.worker.mjs`;return pdfjs}));
 const loadPageFlip=()=>flipPromise||(flipPromise=new Promise((resolve,reject)=>{if(window.St?.PageFlip){resolve(window.St.PageFlip);return}const script=document.createElement('script');script.src=`https://cdn.jsdelivr.net/npm/page-flip@${flipVersion}/dist/js/page-flip.browser.js`;script.onload=()=>window.St?.PageFlip?resolve(window.St.PageFlip):reject(new Error('Page flip library did not load.'));script.onerror=()=>reject(new Error('Page flip library could not be loaded.'));document.head.append(script)}));
 const create=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node};
 const fallback=(root,src,title,message)=>{root.replaceChildren();const note=create('p','flipbook-message',message||'The interactive flipbook is unavailable here. The PDF is shown in the built-in viewer instead.');const frame=create('iframe','brandbook-pdf-frame');frame.title=`${title||'Brandbook'} PDF preview`;frame.src=src;root.append(note,frame)};
 const mount=async(root,src,title='Brandbook')=>{
  root._flipbookDestroy?.();root.replaceChildren();root.classList.add('flipbook-reader');
  const toolbar=create('div','flipbook-toolbar'),previous=create('button','flipbook-control','‹ Previous'),indicator=create('span','flipbook-page-indicator','Loading PDF…'),next=create('button','flipbook-control','Next ›'),stage=create('div','flipbook-stage'),book=create('div','flipbook-container'),message=create('p','flipbook-message','Preparing the book…');
  previous.textContent='Previous';indicator.textContent='Loading PDF';next.textContent='Next';message.textContent='Preparing the book';toolbar.setAttribute('aria-label','PDF page controls');previous.type='button';next.type='button';previous.disabled=true;next.disabled=true;previous.setAttribute('aria-label','Previous page');next.setAttribute('aria-label','Next page');stage.tabIndex=0;stage.setAttribute('aria-label',`${title} flipbook`);stage.append(book);root.append(toolbar,stage,message);toolbar.append(previous,indicator,next);
  let pageFlip;
  const updateControls=()=>{if(!pageFlip)return;const index=pageFlip.getCurrentPageIndex(),count=pageFlip.getPageCount();indicator.textContent=`Page ${Math.min(index+1,count)} of ${count}`;previous.disabled=index<=0;next.disabled=index>=count-1};
  try{
   const [pdfjs,PageFlip]=await Promise.all([loadPdfjs(),loadPageFlip()]);
   const pdf=await pdfjs.getDocument({url:src}).promise,pages=document.createDocumentFragment(),pageNodes=[];
   for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
    message.textContent=`Preparing page ${pageNumber} of ${pdf.numPages}`;
    const pdfPage=await pdf.getPage(pageNumber),base=pdfPage.getViewport({scale:1}),scale=Math.min(1.35,900/base.width,1200/base.height),viewport=pdfPage.getViewport({scale}),canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await pdfPage.render({canvasContext:context,viewport}).promise;
    const leaf=create('div','pdf-flip-leaf'),image=create('img');image.alt=`${title}, page ${pageNumber}`;image.src=canvas.toDataURL('image/jpeg',.88);leaf.append(image);if(pageNumber===1||pageNumber===pdf.numPages)leaf.dataset.density='hard';pageNodes.push(leaf);pages.append(leaf);canvas.width=0;canvas.height=0;
   }
   message.remove();book.append(pages);
   pageFlip=new PageFlip(book,{width:420,height:594,size:'stretch',minWidth:280,maxWidth:560,minHeight:390,maxHeight:800,drawShadow:true,flippingTime:900,usePortrait:true,startPage:0,autoSize:false,maxShadowOpacity:.55,showCover:true,mobileScrollSupport:false,useMouseEvents:true,disableFlipByClick:false});
   pageFlip.on('flip',updateControls);pageFlip.loadFromHTML(pageNodes);updateControls();
   previous.addEventListener('click',()=>pageFlip.flipPrev());next.addEventListener('click',()=>pageFlip.flipNext());stage.addEventListener('keydown',event=>{if(event.key==='ArrowLeft')pageFlip.flipPrev();if(event.key==='ArrowRight')pageFlip.flipNext()});
   const resize=()=>pageFlip?.update(),section=root.closest('[data-section]'),visibilityObserver=section?new MutationObserver(()=>{if(!section.hidden)requestAnimationFrame(()=>pageFlip?.update())}):null;window.addEventListener('resize',resize);if(section)visibilityObserver.observe(section,{attributes:true,attributeFilter:['hidden']});root._flipbookDestroy=()=>{window.removeEventListener('resize',resize);visibilityObserver?.disconnect();pageFlip?.destroy()};
  }catch(error){fallback(root,src,title,'The flipbook could not load this PDF here. Use the built-in PDF viewer below.');}
 };
 window.DAMFlipbook={mount};
})();
