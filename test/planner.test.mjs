import test from 'node:test';
import assert from 'node:assert/strict';
import {observations} from '../src/frets.mjs';
import {fresh,record} from '../src/bench.mjs';
import {totals} from '../src/part.mjs';
import {candidatesForPitch,continuation,gripsFor,pareto,planOptions,shapeSignature} from '../src/planner.mjs';
import {ambiguousTraces,compareOperations,identifyTicket,parseTicket} from '../src/duty.mjs';
import {fit,hear,isHalfArchive,legacyReceipt,probe,verdict} from '../src/receiver.mjs';
import {decode,encode} from '../src/archive.mjs';
import {sourceCsv} from '../src/evidence.mjs';

const tight=[12,10,9,null,null,null];
const wide=[12,10,null,4,null,null];
const fixed=[[10,10,9,null,null,null],[12,11,null,null,0,null],[null,12,11,null,null,0],[12,10,10,null,null,null]];
const set=(bench,shape)=>shape.reduce((state,fret,string)=>record(state,['stop',string,fret]),bench);
const play=(bench,shape)=>record(set(bench,shape),['play']);
const initial=(id='PLAN-001')=>fresh('four',id);
const finished=()=>fixed.reduce(play,initial());
const signed=()=>record(finished(),['issue']);
const visit=receiver=>Array.from({length:6}).reduce(state=>probe(state),receiver);
const four=(bench,receiver)=>Array.from({length:4}).reduce(state=>hear(bench,state),receiver);

test('planner | a target pitch only lives on native strings within frets 0..12',()=>{
  assert.deepEqual(candidatesForPitch(59).map(c=>c.string),[2,3,4]);
  assert.deepEqual(candidatesForPitch(40).map(c=>c.string),[0]);
  assert.deepEqual(candidatesForPitch(64).map(c=>c.string),[3,4,5]);
});

test('planner | every grip uses three distinct strings and at least one true stop',()=>{
  const grips=gripsFor([52,55,59]);
  assert.ok(grips.length>1);
  for(const grip of grips){
    assert.equal(grip.measured.length,3);
    assert.equal(new Set(grip.measured.map(n=>n.string)).size,3);
    assert.deepEqual(grip.notes,[52,55,59]);
    assert.ok(grip.measured.some(n=>n.fret>0));
  }
});

test('planner | the two taught demo grips share notes but differ in real span',()=>{
  const a=observations(tight),b=observations(wide);
  assert.deepEqual(a.notes,b.notes);
  assert.equal(a.span,3);assert.equal(b.span,8);
});

test('planner | non-dominated options keep equal-cost different-string plans',()=>{
  const plans=planOptions('four');
  const fixedSig=fixed.map(shapeSignature).join('|');
  // the printed fixed score is an admissible real plan inside the limits
  assert.ok(plans.some(plan=>plan.shapes.map(shapeSignature).join('|')===fixedSig));
  const kept=pareto(plans);
  // the fixed score (shift 2, span 2) is dominated on span by a shift-1 plan
  // and therefore not recommended, exactly as the non-dominated rule demands
  assert.equal(kept.some(plan=>plan.shapes.map(shapeSignature).join('|')===fixedSig),false);
  // a dominated plan is removed by a plan improving one cost without worsening the other
  const dominated={shift:8,span:3};
  assert.ok(kept.some(p=>p.shift<=dominated.shift&&p.span<=dominated.span&&(p.shift<dominated.shift||p.span<dominated.span)));
  // equal cost plans using different strings both survive
  const buckets=new Map(kept.map(p=>[`${p.shift}/${p.span}`,[]]));
  for(const p of kept)buckets.get(`${p.shift}/${p.span}`).push(p);
  assert.ok([...buckets.values()].some(list=>list.length>1));
  assert.ok(kept.every(plan=>!kept.some((other,i)=>{
    const own=kept.indexOf(plan);
    return own!==i&&other.shift<=plan.shift&&other.span<=plan.span&&(other.shift<plan.shift||other.span<plan.span);
  })));
});

test('planner | recompute keeps real prefix cost and only binds remaining strings',()=>{
  const bench=play(initial(),fixed[0]);
  const result=continuation(bench,{maxShift:1});
  assert.equal(result.prefixBeats,1);
  assert.deepEqual(result.prefixCost,{span:1,shift:0});
  assert.ok(result.feasible);
  assert.ok(result.options.every(option=>option.shift<=1));
  const blocked=continuation(bench,{blocked:[2]});
  assert.equal(blocked.feasible,false);
  assert.match(blocked.reason,/待补/);
  const stillOpen=continuation(bench,{blocked:[5]});
  assert.equal(stillOpen.feasible,true);
  assert.ok(stillOpen.options.every(option=>option.shapes.every(shape=>shape[5]===null)));
});

test('planner | a trial recomputation can never sign a work order itself',()=>{
  const bench=play(initial(),fixed[0]);
  const result=continuation(bench);
  assert.equal(bench.seal,null);
  assert.ok(result.options.length>0);
  assert.throws(()=>continuation(signed()),/frozen/);
});

test('planner | a fully played open order has no remaining beats to recompute',()=>{
  const result=continuation(finished());
  assert.equal(result.feasible,false);
  assert.deepEqual(result.options,[]);
  assert.match(result.reason,/没有剩余拍/);
});

test('duty | pitch-only old trace is flagged ambiguous and left pending',()=>{
  const trace=ambiguousTraces('demo')[0];
  assert.equal(trace.backlog!==null,true);
  assert.ok(trace.teachable.length>1);
  assert.ok(trace.grips.some(grip=>grip.span>4));
});

test('duty | imported tickets identify two operations with independent spans',()=>{
  const play1=record(set(fresh('demo','TKT-TIGHT'),tight),['play']);
  const play2=record(set(fresh('demo','TKT-WIDE-0'),wide),['play']);
  const a=identifyTicket('demo',parseTicket(sourceCsv(play1)));
  const b=identifyTicket('demo',parseTicket(sourceCsv(play2)));
  assert.equal(a.operations[0].span,3);assert.equal(b.operations[0].span,8);
  assert.notDeepEqual(a.operations[0].shape,b.operations[0].shape);
  const cmp=compareOperations('demo',parseTicket(sourceCsv(play1)),parseTicket(sourceCsv(play2)));
  assert.equal(cmp.recommended,'a');
  assert.equal(cmp.a.passes,true);assert.equal(cmp.b.passes,false);
});

test('duty | a ticket missing a row becomes an explicit backlog item',()=>{
  const play1=record(set(fresh('demo','TKT-TIGHT'),tight),['play']);
  const partial=sourceCsv(play1).split('\n').filter((_,i)=>i!==2).join('\n');
  const result=identifyTicket('demo',parseTicket(partial));
  assert.equal(result.complete,false);
  assert.match(result.backlog.join(' '),/缺项/);
});

test('receiver | real acceptance differs from the legacy pitch receipt',()=>{
  const bench=signed();
  const bass=four(bench,visit(fit(bench,'bass')));
  const treble=four(bench,visit(fit(bench,'treble')));
  const covered=four(bench,visit(fit(bench,'covered')));
  assert.equal(legacyReceipt(bench,bass),'旧回执签收');
  assert.equal(legacyReceipt(bench,treble),'旧回执签收');
  assert.equal(verdict(bench,bass).result,'签收');
  assert.equal(verdict(bench,treble).result,'退回');
  const coveredVerdict=verdict(bench,covered);
  assert.equal(coveredVerdict.result,'待补');
  assert.match(coveredVerdict.backlog.join(' '),/遮挡/);
});

test('receiver | half archive with one replayed beat resumes from the next beat',()=>{
  const bench=signed();
  const half=hear(bench,visit(fit(bench,'bass')));
  assert.equal(isHalfArchive(bench,half),true);
  const v=verdict(bench,half);
  assert.equal(v.complete,false);
  assert.match(v.backlog.join(' '),/第 2 拍/);
  const reopened=decode(encode(bench,half));
  assert.deepEqual(reopened.clip,half);
  assert.equal(hear(reopened.bench,reopened.clip).takes[1].beat,2);
});

test('archive | two clip receipts reopen independently without merging readings',()=>{
  const bench=signed();
  const bass=four(bench,visit(fit(bench,'bass')));
  const treble=four(bench,visit(fit(bench,'treble')));
  const reopened=decode(encode(bench,treble,[bass,treble]));
  assert.deepEqual(reopened.receipts.map(r=>r.serial),['BC-612','TC-218']);
  assert.equal(reopened.receipts[0].takes[0].notes[0].stop,2);
  assert.equal(reopened.receipts[1].takes[0].notes[0].stop,0);
});

test('archive | covered clip with missing evidence still round-trips its raw readings',()=>{
  const bench=signed();
  const covered=four(bench,visit(fit(bench,'covered')));
  const reopened=decode(encode(bench,covered,[covered]));
  assert.equal(reopened.receipts[0].probes[5].observed,false);
  assert.equal(reopened.receipts[0].takes[2].notes.at(-1).pitch,null);
});

test('part | fixed printed score satisfies both work order limits',()=>{
  assert.deepEqual(totals({strokes:finished().strokes}),{span:2,shift:3});
  assert.equal(verdict(signed(),four(signed(),visit(fit(signed(),'bass')))).result,'签收');
});
