import {writeFile, mkdir} from 'node:fs/promises';
import {stringify} from 'yaml';
export const css=css=>({css}), txt=text=>({text}), button=name=>({role:'button',name});
export const check=target=>({action:'assert',target}), click=target=>({action:'click',target}), hover=target=>({action:'hover',target});
export const wait=duration=>({action:'pause',duration}), scroll=target=>({action:'scroll',target}), ring=(target,duration=1800)=>({action:'highlight',target,duration});
export const cue=(text,duration=4000)=>({action:'caption',text,duration,wait:false});
export const nav=name=>css('[data-theme="rke-dark"] a[href$="/'+name+'"]:visible');
export const scene=(name,...steps)=>({name,steps:steps.flat()});
export const config=(name,scenes)=>({name,viewport:{width:1920,height:1080},timeout:20000,embedded:false,voice:false,zoom:false,captions:'burn',scenes});
const account={action:'navigate',url:'https://app.rocketease.com/',startLink:nav('accounts'),startWhen:{label:'Search accounts'}};
const open=click(button('Connect account')), menu=name=>({text:name,within:{role:'menu',name:'Connect account'}});
const start=(network,label,desc,row)=>scene('Connected accounts',account,wait(600),
 cue(network+' · WizeLens connected accounts',3500),open,hover(menu(label)),wait(1300),{action:'press',key:'Escape'},wait(400),
 cue(desc,3800),ring(css('li:has(:text-is("'+row+'")):visible'),2500),wait(800));
function analytics(label,occurrence,network,caption){
 const trend=css('section[aria-label="Cross-channel trend"]'),audience=css('section[aria-label="Audience growth"]');
 return scene('Channel analytics',click(nav('analytics')),check({label:'Channel'}),wait(500),
 cue('Filter Analytics to the '+network+' '+(network==='LinkedIn'?'Page':'account')+'.',3900),
 {action:'select',target:{label:'Channel'},label,occurrence},
 check(css((network==='LinkedIn'?trend:audience).css+':has-text("'+network+'")')),wait(1100),
 cue(caption,4900),network==='LinkedIn'?[ring(trend,3100),wait(850)]:[scroll(audience),wait(500),ring(audience,2700),wait(900)],
 network==='TikTok'?[]:[cue(network==='LinkedIn'?'r_organization_social · Compare the Page’s top posts.':'instagram_manage_insights · Compare top posts.',3900),
 scroll(css('section[aria-label="Top posts"]')),check(css('section[aria-label="Top posts"] tbody tr:first-child a')),wait(3300)],wait(500));
}
export const sets={
 linkedin:config('LinkedIn · Standard Tier',[
 start('LinkedIn','LinkedIn','rw_organization_admin · Check the connected WizeWorks Page.','LinkedIn Page'),
 analytics('WizeWorks',3,'LinkedIn','r_organization_social · Review the Page’s engagement trend.')]),
 tiktok:config('TikTok · Direct Post',[
 start('TikTok','TikTok','user.info.basic · user.info.profile · Check the connected creator.','TikTok account'),
 analytics('WizeWorks',1,'TikTok','user.info.stats · Check the creator’s total followers.')]),
 meta:config('Meta · Instagram business account',[
 start('Meta','Meta (Facebook & Instagram)','instagram_basic · Review the connected Instagram business account.','Instagram Business account'),
 analytics('wizeworks',2,'Instagram','instagram_manage_insights · Review Instagram audience growth.')]),
 facebook:config('Meta · WizeWorks Facebook Page',[
 scene('Facebook and Instagram health',account,check(css('[data-theme="rke-dark"] :text-is("WizeLens"):visible >> nth=0')),wait(650),
 cue('Check that the Facebook Page and Instagram account are healthy.',5600),
 ring(css('li:visible:has(:text-is("Facebook Page")):has-text("WizeWorks"):has-text("Healthy")'),2250),
 ring(css('li:visible:has(:text-is("Instagram Business account")):has-text("@wize.works"):has-text("Healthy")'),2150),wait(750)),
 scene('Facebook Page analytics',click(nav('analytics')),check({label:'Channel'}),wait(650),
 cue('read_insights · Filter the report to the WizeWorks Facebook Page.',4400),
 {action:'select',target:{label:'Channel'},label:'WizeWorks',occurrence:2},
 check(css('section[aria-label="Cross-channel trend"]:has-text("Facebook")')),wait(1150),
 cue('pages_read_engagement · Review the Facebook Page trend.',4200),
 ring(css('section[aria-label="Cross-channel trend"]'),2800),wait(850),
 scroll(css('section[aria-label="Audience growth"]:has-text("Facebook")')),wait(500),
 cue('read_insights · Check the Page’s follower count.',4300),
 ring(css('section[aria-label="Audience growth"]'),3000),wait(1400))]),
 google:config('Google · Connection setup',[
 scene('YouTube and Business Profile',account,wait(700),cue('Google setup preview · WizeLens connected accounts.',3400),open,wait(900),
 cue('youtube.readonly · Locate the YouTube connection option.'),hover(menu('YouTube')),wait(3000),
 cue('business.manage · Locate Google Business Profile.'),hover(menu('Google Business Profile')),wait(2800)),
 scene('Google Analytics 4',cue('Open Tracking to configure a conversion source.'),click(menu('Conversion source…')),
 check(txt('Conversion sources')),scroll(css('form[action="/api/tracking/ga4/start"]')),wait(700),
 cue('analytics.readonly · GA4 requires a property ID before sign-in.',4800),ring(css('form[action="/api/tracking/ga4/start"]'),3300),wait(1300))])
};
export async function build(){
 await mkdir('review/scenarios',{recursive:true});
 for(const [name,data] of Object.entries(sets))await writeFile('review/scenarios/'+name+'.yaml',stringify(data,{aliasDuplicateObjects:false}));
}

