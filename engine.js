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
function weight(j,t){let gap=Math.abs(minute(j.start)-minute(t));return (day(j.start)===day(t)?3:1)*Math.exp(-Math.min(gap,1440-gap)/120)*Math.exp(-(t-j.start)/86400000/90);}
export function predict(route,history,t){let rows=history.filter(j=>valid(j)&&j.start+total(j)*60000<=t), own=rows.filter(j=>j.route===route);let stages={};for(let k of keys(route)){let pool=own.length?own:rows.filter(j=>keys(j.route).includes(k)&&!['metroRide','metroWait','extra'].includes(k));let w=pool.map(j=>weight(j,t)),sum=w.reduce((a,b)=>a+b,0);stages[k]=sum>0?pool.reduce((a,j,i)=>a+j.stages[k]*w[i],0)/sum:({walk:20,busRide:5}[k]??null);if(k==='walk'&&stages[k]!==null)stages[k]=Math.max(20,stages[k]);}
let complete=Object.values(stages).every(x=>x!==null);let duration=complete?Object.values(stages).reduce((a,b)=>a+b,0):Math.max(60,Object.values(stages).reduce((a,b)=>a+(b??0),0));let errors=own.map(j=>total(j)).sort((a,b)=>a-b);let buffer=Math.max(5,errors.length>=5?errors[Math.ceil(errors.length*.85)-1]-duration:0);return {route,stages,duration:Math.ceil(duration),buffer:Math.ceil(buffer),samples:own.length,confidence:own.length>=15?'High':own.length>=5?'Medium':'Low',baseline:!complete};}
export function plan(route,history,target){for(let m=1;m<=720;m++){let depart=target-m*60000,p=predict(route,history,depart);if(m>=p.duration+p.buffer)return {...p,depart};}return null;}
export function recommend(history,target,now){let A=plan('A',history,target),B=plan('B',history,target);let a=predict('A',history,now),b=predict('B',history,now),end=p=>now+(p.duration+p.buffer)*60000;let preferred=end(a)<=target?'A':end(b)<=target?'B':end(a)<=end(b)?'A':'B';return {A,B,preferred,late:Math.max(0,Math.ceil((end(preferred==='A'?a:b)-target)/60000)),current:{A:a,B:b}};}
