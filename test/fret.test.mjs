import test from 'node:test';
import assert from 'node:assert/strict';
import {observations,stoppedNote,strings,verifyShape} from '../src/frets.mjs';
import {fresh,record} from '../src/bench.mjs';
import {complete,fitsLimits,matchesPart,remaining,totals} from '../src/part.mjs';
import {fit,hear,legacyReceipt,probe} from '../src/receiver.mjs';
import {decode,encode} from '../src/archive.mjs';
import {viewState} from '../src/app.mjs';

const tight=[12,10,9,null,null,null], wide=[12,10,null,4,null,null];
const fixed=[[10,10,9,null,null,null],[12,11,null,null,0,null],[null,12,11,null,null,0],[12,10,10,null,null,null]];
const set=(bench,shape)=>shape.reduce((state,fret,string)=>record(state,['stop',string,fret]),bench);
const play=(bench,shape)=>record(set(bench,shape),['play']);
const initial=()=>fresh('four','TEST-001');
const finished=()=>fixed.reduce(play,initial());
const signed=()=>record(finished(),['issue']);
const visit=receiver=>Array.from({length:6}).reduce(state=>probe(state),receiver);
const four=(bench,receiver)=>Array.from({length:4}).reduce(state=>hear(bench,state),receiver);

test('frets | independent string 6 and string 1 keep different open pitches',()=>{
 assert.deepEqual(strings.map(s=>s.open),[40,45,50,55,59,64]);assert.equal(stoppedNote(5,2),66);
});
test('frets | high and low stops have the same notes with different physical spans',()=>{
 const a=observations(tight),b=observations(wide);assert.deepEqual(a.notes,b.notes);assert.deepEqual([a.span,b.span],[3,8]);
});
test('frets | open string is sounded and does not set the hand anchor',()=>{
 const a=observations([null,12,11,null,null,0]);assert.deepEqual([a.anchor,a.span,a.notes.at(-1)],[11,1,64]);
});
test('frets | silence and true zero have different meaning',()=>{
 assert.equal(observations([null,12,11,null,null,0]).measured.length,3);
 assert.throws(()=>observations([null,12,11,null,null,null]),/three/);
});
test('frets | out of range and short stops do not create another string',()=>{
 assert.throws(()=>stoppedNote(0,13),/native/);assert.throws(()=>verifyShape([1,2,3]),/six/);
});

test('bench | right first beat is actually committed only after play',()=>{
 const candidate=set(initial(),fixed[0]);assert.equal(candidate.strokes.length,0);assert.equal(record(candidate,['play']).strokes[0].anchor,9);
});
test('bench | selecting the next part cannot change an already played stroke',()=>{
 const first=play(initial(),fixed[0]);const second=set(first,fixed[1]);assert.deepEqual(second.strokes[0].shape,fixed[0]);
});
test('bench | actual fixed full source retains position history and signs',()=>{
 const b=signed();assert.deepEqual(totals(b),{span:2,shift:3});assert.match(b.seal,/TEST-001-aa9xxx/);
});
test('bench | identical audible notes spanning eight do not sign in the lesson',()=>{
 assert.throws(()=>record(play(fresh('demo','TEST-001'),wide),['issue']),/limits/);
 assert.ok(record(play(fresh('demo','TEST-001'),tight),['issue']).seal);
});
test('bench | a partial part and a frozen issue remain distinct',()=>{
 assert.throws(()=>record(play(initial(),fixed[0]),['issue']),/Complete/);
 assert.throws(()=>record(signed(),['stop',0,3]),/frozen/);
});

test('receiver | identical old receipt signs two different physical outcomes',()=>{
 const b=signed(), bass=four(b,visit(fit(b,'bass'))), treble=four(b,visit(fit(b,'treble')));
 assert.equal(legacyReceipt(b,bass),'旧回执签收');assert.equal(legacyReceipt(b,treble),'旧回执签收');
 assert.equal(bass.takes.flatMap(t=>t.notes).filter(n=>n.source!==n.pitch).length,0);
 assert.deepEqual(treble.takes.flatMap(t=>t.notes).filter(n=>n.source!==n.pitch).map(n=>[n.source,n.pitch]),[[59,61],[64,66]]);
});
test('receiver | real calibration marks are taken in their own serial order',()=>{
 const b=signed(), r=visit(fit(b,'bass'));
 assert.deepEqual(r.probes.map(n=>n.stop),[2,2,0,0,0,0]);assert.equal(r.serial,'BC-612');
 assert.throws(()=>probe(r),/remaining/);
});
test('receiver | a read notch cannot be borrowed before all actual marks are visited',()=>{
 const b=signed();assert.throws(()=>hear(b,probe(fit(b,'treble'))),/six/);assert.throws(()=>fit(initial(),'bass'),/Issue/);
});
test('receiver | covered actual fret stays unknown while other pitches play',()=>{
 const b=signed(), r=four(b,visit(fit(b,'covered')));
 assert.equal(r.probes[5].observed,false);assert.equal(r.takes[2].notes.at(-1).pitch,null);
 assert.equal(r.takes[1].notes.at(-1).pitch,59);
});
test('receiver | swapped source rejects actual continuation and partial is still pending',()=>{
 const b=signed(), r=hear(b,visit(fit(b,'bass')));
 assert.equal(legacyReceipt(b,r),'旧回执待录');assert.throws(()=>hear({...b,seal:'OTHER'},r),/sealed original/);
});

test('archive | new browser can restore immutable first beat and next real hand',()=>{
 const b=play(initial(),fixed[0]);const input=encode(b,null);
 const opened=decode(input);assert.deepEqual(opened.bench,b);assert.equal(opened.bench.strokes[0].anchor,9);
});
test('archive | unplayed next hand stays unplayed after reopening',()=>{
 const b=set(play(initial(),fixed[0]),fixed[1]);const restored=decode(encode(b,null)).bench;
 assert.equal(restored.strokes.length,1);assert.deepEqual(restored.shape,fixed[1]);
});
test('archive | imported clip actual physical reading and serial are independently recomputed',()=>{
 const b=signed(), half=hear(b,visit(fit(b,'bass')));const input=JSON.parse(encode(b,half));
 input.clip.takes[0].notes[0].pitch=61;
 assert.throws(()=>decode(JSON.stringify(input)),/disagree/);
});
test('archive | partial receiver round trips with one true beat and six probes',()=>{
 const b=signed(), half=hear(b,visit(fit(b,'treble')));const reopen=decode(encode(b,half));
 assert.deepEqual(reopen.clip,half);assert.equal(hear(reopen.bench,reopen.clip).takes[1].beat,2);
});
test('archive | two independent retained original receipts are not merged',()=>{
 const b=signed(), bass=four(b,visit(fit(b,'bass'))), treble=four(b,visit(fit(b,'treble')));
 assert.deepEqual(decode(encode(b,treble,[bass,treble])).receipts.map(r=>r.serial),['BC-612','TC-218']);
});

test('part | a true first beat keeps its present hand and next remaining pitches',()=>{
 const b=play(initial(),fixed[0]);assert.deepEqual(remaining(b),[[52,56,59],[57,61,64],[52,55,60]]);
 assert.equal(b.strokes[0].anchor,9);assert.deepEqual(totals(b),{span:1,shift:0});
});
test('part | two equal pitch lines do not share the same admissible hand span',()=>{
 const a=play(fresh('demo','TEST-001'),tight), b=play(fresh('demo','TEST-001'),wide);
 assert.equal(matchesPart(a),true);assert.equal(matchesPart(b),true);assert.equal(fitsLimits(a),true);assert.equal(fitsLimits(b),false);
});
test('part | narrow limits apply to actual prior and remaining shifts together',()=>{
 const b=finished();assert.equal(fitsLimits(b,{hand:2,shift:3}),true);
 assert.equal(fitsLimits(b,{hand:2,shift:2}),false);assert.equal(fitsLimits(b,{hand:1,shift:8}),false);
});
test('part | hearing the wrong third note does not qualify even when costs fit',()=>{
 const b=play(fresh('demo','TEST-001'),[12,10,8,null,null,null]);assert.equal(fitsLimits(b),true);
 assert.equal(matchesPart(b),false);assert.equal(complete(b),false);
});
test('part | no partial draft becomes complete merely by satisfying limits',()=>{
 const b=play(initial(),fixed[0]);assert.equal(fitsLimits(b),true);assert.equal(complete(b),false);assert.equal(complete(finished()),true);
});

test('app | opening the original board exposes its actual first target only',()=>{
 const v=viewState(initial(),null);assert.deepEqual(v.target,[50,55,59]);assert.equal(v.count,0);assert.equal(v.mayIssue,false);
});
test('app | after one real chord the count changes but issue is disabled',()=>{
 const v=viewState(play(initial(),fixed[0]),null);assert.equal(v.count,1);assert.deepEqual(v.target,[52,56,59]);assert.equal(v.mayIssue,false);
});
test('app | finished physical score can issue and its frozen original can fit',()=>{
 assert.equal(viewState(finished(),null).mayIssue,true);assert.equal(viewState(signed(),null).mayFit,true);
});
test('app | separate probe and hear are available at respective actual stages',()=>{
 const b=signed(), clip=fit(b,'bass');assert.equal(viewState(b,clip).mayProbe,true);
 assert.equal(viewState(b,clip).mayHear,false);assert.equal(viewState(b,visit(clip)).mayHear,true);
});
test('app | earlier receiver work is not eligible for a finished archive',()=>{
 const b=signed(), clip=visit(fit(b,'bass'));
 assert.equal(viewState(b,hear(b,clip)).mayKeep,false);assert.equal(viewState(b,four(b,clip)).mayKeep,true);
});
