import {observations,scores,strings} from './frets.mjs';
import {gripsFor} from './planner.mjs';

// A pitch-only old trace (PNG / WAV) can correspond to many real grips.
// If more than one survives the lesson hand limit, the true grip is
// unidentifiable from sound alone and a backlog item must be recorded.
export function ambiguousTraces(scoreKey) {
  const score=scores[scoreKey];
  if(!score)throw new RangeError('Choose a printed original score.');
  return score.notes.map((notes,index)=>({
    beat:index+1,
    notes,
    grips:gripsFor(notes),
    teachable:gripsFor(notes).filter(grip=>grip.span<=score.hand),
    backlog:gripsFor(notes).filter(grip=>grip.span<=score.hand).length>1
      ? '旧图/试听仅留音高，多种可行与不合实际抓法听样相同，实际手幅与手位待补原票。'
      : null,
  }));
}

// Parse an actual native-stop ticket CSV (the format exported by evidence).
// Missing rows for a printed beat are detected instead of guessed.
export function parseTicket(text) {
  const lines=String(text).trim().split(/\r?\n/).filter(Boolean);
  const header=lines.shift()?.split(',');
  const expectedHeader='session,beat,string_low_to_high,fret,note,hand_position,hand_span';
  if(!header||header.join(',')!==expectedHeader)throw new Error('票据头不是原拨 CSV，拒绝认领。');
  const core=[1,2,3,4]; // beat/string/fret/note must be integers; anchor/span are recomputed
  const rows=lines.map(line=>line.split(',').map((value,index)=>core.includes(index)?Number(value):value));
  if(rows.some(cells=>core.some(index=>!Number.isInteger(cells[index])))){
    throw new Error('票据含缺项或非整数原读，按缺证待补处理。');
  }
  const byBeat=new Map();
  for(const cells of rows){
    const [session,beat,stringNumber,fret,note,anchor,span]=cells;
    if(!byBeat.has(beat))byBeat.set(beat,{session,beat,rows:[]});
    byBeat.get(beat).rows.push({
      string:stringNumber-1,fret,note,
      anchor:anchor===''?null:Number(anchor),
      span:span===''?null:Number(span),
    });
  }
  return [...byBeat.values()].sort((a,b)=>a.beat-b.beat);
}

function readBeat(scoreKey,entry) {
  const score=scores[scoreKey];
  const notes=score.notes[entry.beat-1];
  const issues=[];
  if(!notes)return {beat:entry.beat,ok:false,issues:['该拍不在原谱范围，非本工单原读。']};
  if(entry.rows.length!==3){
    issues.push(`每拍须三根不同原弦实拨，本票仅 ${entry.rows.length} 条原读，列为缺项。`);
  }
  const used=new Set();
  for(const row of entry.rows){
    if(!strings[row.string])issues.push(`第 ${row.beat} 拍出现非原弦序号 ${row.string+1}。`);
    if(used.has(row.string))issues.push(`第 ${row.beat} 拍原弦 ${row.string+1} 被重复占用，不满足三根不同原弦。`);
    used.add(row.string);
    if(row.note!==strings[row.string].open+row.fret)issues.push(`第 ${row.beat} 拍 ${strings[row.string].name} 的品/音原读自相矛盾。`);
  }
  const shape=Array(strings.length).fill(null);
  for(const row of entry.rows)shape[row.string]=row.fret;
  let observation=null;
  try{
    observation=observations(shape);
    for(const row of entry.rows){
      if(row.anchor!==null&&row.anchor!==observation.anchor)issues.push('票据手位与按正品最小值重算不一致。');
      if(row.span!==null&&row.span!==observation.span)issues.push('票据手幅与最大减最小重算不一致。');
    }
    if(JSON.stringify(observation.notes)!==JSON.stringify([...notes].sort((a,b)=>a-b))){
      issues.push('票据实际音高与原谱目标不符。');
    }
  }catch(error){issues.push(error.message);}
  return {beat:entry.beat,session:entry.session,shape,observation,ok:issues.length===0,issues};
}

// Identify an imported ticket against the printed score. Two separate tickets
// are recognised as two operations; their shapes are never merged into one
// supposed grip.
export function identifyTicket(scoreKey,entries) {
  const sessions=[...new Set(entries.map(entry=>entry.session))];
  const beats=entries.map(entry=>readBeat(scoreKey,entry));
  const score=scores[scoreKey];
  const missingBeats=score.notes
    .map((_,index)=>index+1)
    .filter(beat=>!entries.some(entry=>entry.beat===beat));
  const operations=beats.map(beat=>({
    beat:beat.beat,
    ok:beat.ok,
    shape:beat.shape,
    anchor:beat.observation?.anchor??null,
    span:beat.observation?.span??null,
    notes:beat.observation?.notes??null,
    issues:beat.issues,
  }));
  return {
    scoreKey,
    sessions,
    operations,
    missingBeats,
    complete:missingBeats.length===0&&operations.every(op=>op.ok),
    backlog:[
      ...missingBeats.map(beat=>`第 ${beat} 拍原票缺项，待补真实弦品原读。`),
      ...operations.flatMap(op=>op.issues),
    ],
  };
}

// Given two independently recognised tickets for the same printed beat,
// compare their real spans without treating either ticket as the other's grip.
export function compareOperations(scoreKey,beatEntriesA,beatEntriesB) {
  const a=identifyTicket(scoreKey,beatEntriesA);
  const b=identifyTicket(scoreKey,beatEntriesB);
  const opA=a.operations[0],opB=b.operations[0];
  const limit=scores[scoreKey].hand;
  const passes=op=>op.ok&&op.span<=limit;
  return {
    a:{shape:opA.shape,span:opA.span,passes:passes(opA)},
    b:{shape:opB.shape,span:opB.span,passes:passes(opB)},
    recommended:passes(opA)&&!passes(opB)?'a':passes(opB)&&!passes(opA)?'b':passes(opA)&&passes(opB)?'both':null,
    note:'两份票据按各自原读独立重算，未把另一票当作本票抓法。',
  };
}
