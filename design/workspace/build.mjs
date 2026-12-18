import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const out='platform/.local/workspace'
mkdirSync(out,{recursive:true})
const str=file=>read(file,'utf8').replaceAll('\r\n','\n')
const image=file=>'data:image/png;base64,'+read('images/'+file).toString('base64')
const css=str('platform/desk.css').replace("@import url('/base.css');",()=>str('web/public/base.css'))
 .replace(/url\(\/(inter|montserrat)-(\d+).woff2\)/g,(_,font,w)=>'url(data:font/woff2;base64,'+read('node_modules/@fontsource/'+font+'/files/'+font+'-latin-'+w+'-normal.woff2').toString('base64')+')')
const thumb=`function thumb(j){
 const name=find(j?.project)?.name||'LinkedIn app review'
 const g=name.startsWith('Google'),insta=name.startsWith('Instagram')
 return @<div class="mini"><div class="top">🔴 🟡 🟢 &nbsp; &nbsp; \${esc(name)}</div>
 <div class="url">⌂ &nbsp; ← &nbsp;&nbsp; https://\${g?'accounts.google.com':insta?'instagram.com':'linkedin.com/settings/integrations'}</div>
 \${g?'<div class="consent"><b>Google</b><h3>RocketEase wants to access your account</h3><p>Review the permissions requested for this app.</p><hr>View your profile<br>Connect your account</div>':insta?'<div class="post"><b>Instagram</b><h3>Create new post</h3><div class="sky"></div><span>Share your story</span></div>':
 '<div class="connected"><aside><b>in</b><strong>Settings</strong><p>Profile</p><p>Notifications</p><p>Security</p><p>Integrations</p><p>Preferences</p></aside><div><h3>Integrations</h3><strong>Connected apps</strong><p>'+mark('RocketEase')+' RocketEase</p><p>'+mark('Google')+' Google</p><p>'+mark('Facebook')+' Facebook</p></div></div>'}</div>@
}`.replaceAll('@',String.fromCharCode(96))
const style=`.mini{position:absolute;inset:0;text-align:left;background:#f7f8fa;container-type:inline-size;font-weight:400;color:#464851;overflow:hidden}
.mini .top,.mini .url{font-size:2.4cqw;padding:1cqw 2cqw;background:#e6e9ee}.mini .url{background:#fafbfc;font-size:2.1cqw}
.connected{display:grid;grid-template-columns:30% 70%;padding:2cqw;gap:2cqw;height:100%}
.connected>*,.consent,.post{background:white;padding:3cqw;border-radius:2cqw;font-size:3cqw}
.mini h3{font-size:4cqw;margin-bottom:2cqw}.mini strong,.mini .mark{font-size:3cqw}.mini .mark{width:6cqw;height:6cqw;vertical-align:middle}
.mini p{font-size:2.7cqw;margin:2cqw 0;padding:1cqw}.connected>div p{border:1px solid #dce1eb;border-radius:1cqw}
.connected aside b{background:#146fbd;color:white;padding:.6cqw;margin-right:2cqw}.connected aside p:nth-of-type(4){background:#ecf3ff;color:#1963ba}
.consent{width:70%;margin:4cqw auto}.consent h3{text-align:center;font-size:5cqw;margin:2cqw}.post{margin:2cqw 6cqw}.post h3{text-align:center}.sky{background:linear-gradient(164deg,#8ebffa 43%,#425679 44% 53%,#234558 54%,#305c42 75%);width:60%;height:43cqw;float:left;margin-right:2cqw}
dialog:has(.mini){height:400px}dialog .mini{inset:75px 18px 65px}dialog:has(.mini) footer{position:absolute;bottom:15px;right:16px}`
const source=['web/public/ui.mjs','web/public/model.mjs','platform/desk-ui.mjs','platform/scenario-editor.mjs','design/workspace/sample.mjs','platform/desk.mjs']
 .map(f=>str(f).replace(/^import .*$/gm,'').replace(/^export /gm,''))
 .join('\n').replace(/const preview=false[\s\S]+?const routes=/,'const routes=')
 .replace(/const thumb=j=>.*$/m,()=>thumb)
 .replaceAll('/logo.png',image('logo-full.png')).replaceAll('/mark.png',image('favicon-128.png'))
const html=str('platform/desk.html').replace(/(?:<link [^\n]*\n)+/,()=>'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; form-action \'none\'"><style>'+css+style+'</style>')
 .replace('<script type="module" src="/desk.mjs"></script>',()=>'<script type="module">'+source+'</script>')
write(out+'/Workspace.html',html)
