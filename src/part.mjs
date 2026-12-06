import {scores} from './frets.mjs';

export function totals({strokes}) {
  return {
    span:strokes.reduce((value,stroke)=>Math.max(value,stroke.span),0),
    shift:strokes.reduce((value,stroke,index)=>index===0?0:value+Math.abs(stroke.anchor-strokes[index-1].anchor),0),
  };
}

export function remaining(bench) {
  return scores[bench.score].notes.slice(bench.strokes.length);
}

export function matchesPart(bench) {
  return bench.strokes.every(row=>row.notes.every((pitch,index)=>pitch===row.expected[index]));
}

export function fitsLimits(bench, limit=scores[bench.score]) {
  const cost=totals(bench);
  return cost.shift<=limit.shift&&cost.span<=limit.hand;
}

export function complete(bench) {
  return !remaining(bench).length&&matchesPart(bench)&&fitsLimits(bench);
}
