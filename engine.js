export const zone='Africa/Cairo';
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function parts(t){return Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));}
export function dateKey(t){let p=parts(t);return `${p.year}-${p.month}-${p.day}`;}
export function clock(t){let p=parts(t);return `${p.hour}:${p.minute}`;}
export function localTime(d,c){let goal=Date.parse(d+'T'+c+':00Z'),t=goal;for(let i=0;i<3;i++)t+=goal-Date.parse(dateKey(t)+'T'+clock(t)+':00Z');return t;}
export const fields={uberWait:'Uber waiting',uberRide:'Uber ride',monoWait:'Monorail waiting',monoRide:'Monorail ride',metroWait:'Metro waiting',metroRide:'Metro ride',walk:'Walking',busWait:'Microbus waiting',busRide:'Microbus ride',extra:'Transfers / other time'};
export const keys=r=>['uberWait','uberRide','monoWait','monoRide','metroWait','metroRide',...(r==='A'?['walk']:['busWait','busRide']),'extra'];
export const total=j=>keys(j.route).reduce((s,k)=>s+j.stages[k],0);
export function valid(j){return ['A','B'].includes(j.route)&&Number.isFinite(j.start)&&keys(j.route).every(k=>typeof j.stages?.[k]==='number'&&Number.isFinite(j.stages[k])&&j.stages[k]>=0)&&total(j)>0&&total(j)<=720;}
const day=t=>new Date(dateKey(t)+'T12:00Z').getUTCDay();
const minute=t=>{let [h,m]=clock(t).split(':').map(Number);return h*60+m;};
function weight(j,t){let gap=Math.abs(minute(j.start)-minute(t));return (day(j.start)===day(t)?3:1)*Math.exp(-Math.min(gap,1440-gap)/120)*Math.exp(-Math.max(0,t-j.start)/86400000/90);}
function stats(rows,t,get){let v=rows.map(j=>({v:get(j),w:weight(j,t)})).filter(x=>Number.isFinite(x.v)&&x.w>0);let w=v.reduce((a,x)=>a+x.w,0);if(!w)return null;let mean=v.reduce((a,x)=>a+x.v*x.w,0)/w;v.sort((a,b)=>a.v-b.v);let c=0,q=v.find(x=>(c+=x.w)>=w*.85)?.v??mean;return {mean,q,n:v.length,effective:w*w/v.reduce((a,x)=>a+x.w*x.w,0)};}
const shared=['uberWait','uberRide','monoWait','monoRide'];
export function predict(route,history,t){let rows=history.filter(j=>valid(j)&&j.start+total(j)*60000<=t),own=rows.filter(j=>j.route===route),stages={};for(let k of keys(route)){let pool=shared.includes(k)?rows:own;let a=stats(pool,t,j=>j.stages[k]);stages[k]=a?.mean??({walk:20,busRide:5}[k]??null);if(k==='walk')stages[k]=Math.max(20,stages[k]);}
let complete=Object.values(stages).every(x=>x!==null),sum=Object.values(stages).reduce((a,b)=>a+(b??0),0);let duration=complete?sum:Math.max(60,sum);let distribution=stats(own,t,j=>total(j));let buffer=Math.max(5,distribution&&own.length>=5?distribution.q-duration:0);return {route,stages,duration:Math.ceil(duration),buffer:Math.ceil(buffer),samples:own.length,confidence:complete&&distribution?.effective>=15?'High':complete&&distribution?.effective>=5?'Medium':'Low',baseline:!complete};}
export function plan(route,history,target){for(let m=1;m<=720;m++){let depart=target-m*60000,p=predict(route,history,depart);if(m>=p.duration+p.buffer)return {...p,depart};}return null;}
export function recommend(history,target,now){let A=plan('A',history,target),B=plan('B',history,target);let a=predict('A',history,now),b=predict('B',history,now),end=p=>now+(p.duration+p.buffer)*60000;let preferred=end(a)<=target?'A':!b.baseline&&end(b)<end(a)?'B':'A';return {A,B,preferred,late:Math.max(0,Math.ceil((end(preferred==='A'?a:b)-target)/60000)),current:{A:a,B:b}};}
export function remainingPrediction(route,history,now){let rows=history.filter(j=>j.route===route&&valid(j)&&j.start+total(j)*60000<=now);let ks=route==='A'?['walk']:['toBus','busWait','busRide','toUniversity'];let a=stats(rows,now,j=>ks.every(k=>Number.isFinite(j.stageMs?.[k]))?ks.reduce((n,k)=>n+j.stageMs[k]/60000,0):NaN);if(route==='A')return {duration:Math.max(20,a?.mean??20),buffer:Math.max(5,a&&a.n>=5?a.q-Math.max(20,a.mean):0),samples:a?.n??0};return a?{duration:a.mean,buffer:Math.max(5,a.n>=5?a.q-a.mean:0),samples:a.n}:null;}
