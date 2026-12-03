const common=['uberAccept','uberPickup','uberRide','toMono','monoWait','monoRide','toMetro','metroWait','metroRide'];
const tail=r=>r==='A'?['walk']:r==='B'?['toBus','busWait','busRide','toUniversity']:[];
export const liveKeys=(r,legacy=false)=>[...(legacy?['uberWait',...common.slice(2)]:common),...tail(r)];
export const journeyKeys=l=>liveKeys(l.route,l.version!==23);
export const choosing=l=>l.version===23&&!l.route&&l.index===common.length;
export const finished=l=>!!l.route&&l.index===journeyKeys(l).length;
export function choose(l,r){if(!choosing(l)||!['A','B'].includes(r))return false;l.route=r;return true;}
export function undo(l){if(l.version===23&&l.route&&l.index===common.length){l.route=null;return true;}if(!l.index)return false;l.times.pop();l.index--;return true;}
export const elapsed=(a,b)=>Math.max(0,b-a)/60000;
export function durationText(ms){const s=Math.max(0,Math.floor(ms/1000));return `${Math.floor(s/60)} min ${String(s%60).padStart(2,'0')} sec`;}
export function advance(l,now){if(l.index>=journeyKeys(l).length)return false;l.times.push(Math.max(now,l.times.at(-1)));l.index++;return true;}
export function stageTimes(l){return Object.fromEntries(journeyKeys(l).slice(0,l.index).map((k,i)=>[k,l.times[i+1]-l.times[i]]));}
