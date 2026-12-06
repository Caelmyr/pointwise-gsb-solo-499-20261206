import { heads, stoppedNote, strings } from './frets.mjs';

export function fit(bench,key) {
  if (!bench.seal || bench.score!=='four') throw new RangeError('Issue a real four-beat part before fitting a clip.');
  if (!Object.hasOwn(heads,key)) throw new RangeError('Choose a physical clip.');
  return { seal:bench.seal, clip:key, serial:heads[key].serial, probes:[], takes:[] };
}

export function probe(clip) {
  if (!clip || clip.probes.length>=strings.length) throw new RangeError('Fit a clip with a remaining mark.');
  const string=clip.probes.length;
  const stop=heads[clip.clip].lip[string];
  return {...clip,probes:[...clip.probes,{string,stop,observed:stop!==null}]};
}

export function hear(bench,clip) {
  if (!clip || clip.seal!==bench.seal || clip.probes.length!==strings.length) {
    throw new RangeError('Use this sealed original and first visit all six clip marks.');
  }
  const stroke=bench.strokes[clip.takes.length];
  if (!stroke) throw new RangeError('All four actual beats were heard.');
  const notes=stroke.measured.map(({string,fret,pitch})=>{
    const stop=clip.probes[string].stop;
    const actualFret=stop===null?null:Math.max(fret,stop);
    return {string,fret,source:pitch,stop,actualFret,pitch:actualFret===null?null:stoppedNote(string,actualFret)};
  });
  return {...clip,takes:[...clip.takes,{beat:stroke.beat,notes}]};
}

export function legacyReceipt(bench,clip) {
  if (!clip || clip.seal!==bench.seal || clip.takes.length!==bench.strokes.length) return '旧回执待录';
  return clip.takes.every((take,i)=>take.notes.map(row=>row.source).sort((a,b)=>a-b).every((n,j)=>n===bench.strokes[i].expected[j]))
    ? '旧回执签收' : '旧回执退回';
}

// Per real string, per beat: can the clip's actual heard note equal the
// printed source note? A covered mouth gives no evidence and stays pending;
// no reading is borrowed from another clip or another string.
function noteVerdict(note,expected) {
  if(note.actualFret===null||note.pitch===null)return {result:'待补',detail:`${expected} 号音口遮挡，实听缺证待补，不借他夹原读。`};
  if(note.pitch===note.source&&expected.includes(note.source))return {result:'同',detail:`实听 ${note.pitch} 与原谱一致。`};
  return {result:'异',detail:`实听 ${note.pitch} 偏离原音 ${note.source}。`};
}

export function verdict(bench,clip) {
  if(!clip||clip.seal!==bench.seal)return {result:'待补',backlog:['实夹尚未对应当前原封。'],beats:[]};
  const beats=clip.takes.map(take=>{
    const stroke=bench.strokes[take.beat-1];
    const notes=take.notes.map(note=>({...note,...noteVerdict(note,stroke.expected)}));
    const covered=notes.some(note=>note.result==='待补');
    const wrong=notes.some(note=>note.result==='异');
    return {
      beat:take.beat,
      notes,
      result:wrong?'退回':covered?'待补':'签收',
    };
  });
  const backlog=beats
    .flatMap(beat=>beat.notes.filter(note=>note.result==='待补').map(note=>`第 ${beat.beat} 拍 ${strings[note.string].name} 夹口遮挡，待补实测后复听。`));
  const complete=clip.takes.length===bench.strokes.length;
  let result='待补';
  if(complete){
    result=beats.some(beat=>beat.result==='退回')?'退回':beats.some(beat=>beat.result==='待补')?'待补':'签收';
  }
  if(!complete)backlog.push(`仅复拨 ${clip.takes.length}/${bench.strokes.length} 拍，半档留存，冷开从第 ${clip.takes.length+1} 拍继续。`);
  return {result,complete,backlog,beats};
}

export function isHalfArchive(bench,clip) {
  return Boolean(clip)&&clip.seal===bench.seal&&clip.takes.length>0&&clip.takes.length<bench.strokes.length;
}
