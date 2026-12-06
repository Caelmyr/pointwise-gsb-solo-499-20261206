import {fretLimit,observations,scores,strings} from './frets.mjs';
import {totals} from './part.mjs';

// All true (string, fret) placements on native strings that can sound one pitch.
export function candidatesForPitch(pitch,{blocked=[]}={}) {
  const blockedSet=new Set(blocked);
  return strings
    .map((entry,string)=>({string,fret:pitch-entry.open}))
    .filter(({string,fret})=>!blockedSet.has(string)&&fret>=0&&fret<=fretLimit);
}

// Every physical grip (six-slot shape) whose three distinct native strings
// sound exactly the requested pitches. Open strings count as sounded stops;
// a beat with no true left-hand stop is rejected by observations().
export function gripsFor(notes,{blocked=[]}={}) {
  const perNote=notes.map(note=>candidatesForPitch(note,{blocked}));
  const grips=[];
  const walk=(index,picks)=>{
    if(index===notes.length){
      if(new Set(picks.map(pick=>pick.string)).size!==notes.length)return;
      const shape=Array(strings.length).fill(null);
      for(const pick of picks)shape[pick.string]=pick.fret;
      try{
        const info=observations(shape);
        grips.push({shape,anchor:info.anchor,span:info.span,measured:info.measured,notes:info.notes});
      }catch{/* all-open or otherwise unteachable shape is not a real grip */}
      return;
    }
    for(const candidate of perNote[index])walk(index+1,[...picks,candidate]);
  };
  walk(0,[]);
  return grips;
}

export function planOptions(scoreKey,prefixStrokes=[],overrides={}) {
  const score=scores[scoreKey];
  if(!score)throw new RangeError('Choose a printed original score.');
  const maxSpan=overrides.maxSpan??score.hand;
  const maxShift=overrides.maxShift??score.shift;
  const blocked=overrides.blocked??[];
  const startIndex=prefixStrokes.length;
  const prefixCost=totals({strokes:prefixStrokes});
  const plans=[];
  const walk=(beatIndex,shapes,prevAnchor,addedShift,seenSpan)=>{
    if(beatIndex===score.notes.length){
      plans.push({
        shapes,
        shift:prefixCost.shift+addedShift,
        span:Math.max(prefixCost.span,seenSpan),
        prefixBeats:prefixStrokes.length,
        blocked:[...blocked],
      });
      return;
    }
    for(const grip of gripsFor(score.notes[beatIndex],{blocked})){
      const shift=addedShift+(beatIndex===0?0:Math.abs(grip.anchor-prevAnchor));
      const span=Math.max(seenSpan,grip.span);
      if(shift>maxShift||span>maxSpan)continue;
      walk(beatIndex+1,[...shapes,grip.shape],grip.anchor,shift,span);
    }
  };
  walk(startIndex,[],prefixStrokes.at(-1)?.anchor,0,0);
  return plans;
}

// Non-dominated choices: a plan is only dropped when another real plan keeps
// both costs and strictly improves at least one. Equal-cost plans using
// different strings survive side by side.
export function pareto(plans) {
  return plans.filter((plan,index)=>!plans.some((other,otherIndex)=>otherIndex!==index
    &&other.shift<=plan.shift&&other.span<=plan.span
    &&(other.shift<plan.shift||other.span<plan.span)));
}

// Recompute from a work order already in progress: the prefix keeps its real
// booked cost, the tightened limit / blocked string only binds what remains.
export function continuation(bench,overrides={}) {
  if(bench.seal)throw new RangeError('A sealed original is frozen; start a new work order.');
  const score=scores[bench.score];
  const prefix=bench.strokes;
  const maxSpan=overrides.maxSpan??score.hand;
  const maxShift=overrides.maxShift??score.shift;
  const blocked=overrides.blocked??[];
  if(prefix.length>=score.notes.length){
    return {
      prefixBeats:prefix.length,
      prefixCost:totals({strokes:prefix}),
      limits:{span:maxSpan,shift:maxShift},
      blocked,
      options:[],
      feasible:false,
      reason:'本工单各拍均已实拨，没有剩余拍可供重算；若要试排请另开工单。',
    };
  }
  const options=planOptions(bench.score,prefix,{maxSpan,maxShift,blocked});
  const choice=pareto(options);
  return {
    prefixBeats:prefix.length,
    prefixCost:totals({strokes:prefix}),
    limits:{span:maxSpan,shift:maxShift},
    blocked,
    options:choice,
    feasible:choice.length>0,
    reason:choice.length?null:'按当前前缀与新约束，后续无可行实拨，留待补（可放宽约束或解封真弦）。',
  };
}

export function shapeSignature(shape) {
  return shape.map(fret=>fret===null?'x':fret.toString(16)).join('');
}
