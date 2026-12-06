import {fretLimit,heads,scores,strings} from './frets.mjs';
import {fresh,record} from './bench.mjs';
import {remaining,totals} from './part.mjs';
import {continuation} from './planner.mjs';
import {ambiguousTraces,identifyTicket,parseTicket} from './duty.mjs';
import {fit,hear,isHalfArchive,legacyReceipt,probe,verdict} from './receiver.mjs';
import {decode,encode} from './archive.mjs';
import {paintRoll,receiverCsv,sourceCsv,wav} from './evidence.mjs';

export function viewState(bench,clip) {
  const score=scores[bench.score], target=remaining(bench)[0];
  const takeCount=clip?.takes.length??0;
  const calibrated=clip?.probes.length===strings.length;
  return {
    target, count:bench.strokes.length, beats:score.notes.length, hand:score.hand, shift:score.shift,
    mayStop:Boolean(target)&&!bench.seal,
    mayIssue:!target&&!bench.seal,
    mayFit:Boolean(bench.seal)&&bench.score==='four',
    mayProbe:Boolean(clip)&&!calibrated,
    mayHear:calibrated&&takeCount<bench.strokes.length,
    mayKeep:takeCount>0&&takeCount===score.notes.length,
  };
}

function start() {
  const ui=id=>document.getElementById(id);
  const element=(name,text)=>{const item=document.createElement(name);if(text!==undefined)item.textContent=text;return item;};
  const storageKey='fret-relay-work-v1';
  const dutyKey='fret-relay-duty-v1';
  const newBench=score=>fresh(score,crypto.randomUUID());
  let bench=newBench('demo'),clip=null,receipts=[],preview=null;
  let duty={a:null,b:null,backlog:[]};
  let planOverrides={maxSpan:3,maxShift:8,blocked:[]};

  function save(data,name,type) {
    const url=URL.createObjectURL(new Blob([data],{type}));
    const link=element('a');link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function setPreview(beats) {
    if (preview) URL.revokeObjectURL(preview);
    preview=URL.createObjectURL(new Blob([wav(beats)],{type:'audio/wav'}));ui('audio').src=preview;
  }
  function appendRows(root,rows) {
    root.replaceChildren(...rows.map(cells=>{
      const row=element('tr');cells.forEach(content=>{
        const cell=element('td');
        if(content instanceof Node)cell.append(content);else cell.textContent=content??'未读';
        row.append(cell);
      });return row;
    }));
  }
  function badge(result) {
    const span=element('span',result==='签收'||result==='同'?'同':result==='退回'||result==='异'?'异':'待补');
    span.className=`badge ${result==='签收'||result==='同'?'ok':result==='退回'||result==='异'?'bad':'pending'}`;
    return span;
  }
  async function operate(action,message) {
    try {await action();ui('status').value=message;} catch(error) {ui('status').value=error.message;}
    render();
  }
  function commit(event) {bench=record(bench,event);}

  function renderBench() {
    const score=scores[bench.score], view=viewState(bench,clip), next=view.target, cost=totals(bench);
    ui('scoreline').textContent=`${score.name} · ${next?`第 ${bench.strokes.length+1} 拍目标 ${next.join(' / ')}`:'原谱实弹已齐'} · 手幅限 ${score.hand} · 换把限 ${score.shift}`;
    const slots=strings.map(({name},string)=>{
      const cell=element('label',name),select=element('select');select.id=`fret-${string}`;
      select.add(new Option('静弦','mute'));
      for (let f=0;f<=fretLimit;f++) select.add(new Option(f===0?'0 · 空弦':`${f} 品`,String(f)));
      select.value=bench.shape[string]??'mute';select.disabled=!view.mayStop;
      select.onchange=()=>operate(()=>commit(['stop',string,select.value==='mute'?null:Number(select.value)]),'已改当前品位');
      cell.append(select);return cell;
    });
    ui('strings').replaceChildren(...slots);
    appendRows(ui('strokes'),bench.strokes.map(r=>[r.beat,r.notes.join(' · '),r.measured.map(n=>`${strings[n.string].name.split(' · ')[0]}弦/${n.fret}品`).join('，'),r.anchor,r.span]));
    ui('totals').textContent=`已弹 ${bench.strokes.length}/${score.notes.length} 拍 · 累计换把 ${cost.shift} 品 · 最大手幅 ${cost.span} 品`;
    ui('seal').textContent=bench.seal?`原封 ${bench.seal}${isHalfArchive(bench,clip)?' · 当前实夹为半档，冷开从下一拍继续':''}`:'';
    ui('play').disabled=!view.mayStop;ui('issue').disabled=!view.mayIssue;
    for (const id of ['png','wav','csv']) ui(id).disabled=!bench.strokes.length;
    ui('fit').disabled=!view.mayFit;
    ui('probe').disabled=!view.mayProbe;
    ui('hear').disabled=!view.mayHear;
    ui('half-save').disabled=!isHalfArchive(bench,clip);
    for (const id of ['hearing-csv','hearing-wav']) ui(id).disabled=!clip?.takes.length;
    ui('receive-save').disabled=!view.mayKeep;
  }

  function renderReceiver() {
    ui('head-id').textContent=clip?`${heads[clip.clip].name} · ${clip.serial} · 已实拨 ${clip.takes.length}/${bench.strokes.length} 拍`:'先签发四拍原封，再装独立实夹。';
    ui('calibration').replaceChildren(...strings.map((s,index)=>{
      const item=clip?.probes[index];
      return element('output',`${s.name} · ${!item?'未读':item.observed?`${item.stop} 品（实测 0 即未抬高夹口）`:'遮挡待补'}`);
    }));
    const v=clip?verdict(bench,clip):null;
    appendRows(ui('heard'),(clip?.takes??[]).flatMap(t=>{
      const beatVerdict=v?.beats.find(row=>row.beat===t.beat);
      return t.notes.map((n,index)=>[t.beat,strings[n.string].name,n.fret,n.source,n.stop,n.actualFret,n.pitch,badge(beatVerdict?.notes[index]?.result??'待补')]);
    }));
    ui('legacy').textContent=legacyReceipt(bench,clip);
    const verdictLine=v?`真实收退：${v.result}${v.backlog.length?` · ${v.backlog.join('；')}`:''}`:'';
    ui('verdict').textContent=verdictLine;
    ui('receipts').replaceChildren(...receipts.map(item=>{
      const row=element('article');row.className='receipt';
      const actions=element('div');actions.className='receipt-actions';
      const csv=element('button','下载该夹原表 CSV');csv.onclick=()=>save(receiverCsv(item),`${item.serial}-raw.csv`,'text/csv');
      const hearWav=element('button','独立实音 WAV');hearWav.onclick=()=>save(wav(item.takes.map(t=>t.notes.map(n=>n.pitch))),`${item.serial}-heard.wav`,'audio/wav');
      const reopen=element('button','独立重开本回执');reopen.onclick=()=>{
        const opened=decode(encode(bench,item,[]));clip=opened.clip;render();ui('status').value=`已独立打开 ${item.serial} 原回执，不借其他夹原读。`;
      };
      actions.append(csv,hearWav,reopen);
      row.append(element('strong',`${item.serial} · 原封 ${item.seal}`),element('small',legacyReceipt(bench,item)+' · '+verdict(bench,item).result),actions);
      return row;
    }));
  }

  function renderDuty() {
    const scoreKey=ui('duty-score').value;
    const traces=ambiguousTraces(scoreKey);
    ui('duty-traces').replaceChildren(...traces.map(trace=>{
      const article=element('article');
      article.append(element('strong',`第 ${trace.beat} 拍 · 旧音 ${trace.notes.join(' / ')}`));
      article.append(element('p',`旧图/试听可对应的真实抓法共 ${trace.grips.length} 种，其中手幅≤${scores[scoreKey].hand} 的教学可行抓法 ${trace.teachable.length} 种。`));
      if(trace.backlog)article.append(element('p',`待补：${trace.backlog}`));
      return article;
    }));
    const ticketCard=(label,result)=>{
      const article=element('article');
      article.append(element('strong',`${label}${result?` · 工单 ${result.sessions.join('，')||'未知'}`:''}`));
      if(!result){article.append(element('p','尚未导入实际原票。'));return article;}
      for(const op of result.operations){
        article.append(element('p',`第 ${op.beat} 拍：手位 ${op.anchor??'—'} · 手幅 ${op.span??'—'} · 实际音 ${(op.notes??[]).join(' / ')||'缺项'} · ${op.ok?'原读自洽':'见待补'}`));
      }
      if(result.missingBeats.length)article.append(element('p',`缺项拍：${result.missingBeats.join('、')}`));
      return article;
    };
    ui('duty-tickets').replaceChildren(ticketCard('甲票',duty.a),ticketCard('乙票',duty.b));
    const allBacklog=[
      ...traces.filter(t=>t.backlog).map(t=>t.backlog),
      ...(duty.a?.backlog??[]).map(line=>`[甲票] ${line}`),
      ...(duty.b?.backlog??[]).map(line=>`[乙票] ${line}`),
      ...duty.backlog,
    ];
    ui('duty-backlog').replaceChildren(...allBacklog.map(line=>element('li',line)));
  }

  function blockedStrings() {
    return [...document.querySelectorAll('.blocked input:checked')].map(input=>Number(input.value));
  }
  function renderPlan() {
    const fieldset=ui('plan-blocked');
    if(!fieldset.children.length){
      strings.forEach((s,index)=>{
        const label=element('label');const box=document.createElement('input');
        box.type='checkbox';box.value=String(index);box.checked=planOverrides.blocked.includes(index);
        label.append(box,document.createTextNode(s.name));fieldset.append(label);
      });
    }
    let result;
    try{
      result=bench.seal?{feasible:false,reason:'原封已冻结，试排请另开工单。',options:[],prefixBeats:bench.strokes.length,prefixCost:totals(bench),limits:planOverrides,blocked:blockedStrings()}
        :continuation(bench,{...planOverrides,blocked:blockedStrings()});
    }catch(error){result={feasible:false,reason:error.message,options:[]};}
    const summary=ui('plan-summary');
    if(!result.feasible){
      summary.textContent=`前缀 ${result.prefixBeats??bench.strokes.length} 拍真实费用保留 · ${result.reason??'无可行取舍'}`;
    }else{
      summary.textContent=`前缀 ${result.prefixBeats} 拍真实换把 ${result.prefixCost.shift} / 手幅 ${result.prefixCost.span} 已计入 · 非支配取舍 ${result.options.length} 条（相同代价不同用弦并列，试排不签工票）`;
    }
    appendRows(ui('plan-rows'),result.options.map((plan,index)=>[
      index+1,plan.shift,plan.span,
      plan.shapes.map(shape=>shape.map((fret,s)=>fret===null?'':`${strings[s].name.split(' · ')[0]}:${fret}`).filter(Boolean).join(' ')).join(' ‖ '),
    ]));
  }

  function render() {
    renderBench();
    paintRoll(ui('roll'),bench.strokes);
    renderReceiver();
    renderDuty();
    renderPlan();
  }
  function restore(text) {
    ({bench,clip,receipts}=decode(text));ui('score').value=bench.score;
    if (clip) ui('head').value=clip.clip;
    setPreview(bench.strokes.map(r=>r.notes));
  }

  // tabs
  document.querySelectorAll('.tab').forEach(tab=>{
    tab.onclick=()=>{
      document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t===tab));
      const key=tab.dataset.tab;
      for(const panel of document.querySelectorAll('.panel'))panel.classList.toggle('active',panel.id===`panel-${key}`||(key==='bench'&&panel.id==='panel-evidence'));
    };
  });

  ui('new').onclick=()=>operate(()=>{bench=newBench(ui('score').value);clip=null;receipts=[];setPreview([]);planOverrides={maxSpan:scores[bench.score].hand,maxShift:scores[bench.score].shift,blocked:[]};},'已另开原谱');
  ui('play').onclick=()=>operate(()=>{commit(['play']);setPreview(bench.strokes.map(r=>r.notes));},'本组实拨已写入原账');
  ui('issue').onclick=()=>operate(()=>commit(['issue']),'原谱已签发');
  ui('narrow').onclick=()=>{document.body.classList.toggle('narrow');ui('status').value=document.body.classList.contains('narrow')?'已换窄屏，原档在此宽度续开。':'已退出窄屏。';};
  ui('fit').onclick=()=>operate(()=>{clip=fit(bench,ui('head').value);},'已装夹，请逐弦实测');
  ui('probe').onclick=()=>operate(()=>{clip=probe(clip);},'实夹已过一个标位');
  ui('hear').onclick=()=>operate(()=>{clip=hear(bench,clip);setPreview(clip.takes.map(t=>t.notes.map(n=>n.pitch)));},'已独立复拨一拍');
  ui('half-save').onclick=()=>operate(()=>{if(!isHalfArchive(bench,clip))throw new RangeError('半档只保存复拨了首拍、尚有剩余拍的实夹。');receipts=[...receipts.filter(r=>r.serial!==clip.serial),clip];},'半档已留存，冷开可从剩余拍继续。');
  ui('receive-save').onclick=()=>operate(()=>{receipts=[...receipts.filter(r=>r.serial!==clip.serial),clip];},'当前实夹原票已独立留存');
  ui('save').onclick=()=>operate(()=>{localStorage.setItem(storageKey,encode(bench,clip,receipts));localStorage.setItem(dutyKey,JSON.stringify(duty));},'原班档与待补已保存');
  ui('reopen').onclick=()=>operate(()=>{restore(localStorage.getItem(storageKey)??'');const saved=localStorage.getItem(dutyKey);if(saved)duty=JSON.parse(saved);},'已重开原班');
  ui('open').onchange=async()=>{const file=ui('open').files[0];if(file){const text=await file.text();operate(()=>restore(text),'已打开原班档');ui('open').value='';}};
  ui('download').onclick=()=>save(encode(bench,clip,receipts),'fret-relay-run.json','application/json');
  ui('csv').onclick=()=>save(sourceCsv(bench),'native-stops.csv','text/csv');
  ui('wav').onclick=()=>save(wav(bench.strokes.map(r=>r.notes)),'native-play.wav','audio/wav');
  ui('png').onclick=()=>ui('roll').toBlob(blob=>save(blob,'legacy-pitch.png','image/png'));
  ui('hearing-csv').onclick=()=>save(receiverCsv(clip),`${clip.serial}-raw.csv`,'text/csv');
  ui('hearing-wav').onclick=()=>save(wav(clip.takes.map(t=>t.notes.map(n=>n.pitch))),`${clip.serial}-heard.wav`,'audio/wav');

  // duty page
  let dutySlot='a';
  const readCsv=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(file);});
  const loadTicket=async slot=>{
    dutySlot=slot;ui('duty-file').click();
  };
  ui('duty-a').onclick=()=>loadTicket('a');
  ui('duty-b').onclick=()=>loadTicket('b');
  ui('duty-file').onchange=async()=>{
    const file=ui('duty-file').files[0];if(!file)return;
    await operate(async()=>{
      const text=await readCsv(file);
      const result=identifyTicket(ui('duty-score').value,parseTicket(text));
      duty={...duty,[dutySlot]:result};
    },`${dutySlot==='a'?'甲':'乙'}票已按自身原读识别，未并入另一票抓法。`);
    ui('duty-file').value='';
  };
  ui('duty-compare').onclick=()=>operate(()=>{
    if(!duty.a||!duty.b)throw new RangeError('先分别导入两份实际原票再比较。');
    const scoreKey=ui('duty-score').value;
    const cmp=compareStored(scoreKey,duty.a,duty.b);
    duty.backlog=[...duty.backlog.filter(line=>!line.startsWith('[比较]')),`[比较] 甲手幅 ${cmp.a.span}（${cmp.a.passes?'过':'不过'} ${scores[scoreKey].hand} 品限），乙手幅 ${cmp.b.span}（${cmp.b.passes?'过':'不过'}限）；推荐：${cmp.recommended==='a'?'甲票':cmp.recommended==='b'?'乙票':cmp.recommended==='both'?'两者皆可':'均不可'}。${cmp.note}`];
  },'两份票据已独立重算比较。');
  ui('duty-save').onclick=()=>operate(()=>localStorage.setItem(dutyKey,JSON.stringify(duty)),'值班待补已留存，重开后仍在。');

  function compareStored(scoreKey,a,b){
    const limit=scores[scoreKey].hand;
    const opA=a.operations[0],opB=b.operations[0];
    const passes=op=>op.ok&&op.span<=limit;
    return {
      a:{shape:opA.shape,span:opA.span,passes:passes(opA)},
      b:{shape:opB.shape,span:opB.span,passes:passes(opB)},
      recommended:passes(opA)&&!passes(opB)?'a':passes(opB)&&!passes(opA)?'b':passes(opA)&&passes(opB)?'both':null,
      note:'两份票据按各自原读独立重算，未把另一票当作本票抓法。',
    };
  }

  // planner controls
  ui('plan-span').onchange=()=>{planOverrides.maxSpan=Number(ui('plan-span').value);render();};
  ui('plan-shift').onchange=()=>{planOverrides.maxShift=Number(ui('plan-shift').value);render();};
  ui('plan-blocked').onchange=()=>render();
  ui('plan-run').onclick=()=>operate(()=>{planOverrides={maxSpan:Number(ui('plan-span').value),maxShift:Number(ui('plan-shift').value),blocked:blockedStrings()};},'已从当前工单重算，仅约束后续拍。');
  ui('plan-reset').onclick=()=>operate(()=>{planOverrides={maxSpan:scores[bench.score].hand,maxShift:scores[bench.score].shift,blocked:[]};ui('plan-span').value=planOverrides.maxSpan;ui('plan-shift').value=planOverrides.maxShift;document.querySelectorAll('.blocked input').forEach(box=>box.checked=false);},'已恢复本单原限与全部真弦。');

  render();
}

if (typeof document!=='undefined') start();
