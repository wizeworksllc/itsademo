const $=id=>document.getElementById(id)

export async function authenticate(path,body={}) {
  const res=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await res.json().catch(()=>null)
  if (!res.ok) {
    const message=res.status===429?'Too many attempts. Wait a minute and try again.':
      result?.message || 'Unable to complete this request. Try again.'
    throw Object.assign(Error(message),{code:result?.code})
  }
  return result
}

const modes={
  login:['Welcome back','Sign in to your ItsaDemo! workspace.','Sign in'],
  signup:['Create your account','Verify your email to start with a private workspace.','Create account'],
  forgot:['Forgot password?','Enter your email to request a password reset link.','Send reset link'],
  reset:['Choose a password','Saving signs you out on other devices. Next, sign in here with your new password.','Save new password'],
  verify:['Confirm your email','Check the recipient of the verification email. Confirm only if you requested this account. Then sign in with that address.','Verify email'],
  resend:['Verify your email','Enter your email to request a new verification link.','Send verification link']
}

export async function access(onLogin) {
  const link=new URLSearchParams(location.hash.slice(1))
  const initial=link.has('verify')?'verify':link.has('reset')?'reset':'login'
  let token=link.get(initial),mode
  if (location.hash) history.replaceState(null,'','/')
  window.addEventListener('hashchange',()=>location.reload())
  const settings=await fetch('/auth-settings').then(r=>r.json()).catch(()=>({}))
  const delivery=settings.localMail?'Local preview · Open the newest matching file in platform/.local/mail/ and follow its link.':'Check your inbox and spam folder.'
  function notice(text='',failed=false) {
    const id=failed?'login-error':'login-info'
    $('login-error').hidden=$('login-info').hidden=true
    $('login-error').textContent=$('login-info').textContent=''
    $(id).textContent=text
    $(id).hidden=!text
  }
  function show(next,message='') {
    mode=next
    if (mode!=='reset' && mode!=='verify') token=null
    const login=mode==='login',signup=mode==='signup',reset=mode==='reset'
    const [title,intro,button]=modes[mode]
    $('access-title').textContent=title
    $('intro').textContent=(signup||mode==='resend')&&settings.localMail?'Local preview · Verification goes to platform/.local/mail/ on this computer. No email leaves this device.':intro
    $('enter').textContent=button
    $('prompt').textContent=login?'New to ItsaDemo?':signup?'Already a member?':''
    $('toggle').textContent=login?'Create account':signup?'Sign in':'Back to sign in'
    $('social').hidden=!settings.google || !(login || signup)
    $('forgot').hidden=!login
    $('resend').hidden=true
    for (const [row,field,visible] of [['name','person',signup],['email','email',!reset && mode!=='verify'],
      ['password','password',login || signup || reset]]) {
      $(row+'-row').hidden=$(field).disabled=!visible
      $(field).required=visible
    }
    $('password').value=''
    $('minimum').hidden=!(signup || reset)
    $('password-label').textContent=reset?'New password':'Password'
    $('password').autocomplete=login?'current-password':'new-password'
    $('password').minLength=login?1:12
    notice(message)
    if(mode==='forgot'||mode==='resend'||login&&message)$('email').focus()
    if(signup)$('person').focus()
  }
  function busy(value) {
    for (const button of $('login').querySelectorAll('button')) button.disabled=value
  }
  $('toggle').onclick=()=>show(mode==='login'?'signup':'login')
  $('forgot').onclick=()=>show('forgot')
  $('resend').onclick=()=>show('resend')
  $('google').onclick=async()=>{
    busy(true)
    try {
      const {url}=await authenticate('sign-in/social')
      if (new URL(url).origin!=='https://accounts.google.com') throw Error()
      location.assign(url)
    } catch {notice('Google sign-in is unavailable. Please try again.',true)}
    finally {busy(false)}
  }
  $('login').onsubmit=async event=>{
    event.preventDefault()
    busy(true)
    notice()
    const email=$('email').value.trim(),password=$('password').value
    try {
      if (mode==='login') {
        await authenticate('sign-in/email',{email,password})
        $('login').reset()
        await onLogin()
      } else if (mode==='verify') {
        await authenticate('verify-email',{token})
        show('login','Email confirmed. Sign in with the address that received the verification link.')
      } else if (mode==='reset') {
        await authenticate('reset-password',{token,newPassword:password})
        show('login','Password saved. Sign in with your new password.')
      } else if (mode==='forgot') {
        await authenticate('request-password-reset',{email})
        show('login','If the account exists, a reset link will arrive shortly. '+delivery)
      } else {
        if (mode==='signup') {
          const name=$('person').value.trim()
          if (!name) throw Error('Enter your name.')
          await authenticate('sign-up/email',{name,email,password})
        } else await authenticate('send-verification-email',{email})
        show('login','If this address needs verification, use the link within one hour. '+delivery)
        $('resend').hidden=false
      }
    } catch (e) {
      if (e.code==='EMAIL_NOT_VERIFIED') {
        show('resend')
        notice('Confirm your address before signing in. '+delivery)
      } else if (['INVALID_TOKEN','TOKEN_EXPIRED'].includes(e.code)) {
        show(mode==='reset'?'forgot':'resend')
        notice('This link is invalid or has expired. Request a new one.',true)
      } else notice(e.message,true)
    } finally {busy(false)}
  }
  show(initial)
  if (link.has('google-error')) notice('Google sign-in didn’t finish. Try again or sign in with email.',true)
  if (link.has('assistant-error')) notice('This assistant’s sign-in link didn’t work. Remove the connector in your assistant, then add it again.',true)
  return initial!=='login' || link.has('google-error') || link.has('assistant-error')
}
