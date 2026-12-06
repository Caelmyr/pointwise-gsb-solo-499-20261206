export const strings = Object.freeze([
  { name:'6 · E2', open:40 }, { name:'5 · A2', open:45 },
  { name:'4 · D3', open:50 }, { name:'3 · G3', open:55 },
  { name:'2 · B3', open:59 }, { name:'1 · E4', open:64 },
].map(Object.freeze));
export const fretLimit = 12;
export const scores = Object.freeze({
  demo: { name:'Single chord', notes:[[52,55,59]], hand:4, shift:0 },
  four: { name:'Four-chord part', notes:[[50,55,59],[52,56,59],[57,61,64],[52,55,60]], hand:3, shift:8 },
});
export const heads = Object.freeze({
  bass: { name:'Bass clip', serial:'BC-612', lip:[2,2,0,0,0,0] },
  treble: { name:'Treble clip', serial:'TC-218', lip:[0,0,0,0,2,2] },
  covered: { name:'Covered bass clip', serial:'BC-640', lip:[2,2,0,0,0,null] },
});

export function stoppedNote(string, fret) {
  if (!strings[string] || !Number.isInteger(fret) || fret < 0 || fret > fretLimit) {
    throw new RangeError('Choose a true fret on a native string.');
  }
  return strings[string].open + fret;
}

export function verifyShape(shape) {
  if (!Array.isArray(shape) || shape.length !== strings.length) throw new RangeError('Use exactly six marked string positions.');
  for (const [string,fret] of shape.entries()) if (fret !== null) stoppedNote(string,fret);
  return shape;
}

export function observations(shape) {
  verifyShape(shape);
  const measured=shape.flatMap((fret,string)=>fret===null?[]:[{string,fret,pitch:stoppedNote(string,fret)}]);
  if (measured.length !== 3) throw new RangeError('Sound exactly three independent actual strings.');
  const fingers=measured.filter(row=>row.fret>0).map(row=>row.fret);
  if (!fingers.length) throw new RangeError('This part calls for at least one true left-hand stop.');
  const anchor=Math.min(...fingers);
  return { measured, notes:measured.map(row=>row.pitch).sort((a,b)=>a-b), anchor, span:Math.max(...fingers)-anchor };
}
