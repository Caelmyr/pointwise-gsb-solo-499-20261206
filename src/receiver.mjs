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
