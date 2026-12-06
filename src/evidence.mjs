export const sampleRate=8000;
export const beatSamples=2400;

export function sourceCsv(bench) {
  const rows=bench.strokes.flatMap(stroke=>stroke.measured.map(n=>[bench.session,stroke.beat,n.string+1,n.fret,n.pitch,stroke.anchor,stroke.span]));
  return ['session,beat,string_low_to_high,fret,note,hand_position,hand_span',...rows.map(row=>row.join(','))].join('\n')+'\n';
}

export function receiverCsv(clip) {
  const rows=clip.takes.flatMap(take=>take.notes.map(n=>[clip.seal,clip.serial,take.beat,n.string+1,n.fret,n.source,n.stop,n.actualFret,n.pitch]));
  return ['seal,serial,beat,string_low_to_high,source_fret,source_note,clip_stop,effective_fret,heard_note',...rows.map(row=>row.join(','))].join('\n')+'\n';
}

export function paintRoll(canvas,strokes) {
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#091f25';ctx.fillRect(0,0,canvas.width,canvas.height);
  for (let t=0;t<4;t++) for (let n=40;n<=70;n++) {
    ctx.fillStyle=strokes[t]?.notes.includes(n)?'#e7ba63':'#1b3a40';
    ctx.fillRect(12+48*t,4+3*(70-n),43,2);
  }
}

export function wav(beats) {
  const size=beats.length*beatSamples;
  const buffer=new ArrayBuffer(44+2*size), view=new DataView(buffer);
  const marker=(offset,value)=>[...value].forEach((char,i)=>view.setUint8(offset+i,char.charCodeAt(0)));
  marker(0,'RIFF');view.setUint32(4,36+size*2,true);marker(8,'WAVE');marker(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);marker(36,'data');view.setUint32(40,size*2,true);
  beats.forEach((beat,i)=>{
    const hz=beat.filter(n=>n!==null).map(note=>440*2**((note-69)/12));
    for(let sample=0;sample<beatSamples;sample++) {
      const gain=Math.min(sample/40,1)*Math.exp(-3*sample/beatSamples);
      const tone=hz.reduce((sum,frequency)=>sum+Math.sin(2*Math.PI*frequency*sample/sampleRate),0);
      view.setInt16(44+2*(i*beatSamples+sample),Math.round(gain*tone*5500),true);
    }
  });
  return buffer;
}
