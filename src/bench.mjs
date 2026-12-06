import { observations, scores, stoppedNote, strings } from './frets.mjs';
import {complete} from './part.mjs';

export function fresh(score, session) {
  if (!Object.hasOwn(scores,score)) throw new RangeError('Choose a printed original score.');
  if (typeof session!=='string' || !/^[a-z0-9-]{4,64}$/i.test(session)) throw new RangeError('Invalid original session number.');
  return { score, session, shape:Array(strings.length).fill(null), strokes:[], events:[], seal:null };
}

export function record(bench,event) {
  const [action,string,fret]=event;
  if (bench.seal) throw new RangeError('This issued original is frozen.');
  const next={...bench,events:[...bench.events,event]};
  const score=scores[bench.score];
  if (action==='stop') {
    if (bench.strokes.length>=score.notes.length) throw new RangeError('All printed beats are already recorded.');
    if (!Number.isInteger(string) || !strings[string]) throw new RangeError('Choose an original string.');
    if (fret!==null) stoppedNote(string,fret);
    return {...next,shape:bench.shape.with(string,fret)};
  }
  if (action==='play') {
    const expected=score.notes[bench.strokes.length];
    if (!expected) throw new RangeError('All printed beats are already recorded.');
    return {...next,strokes:[...bench.strokes,{beat:bench.strokes.length+1,expected,shape:[...bench.shape],...observations(bench.shape)}]};
  }
  if (action==='issue') {
    if (!complete(bench)) {
      throw new RangeError('Complete the actual score within its hand and travel limits before issuing.');
    }
    const seal=`${bench.session}-${bench.strokes.map(row=>row.shape.map(f=>f===null?'x':f.toString(16)).join('')).join('-')}`;
    return {...next,seal};
  }
  throw new RangeError('Unknown original bench action.');
}
