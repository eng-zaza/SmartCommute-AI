import {test} from 'node:test';import assert from 'node:assert/strict';import {keys,total,predict,recommend,localTime,clock,dateKey} from './engine.js';
const target=localTime('2026-12-03','08:20');const row=(route,mins)=>({route,start:target-86400000,stages:Object.fromEntries(keys(route).map(k=>[k,k==='walk'?20:k==='uberRide'?mins:0]))});
test('Cairo time',()=>{assert.equal(clock(target),'08:20');assert.equal(dateKey(target),'2026-12-03')});
test('cold start',()=>{assert.equal(predict('A',[],target).duration,60)});
test('preferred when both feasible',()=>{assert.equal(recommend([row('A',40),row('B',40)],target,target-90*60000).preferred,'A')});
test('backup when late',()=>{assert.equal(recommend([row('A',40),row('B',40)],target,target-50*60000).preferred,'B')});
test('walking safety floor',()=>{let j=row('A',40);j.stages.walk=10;assert.equal(predict('A',[j],target).stages.walk,20)});
test('future data excluded',()=>{let j=row('A',40);j.start=target;assert.equal(predict('A',[j],target).samples,0)});
test('stage total',()=>assert.equal(total(row('A',40)),60));
