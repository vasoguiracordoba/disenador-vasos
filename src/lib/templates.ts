import {createDefaultDraft, designPalette, textLabels, type DesignDraft, type PieceStyle} from "./design";

export const templateEdition = 4;

function template(
  name: string, titleY: number, size: number, nameY: number, backY: number,
  caption: string, font = "Barlow Condensed", align: PieceStyle["align"] = "center",
) {
  return {name, titleY, size, nameY, backY, caption, font, align};
}

export const templates = [
  template("Club clásico",63,82,396,331,"CLUB DE EGRESADOS"),
  template("Tribuna",85,82,448,345,"VAMOS CON TODO", "Barlow Condensed", "left"),
  template("Órbita",121,79,350,214,"OTRA VUELTA AL SOL","Playfair Display"),
  template("Cartel",98,88,410,325,"EDICIÓN ESPECIAL","Barlow Condensed","right"),
  template("Marea",83,86,415,245,"NOS LLEVA LA MAREA","Playfair Display"),
  template("Destello",158,94,423,231,"BRILLAMOS JUNTOS"),
  template("Pista",156,92,409,257,"VUELTA FINAL","Barlow Condensed","right"),
  template("Pórtico",175,83,422,243,"ESTE ES NUESTRO AÑO","Playfair Display"),
  template("Burbujas",105,84,442,175,"A NUESTRA MANERA","Barlow Condensed","left"),
  template("Ruta",122,82,465,155,"SEGUIMOS ADELANTE","Barlow Condensed","right"),
  template("Academia",147,82,372,230,"GENERACIÓN","Playfair Display"),
  template("Cometa",115,86,375,275,"DEJAMOS HUELLA","Barlow Condensed","right"),
  template("Cumbre",70,88,465,269,"HASTA LO MÁS ALTO"),
  template("Órbita doble",86,88,365,169,"EN LA MISMA ÓRBITA","Playfair Display"),
  template("Insignia",135,94,408,245,"NUESTRO EQUIPO"),
  template("Tricolor",37,84,409,388,"NUESTROS COLORES"),
  template("Primera división",123,98,394,213,"PRIMERA DIVISIÓN"),
  template("Diamante",109,86,435,184,"VAMOS A BRILLAR","Playfair Display"),
  template("Tinta",140,89,399,241,"HISTORIA EN TINTA","Courier Prime"),
  template("Grada",95,88,460,177,"LA ÚLTIMA VUELTA","Barlow Condensed","left"),
  template("Díptico",129,84,361,190,"DOS CARAS, UN CURSO","Courier Prime","left"),
  template("Horizonte",100,82,410,410,"UN NUEVO HORIZONTE","Playfair Display"),
  template("Gala",160,86,409,252,"NOCHE DE EGRESADOS","Playfair Display"),
];

export function applyTemplate(draft: DesignDraft, modelId: number): DesignDraft {
  const template = templates[modelId - 1];
  const pieces = Object.fromEntries(Object.entries(draft.pieces).filter(([id]) =>
    !Object.hasOwn(textLabels, id) && !id.startsWith("slogan:template-") &&
    !/^(base|accent)-/.test(id) && id !== "template-ornament"));
  const headlineX = template.align === "left" ? 17 : template.align === "right" ? 57 : 37;
  pieces.headline = {font: template.font};
  pieces.studentName = {font: template.font, scale: 1.2, x: 60, y: template.nameY};
  pieces.slogan = {font:"Barlow Condensed", scale:1.03, x:396, y:template.backY};
  pieces.specialty = {font:template.font, scale:.722, x:453, y:template.backY + 68};
  pieces["slogan:template-caption"] = {
    text:template.caption, font:template.font, scale:.72, x:439, y:template.backY - 45,
  };
  const initialTemplate = draft.initialTemplate ?? {
    modelId: draft.templateApplied ? draft.modelId : modelId,
    colors: designPalette(draft), paletteLinks: draft.paletteLinks,
  };
  return {...draft, modelId, initialTemplate, edition:templateEdition, templateApplied:true, headlineX, headlineY:template.titleY,
    fontSize:template.size, pieces, details:draft.details.filter(detail => detail.id !== "template-ornament")};
}

export function restoreInitialDesign(draft: DesignDraft): DesignDraft {
  const fresh = createDefaultDraft();
  const promoYear = draft.promoYear || fresh.promoYear;
  const base = {...fresh, promoYear, headline: `PROMO ${promoYear}`, names: draft.names,
    customerName: draft.customerName, customerPhone: draft.customerPhone};
  const initial = draft.initialTemplate;
  if (!initial) return draft.templateApplied ? applyTemplate(base, draft.modelId) : base;
  const [cupColor, secondaryColor, printColor, extraColor, ...additionalColors] = initial.colors;
  return applyTemplate({...base, initialTemplate: initial, cupColor, secondaryColor, printColor,
    extraColor, additionalColors, paletteLinks: initial.paletteLinks}, initial.modelId);
}
