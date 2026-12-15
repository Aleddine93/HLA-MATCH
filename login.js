(()=>{
 const form=document.querySelector('#login-form'),errorNode=document.querySelector('#login-error'),button=document.querySelector('#login-submit');
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const cloud=window.DAMCloud;
  if(!cloud?.configured){errorNode.textContent='Supabase could not start. Check the connection settings and reload.';return}
  button.disabled=true;errorNode.textContent='Signing in…';
  try{
   const {error}=await cloud.signInWithId(document.querySelector('#admin-id').value,document.querySelector('#admin-password').value);
   if(error)throw error;
   if(!await cloud.isAdmin()){await cloud.signOut();throw new Error('This account does not have DAM Admin access.')}
   try{sessionStorage.setItem('dam-admin-entry','1');if(sessionStorage.getItem('dam-admin-entry')!=='1')throw new Error('Session storage is unavailable.')}catch{throw new Error('Enable browser session storage to sign in to Admin.')}
   location.replace('../admin/index.html');
  }catch(error){errorNode.textContent=error.message||'Sign-in failed.';button.disabled=false}
 });
})();
