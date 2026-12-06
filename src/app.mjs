import {fretLimit,heads,scores,strings} from './frets.mjs';
import {fresh,record} from './bench.mjs';
import {remaining,totals} from './part.mjs';
import {fit,hear,legacyReceipt,probe} from './receiver.mjs';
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
  const newBench=score=>fresh(score,crypto.randomUUID());
  let bench=newBench('demo'),clip=null,receipts=[],preview=null;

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
      const row=element('tr');cells.forEach(content=>row.append(element('td',content??'未读')));return row;
    }));
  }
  function operate(action,message) {
    try {action();ui('status').value=message;} catch(error) {ui('status').value=error.message;}
    render();
  }
  function commit(event) {bench=record(bench,event);}
  function render() {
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
    ui('seal').textContent=bench.seal?`原封 ${bench.seal}`:'';
    ui('play').disabled=!view.mayStop;ui('issue').disabled=!view.mayIssue;
    for (const id of ['png','wav','csv']) ui(id).disabled=!bench.strokes.length;
    ui('fit').disabled=!view.mayFit;
    ui('probe').disabled=!view.mayProbe;
    ui('hear').disabled=!view.mayHear;
    for (const id of ['hearing-csv','hearing-wav']) ui(id).disabled=!clip?.takes.length;
    ui('receive-save').disabled=!view.mayKeep;
    ui('head-id').textContent=clip?`${heads[clip.clip].name} · ${clip.serial} · 已实拨 ${clip.takes.length}/${bench.strokes.length} 拍`:'先签发四拍原封，再装独立实夹。';
    ui('calibration').replaceChildren(...strings.map((s,index)=>{
      const item=clip?.probes[index];
      return element('output',`${s.name} · ${!item?'未读':item.observed?`${item.stop} 品`:'遮挡待补'}`);
    }));
    appendRows(ui('heard'),(clip?.takes??[]).flatMap(t=>t.notes.map(n=>[t.beat,strings[n.string].name,n.fret,n.source,n.stop,n.actualFret,n.pitch])));
    ui('legacy').textContent=legacyReceipt(bench,clip);
    ui('receipts').replaceChildren(...receipts.map(item=>{
      const row=element('article');row.className='receipt';
      const csv=element('button','下载该夹原票');csv.onclick=()=>save(receiverCsv(item),`${item.serial}-raw.csv`,'text/csv');
      row.append(element('strong',`${item.serial} · ${legacyReceipt(bench,item)}`),element('small',item.seal),csv);return row;
    }));
    paintRoll(ui('roll'),bench.strokes);
  }
  function restore(text) {
    ({bench,clip,receipts}=decode(text));ui('score').value=bench.score;
    if (clip) ui('head').value=clip.clip;
    setPreview(bench.strokes.map(r=>r.notes));
  }
  ui('new').onclick=()=>operate(()=>{bench=newBench(ui('score').value);clip=null;receipts=[];setPreview([]);},'已另开原谱');
  ui('play').onclick=()=>operate(()=>{commit(['play']);setPreview(bench.strokes.map(r=>r.notes));},'本组实拨已写入原账');
  ui('issue').onclick=()=>operate(()=>commit(['issue']),'原谱已签发');
  ui('fit').onclick=()=>operate(()=>{clip=fit(bench,ui('head').value);},'已装夹，请逐弦实测');
  ui('probe').onclick=()=>operate(()=>{clip=probe(clip);},'实夹已过一个标位');
  ui('hear').onclick=()=>operate(()=>{clip=hear(bench,clip);setPreview(clip.takes.map(t=>t.notes.map(n=>n.pitch)));},'已独立复拨一拍');
  ui('receive-save').onclick=()=>operate(()=>{receipts=[...receipts.filter(r=>r.serial!==clip.serial),clip];},'当前实夹原票已独立留存');
  ui('save').onclick=()=>operate(()=>localStorage.setItem(storageKey,encode(bench,clip,receipts)),'原班档已保存');
  ui('reopen').onclick=()=>operate(()=>restore(localStorage.getItem(storageKey)??''),'已重开原班');
  ui('open').onchange=async()=>{const file=ui('open').files[0];if(file){const text=await file.text();operate(()=>restore(text),'已打开原班档');ui('open').value='';}};
  ui('download').onclick=()=>save(encode(bench,clip,receipts),'fret-relay-run.json','application/json');
  ui('csv').onclick=()=>save(sourceCsv(bench),'native-stops.csv','text/csv');
  ui('wav').onclick=()=>save(wav(bench.strokes.map(r=>r.notes)),'native-play.wav','audio/wav');
  ui('png').onclick=()=>ui('roll').toBlob(blob=>save(blob,'legacy-pitch.png','image/png'));
  ui('hearing-csv').onclick=()=>save(receiverCsv(clip),`${clip.serial}-raw.csv`,'text/csv');
  ui('hearing-wav').onclick=()=>save(wav(clip.takes.map(t=>t.notes.map(n=>n.pitch))),`${clip.serial}-heard.wav`,'audio/wav');
  render();
}

if (typeof document!=='undefined') start();
