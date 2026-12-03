export const liveKeys=r=>['uberWait','uberRide','toMono','monoWait','monoRide','toMetro','metroWait','metroRide',...(r==='A'?['walk']:['toBus','busWait','busRide','toUniversity'])];
export const elapsed=(a,b)=>Math.max(0,b-a)/60000;
export function durationText(ms){const s=Math.max(0,Math.floor(ms/1000));return `${Math.floor(s/60)} min ${String(s%60).padStart(2,'0')} sec`;}
export function advance(l,now){if(l.index>=liveKeys(l.route).length)return false;l.times.push(Math.max(now,l.times.at(-1)));l.index++;return true;}
export function stageTimes(l){return Object.fromEntries(liveKeys(l.route).slice(0,l.index).map((k,i)=>[k,l.times[i+1]-l.times[i]]));}
