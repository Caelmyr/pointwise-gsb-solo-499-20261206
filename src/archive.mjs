import {fresh,record} from './bench.mjs';
import {fit,hear,probe} from './receiver.mjs';

export function encode(bench,clip,receipts=[]) {
  return JSON.stringify({format:'fret-relay-v1',score:bench.score,session:bench.session,events:bench.events,clip,receipts},null,2)+'\n';
}

function reconcile(raw,bench,full=false) {
  if (!raw || typeof raw!=='object' || !Array.isArray(raw.probes) || !Array.isArray(raw.takes)) throw new Error('Unreadable original clip record.');
  let actual=fit(bench,raw.clip);
  for (const _ of raw.probes) actual=probe(actual);
  for (const _ of raw.takes) actual=hear(bench,actual);
  // Half archives (first beat re-played only) round-trip as their true prefix;
  // a retained full receipt must still cover every printed beat.
  if (JSON.stringify(actual)!==JSON.stringify(raw) || (full && actual.takes.length!==bench.strokes.length)) {
    throw new Error('Saved source, clip marks or performed beats disagree with the original.');
  }
  return actual;
}

export function decode(text) {
  const data=JSON.parse(text);
  if (data?.format!=='fret-relay-v1' || !Array.isArray(data.events) || data.events.length>400 || !Array.isArray(data.receipts) || data.receipts.length>6) {
    throw new Error('Choose an original Fret Relay run.');
  }
  const bench=data.events.reduce((state,event)=>record(state,event),fresh(data.score,data.session));
  const clip=data.clip===null?null:reconcile(data.clip,bench);
  const receipts=data.receipts.map(raw=>reconcile(raw,bench,true));
  return {bench,clip,receipts};
}
