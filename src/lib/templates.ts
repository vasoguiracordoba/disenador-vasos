import {textLabels, type DesignDraft, type PieceStyle} from "./design";

function template(name:string,titleY:number,size:number,nameY:number,backY:number,font="Barlow Condensed") {
  return {name,titleY,size,nameY,backY,font};
}
export const templates=[
  template("Club clásico",105,86,423,225),
  template("Tribuna",67,83,413,206),
  template("Órbita",144,89,423,230,"Playfair Display"),
  template("Doble banda",166,78,412,223),
  template("Contrapunto",147,91,415,209),
  template("Encuentro",131,85,433,216,"Playfair Display"),
  template("Capitanía",156,80,430,226),
  template("Distrito",150,87,423,235),
  template("Arquería",149,84,428,220,"Playfair Display"),
  template("Velocidad",156,88,413,221),
  template("Academia",143,88,405,215,"Playfair Display"),
  template("Corriente",145,90,428,228),
  template("Ascenso",76,87,430,145),
  template("Olímpica",149,87,411,235),
  template("Insignia",170,83,428,232),
  template("Tricolor",100,94,425,219),
  template("Primera división",111,90,428,224),
  template("Vértice",144,89,419,233),
  template("Relieve",128,88,423,235),
  template("Grada",62,85,433,176),
  template("Díptico",128,92,428,233),
  template("Horizonte",107,88,429,210),
  template("Gala",137,91,423,229,"Playfair Display"),
];

export function applyTemplate(draft:DesignDraft, modelId:number):DesignDraft {
  const t=templates[modelId-1];
  const pieces:Record<string,PieceStyle>={...draft.pieces};
  for (const key of Object.keys(textLabels)) delete pieces[key];
  delete pieces["template-ornament"];
  if (!draft.edition) {
    for(const id of Object.keys(pieces)) if (/^(base|accent)-/.test(id)) delete pieces[id];
  }
  pieces.headline={font:t.font};
  pieces.slogan={font:"Barlow Condensed",scale:1.08,x:389,y:t.backY};
  pieces.studentName={font:t.font,scale:1.42,x:38,y:t.nameY};
  pieces.specialty={font:"Barlow Condensed",scale:.88,x:443,y:t.backY+55};
  return {...draft,modelId,edition:1,templateApplied:true,headlineX:40,headlineY:t.titleY,fontSize:t.size,pieces,
    details:draft.details.filter(d=>d.id!=="template-ornament")};
}
