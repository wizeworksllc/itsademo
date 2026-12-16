export const css=css=>({css}), txt=text=>({text}), button=name=>({role:'button',name});
export const check=target=>({action:'assert',target}), click=target=>({action:'click',target}), hover=target=>({action:'hover',target});
export const wait=duration=>({action:'pause',duration}), scroll=target=>({action:'scroll',target}), ring=(target,duration=1800)=>({action:'highlight',target,duration});
export const cue=(text,duration=4000)=>({action:'caption',text,duration,wait:false});
export const nav=name=>css('[data-theme="rke-dark"] a[href$="/'+name+'"]:visible');
export const scene=(name,...steps)=>({name,steps:steps.flat()});
export const config=(name,scenes)=>({name,viewport:{width:1920,height:1080},timeout:20000,embedded:false,voice:false,zoom:false,captions:'burn',scenes});

// Outside changes. act() marks a step that posts, replies or hides. The CLI
// locks it before the click and refuses any repeat. confirm() proves it;
// reload waits for work RocketEase finishes in the background.
export const act=(step,outcome)=>({...step,outcome});
export const confirm=(target,outcome,{reload=5000,timeout=60000,receipt=false}={})=>
 ({action:'assert',target,confirms:outcome,reload,timeout,...(receipt?{receipt:'link'}:{})});
export const until=(target,{reload=5000,timeout=60000}={})=>({action:'assert',target,reload,timeout});
export const reload=()=>({action:'reload'});

// RocketEase Analytics lists several channels with the same name, and their
// order changes. Pick them by channel ID. Read December 15, 2026.
export const channel={
 threads:{label:'wizeworks',value:'dabb34a4-cfab-43d9-b7f4-152939f6342c'},
 instagram:{label:'wizeworks',value:'d47877aa-3802-4378-af6c-05a82a48bd36'},
 facebook:{label:'WizeWorks',value:'d6a63ad8-4411-454b-81f8-d56e941764d5'},
 linkedin:{label:'WizeWorks',value:'ab1f2e2e-f8b2-4b31-a910-e497fa3dd4e0'},
 tiktok:{label:'WizeWorks',value:'3312ea45-b871-49e1-907d-1e6b5d01bafe'},
};
export const pick=(name,target={label:'Channel'})=>({action:'select',target,...channel[name]});
