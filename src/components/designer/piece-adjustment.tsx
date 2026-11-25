import {useState} from "react";

type Props = {
  label:string; value:number; min:number; max:number; initial:number; unit?:string;
  change:(value:number)=>void; start:()=>void; end:()=>void;
};

export function PieceAdjustment({label,value,min,max,initial,unit,change,start,end}:Props) {
  const [entry,setEntry] = useState<string | null>(null);
  function apply(next:number) {
    if (Number.isFinite(next)) change(Math.min(max,Math.max(min,next)));
  }
  return <fieldset className="piece-adjustment"><legend>{label}</legend>
    <label><input aria-label={label} type="number" min={min} max={max} value={entry ?? Math.round(value)}
      onFocus={()=>setEntry(String(Math.round(value)))} onChange={e=>setEntry(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter") e.currentTarget.blur();}}
      onBlur={()=>{if(entry?.trim()) apply(Number(entry));setEntry(null);}}/>{unit}</label>
    <div><button aria-label={`Reducir ${label}`} onClick={()=>apply(value-1)}>−</button>
      <input aria-label={`Ajustar ${label}`} type="range" min={min} max={max} value={value}
        onPointerDown={start} onPointerUp={end} onPointerCancel={end}
        onChange={e=>apply(Number(e.target.value))}/>
      <button aria-label={`Aumentar ${label}`} onClick={()=>apply(value+1)}>+</button></div>
    <button onClick={()=>apply(initial)}>Restablecer {label.toLowerCase()}</button>
  </fieldset>;
}
