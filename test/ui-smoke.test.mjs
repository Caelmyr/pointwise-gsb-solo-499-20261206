// Minimal DOM stub to drive the real app.mjs UI logic without a browser.
// Not a product file: only used by the UI smoke test. Fret-level domain
// correctness is covered by fret/planner/duty unit tests; here we exercise
// button wiring, panel rendering, receipts, persistence and backlog display.
class El {
  constructor(tag='div'){
    this.tagName=tag.toUpperCase();this.children=[];this.handlers={};this._text='';this._value='';
    this.disabled=false;this.hidden=false;this.checked=false;this.files=[];this.className='';
    this._id='';this.dataset={};this.style={};
    this.classList={_set:new Set(),add:c=>this.classList._set.add(c),remove:c=>this.classList._set.delete(c),
      toggle:(c,on)=>{const want=on??!this.classList._set.has(c);if(want)this.classList._set.add(c);else this.classList._set.delete(c);return want;},
      contains:c=>this.classList._set.has(c)};
  }
  get id(){return this._id;}
  set id(v){this._id=v;registry[v]=this;}
  get textContent(){return this.children.length?this.children.map(c=>c.textContent??'').join(' '):this._text;}
  set textContent(v){this._text=String(v);this.children=[];}
  get value(){return this._value;}
  set value(v){this._value=v==null?'':String(v);}
  append(...kids){for(const k of kids)this.children.push(k);return this;}
  appendChild(k){this.children.push(k);return k;}
  replaceChildren(...kids){this.children=kids;}
  addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
  dispatch(type,payload){
    const event={...payload,target:this};
    for(const fn of this.handlers[type]??[])fn(event);
    if(type==='click'&&typeof this.onclick==='function')this.onclick(event);
    if(type==='change'&&typeof this.onchange==='function')this.onchange(event);
  }
  click(){this.dispatch('click');}
  add(option){this.children.push(option);}
  getContext(){return {fillRect(){},fillStyle:''};}
  toBlob(cb){cb(new Blob(['x']));}
  flatInputs(){return this.children.flatMap(c=>c.children??[]).filter(x=>x instanceof El&&x.tagName==='INPUT');}
  querySelectorAll(sel){
    if(sel==='.blocked input')return registry['plan-blocked'].flatInputs();
    if(sel==='.blocked input:checked')return registry['plan-blocked'].flatInputs().filter(x=>x.checked);
    return [];
  }
}
class OptionEl extends El{constructor(text,value){super('option');this.textContent=text;this.value=value??text;}}
const registry={};
const documentStub={
  getElementById(id){
    if(!registry[id]){
      registry[id]=new El('div');
      if(id==='score'||id==='duty-score'||id==='head')registry[id].value=id==='head'?'bass':'demo';
      if(id==='plan-span')registry[id].value='3';
      if(id==='plan-shift')registry[id].value='8';
      if(id==='status')registry[id].tagName='OUTPUT';
    }
    return registry[id];
  },
  createElement(tag){return tag==='option'?new OptionEl():new El(tag);},
  createTextNode(text){return {nodeType:3,textContent:text};},
  querySelectorAll(){return [];},
  body:new El('body'),
};
globalThis.document=documentStub;
globalThis.window={};
globalThis.Node=class{};
globalThis.Option=OptionEl;
Object.defineProperty(globalThis,'crypto',{value:{randomUUID:()=>'UI-SMOKE-0001'},configurable:true});
const memoryStore=new Map();
globalThis.localStorage={getItem:k=>memoryStore.has(k)?memoryStore.get(k):null,setItem:(k,v)=>memoryStore.set(k,String(v)),removeItem:k=>memoryStore.delete(k)};
globalThis.URL={createObjectURL:()=>'blob:fake',revokeObjectURL(){}};
globalThis.Blob=class{constructor(parts){this.parts=parts;}};
const csvLines=[
  'session,beat,string_low_to_high,fret,note,hand_position,hand_span',
  'UI-SMOKE-0001,1,1,12,52,9,3',
  'UI-SMOKE-0001,1,2,10,55,9,3',
  'UI-SMOKE-0001,1,3,9,59,9,3','',
];
globalThis.FileReader=class{readAsText(){setTimeout(()=>{this.result=csvLines.join('\n');this.onload({target:this});},0);}};

const {fresh,record}=await import('../src/bench.mjs');
await import('../src/app.mjs');
const $=id=>documentStub.getElementById(id);
const assert=await import('node:assert/strict');
const set=(b,s)=>s.reduce((st,f,i)=>record(st,['stop',i,f]),b);
const play=(b,s)=>record(set(b,s),['play']);

// initial render of every panel
assert.match($('scoreline').textContent,/Single chord/);
assert.equal($('strokes').children.length,0);
assert.equal($('duty-traces').children.length,1);
assert.match($('duty-backlog').textContent,/待补/);
assert.match($('plan-summary').textContent,/非支配取舍/);

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const click=async id=>{$(id).click();await tick();};

// a fresh bench is rendered through the app's own render path
await click('new');
assert.match($('scoreline').textContent,/第 1 拍目标 52 \/ 55 \/ 59/);

// four-part work order built with the domain API, then driven through app buttons
const fixed=[[10,10,9,null,null,null],[12,11,null,null,0,null],[null,12,11,null,null,0],[12,10,10,null,null,null]];
$('score').value='four';await click('new');
let bench=fixed.reduce(play,fresh('four','UI-SMOKE-0001'));
bench=record(bench,['issue']);
// push the sealed bench into the running app by reopening its archive
const {encode}=await import('../src/archive.mjs');
const archiveText=encode(bench,null,[]);
memoryStore.set('fret-relay-work-v1',archiveText);
await click('reopen');
assert.match($('seal').textContent,/原封/);
assert.equal($('fit').disabled,false);

// bass clip: six probes, four beats, real sign-off
await click('fit');
for(let i=0;i<6;i++){await click('probe');}
assert.equal($('probe').disabled,true);
for(let i=0;i<4;i++){await click('hear');}
assert.match($('verdict').textContent,/签收/);
await click('receive-save');
assert.equal($('receipts').children.length,1);

// covered clip: occlusion becomes an explicit backlog item
$('head').value='covered';await click('fit');
for(let i=0;i<6;i++){await click('probe');}
for(let i=0;i<4;i++){await click('hear');}
assert.match($('verdict').textContent,/待补/);
assert.match($('verdict').textContent,/遮挡/);

// half archive: a bass clip with only the first replayed beat
$('head').value='bass';await click('fit');
for(let i=0;i<6;i++){await click('probe');}
await click('hear');
assert.equal($('half-save').disabled,false);
await click('half-save');
assert.match($('status').value,/半档/);

// duty page CSV import and persistence
const pickCsv=async()=>{
  const input=$('duty-file');input.files=[{name:'ticket.csv'}];input.dispatch('change');
  for(let i=0;i<4;i++)await tick();
};
await click('duty-a');await pickCsv();
assert.match($('duty-tickets').textContent,/手幅 3/);
await click('duty-b');await pickCsv();
await click('duty-compare');
assert.match($('duty-backlog').textContent,/比较/);
await click('duty-save');
assert.equal(memoryStore.has('fret-relay-duty-v1'),true);

// planner on an open order: with one real beat played, tightening the span to
// zero leaves the remaining beats without a feasible continuation
const openBench=play(fresh('four','OPEN-PLAN-1'),fixed[0]);
memoryStore.set('fret-relay-work-v1',encode(openBench,null,[]));
await click('reopen');
$('plan-span').value='0';$('plan-span').dispatch('change');await tick();
assert.match($('plan-summary').textContent,/待补|无可行/);
await click('plan-reset');
assert.match($('plan-summary').textContent,/非支配取舍/);

// restore the sealed order and confirm a frozen order refuses re-planning
memoryStore.set('fret-relay-work-v1',archiveText);
await click('reopen');
assert.match($('plan-summary').textContent,/冻结/);

// narrow screen toggle and full persistence round trip
await click('narrow');
assert.equal(documentStub.body.classList.contains('narrow'),true);
await click('save');
await click('reopen');
assert.match($('seal').textContent,/原封/);

console.log('UI smoke: all panel renders and button interactions passed');
