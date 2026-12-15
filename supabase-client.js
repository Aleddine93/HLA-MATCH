(()=>{
 const config=window.DAM_SUPABASE_CONFIG||{},ready=window.supabase&&config.url&&!config.url.includes('YOUR_PROJECT')&&config.anonKey&&!config.anonKey.includes('YOUR_SUPABASE');
 if(!ready){window.DAMCloud={configured:false};return}
 const client=window.supabase.createClient(config.url,config.anonKey),bucket=config.bucket||'dam-assets';
 const isAdmin=async()=>{const {data:{user},error:userError}=await client.auth.getUser();if(userError)throw userError;if(!user)return false;const {data,error}=await client.from('dam_admins').select('user_id').eq('user_id',user.id).maybeSingle();if(error)throw error;return !!data};
 const safeName=name=>String(name||'file').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'')||'file';
 const uploadFile=async file=>{const path=`${Date.now()}-${crypto.randomUUID()}-${safeName(file.name)}`,{data,error}=await client.storage.from(bucket).upload(path,file,{contentType:file.type||undefined,upsert:false});if(error)throw error;return client.storage.from(bucket).getPublicUrl(data.path).data.publicUrl};
 const loadContent=async()=>{const {data,error}=await client.from('dam_site_content').select('content').eq('id','main').maybeSingle();if(error)throw error;return data?.content||null};
 const saveContent=async content=>{const {error}=await client.from('dam_site_content').upsert({id:'main',content,updated_at:new Date().toISOString()},{onConflict:'id'});if(error)throw error};
 const watchContent=callback=>client.channel('dam-site-content').on('postgres_changes',{event:'*',schema:'public',table:'dam_site_content',filter:'id=eq.main'},async()=>callback(await loadContent())).subscribe();
 const getBrandbook=async brandId=>{const {data,error}=await client.from('dam_brandbooks').select('brand_id,name,public_url,updated_at').eq('brand_id',brandId).maybeSingle();if(error)throw error;return data?{name:data.name,url:data.public_url}:null};
 const saveBrandbook=async(brandId,name,url)=>{const {error}=await client.from('dam_brandbooks').upsert({brand_id:brandId,name,public_url:url,updated_at:new Date().toISOString()},{onConflict:'brand_id'});if(error)throw error};
 const watchBrandbook=(brandId,callback)=>client.channel(`dam-brandbook-${brandId}`).on('postgres_changes',{event:'*',schema:'public',table:'dam_brandbooks',filter:`brand_id=eq.${brandId}`},async()=>callback(await getBrandbook(brandId))).subscribe();
 const signInWithId=(loginId,password)=>{const email=Object.entries(config.adminAccounts||{}).find(([id])=>id.trim().toLowerCase()===String(loginId||'').trim().toLowerCase())?.[1];if(!email)return Promise.resolve({error:new Error('Invalid ID or password.')});return client.auth.signInWithPassword({email,password})};
 window.DAMCloud={configured:true,client,isAdmin,signInWithId,signOut:()=>client.auth.signOut(),getSession:async()=>{const {data,error}=await client.auth.getSession();if(error)throw error;return data.session},uploadFile,loadContent,saveContent,watchContent,getBrandbook,saveBrandbook,watchBrandbook};
})();
