"use client";

import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { Text as MeasureText } from "konva/lib/shapes/Text";
import type Konva from "konva";
import { Group, Image as KonvaImage, Layer, Line, Path, Rect, Stage, Text, TextPath, Transformer } from "react-konva";
import { detailArt } from "@/lib/detail-catalog";
import { emojiArtworkUrl } from "@/lib/emoji-artwork";
import { modelVector } from "@/lib/model-vectors";
import { drawCupFace, foldMargin, outerHeight, radius, sideMargin } from "@/lib/print-layout";
import { imageSizeOnCanvas } from "@/lib/image-processing/types";
import { additionalFonts } from "./designer-fonts";
import { artworkInk, orderedPieces, textKey, type PieceStyle, type DesignDetail, type DesignDraft } from "@/lib/design";

type CanvasProps = {
  images: Record<string, string>;
  geometryRef: RefObject<((patch: PieceStyle) => PieceStyle) | null>;
  inspectorRef: RefObject<HTMLElement | null>;
  draft: DesignDraft;
  logoUrl: string | null;
  selected: string | null;
  onPieceFinish: (id: string, patch: PieceStyle) => void;
  onSelectDetail: (id: string | null) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  onPreviewChange: (canvas: HTMLCanvasElement) => void;
};

type Shadow = { shadowColor?: string; shadowEnabled: boolean; shadowOpacity: number; shadowBlur?: number; shadowOffsetX?: number; shadowOffsetY?: number };
type InkEffects = Shadow & {stroke?:string;strokeWidth:number;fillAfterStrokeEnabled:boolean};

function OutlinedStroke({geometry,color,thickness,effects,scale=1,join="round"}:{
  geometry:{data:string}|{points:number[]};color:string;thickness:number;effects:InkEffects;scale?:number;join?:"round"|"miter";
}) {
  const hasBorder=!!effects.stroke&&effects.strokeWidth>0;
  const renderStroke=(stroke:string,strokeWidth:number,shadowEnabled:boolean)=>{
    const props={...effects,stroke,strokeWidth,shadowEnabled,scaleX:scale,scaleY:scale,lineCap:join==="miter"?"butt" as const:"round" as const,lineJoin:join};
    return "data" in geometry ? <Path {...props} data={geometry.data}/> : <Line {...props} points={geometry.points}/>;
  };
  return <>
    {hasBorder&&renderStroke(effects.stroke!,thickness+2*effects.strokeWidth,effects.shadowEnabled)}
    {renderStroke(color,thickness,!hasBorder&&effects.shadowEnabled)}
  </>;
}

function UploadedImage({ src, shadow, size = imageSizeOnCanvas, fallback }: { src: string; shadow: Shadow; size?:number; fallback?:React.ReactNode }) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failedSource, setFailedSource] = useState<string>();
  useEffect(() => {
    const nextImage = new window.Image();
    nextImage.onload = () => setImage(nextImage);
    nextImage.onerror = () => setFailedSource(src);
    nextImage.src = src;
    return () => { nextImage.onload = null; nextImage.onerror = null; };
  }, [src]);
  if(failedSource===src) return fallback ?? null;
  return image ? <KonvaImage {...shadow} image={image} width={size * image.width / Math.max(image.width, image.height)} height={size * image.height / Math.max(image.width, image.height)} /> : null;
}

function FlatEmojiFallback({detail,shadow}:{detail:DesignDetail;shadow:Shadow}) {
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true;
    void document.fonts.load('16px "Noto Emoji"',detail.symbol).then(()=>{if(active)setReady(true);},()=>{if(active)setReady(true);});
    return ()=>{active=false;};
  },[detail.symbol]);
  return ready ? <Text {...shadow} text={detail.symbol} fill={detail.color} fontSize={detail.size} fontFamily="Noto Emoji, sans-serif"/> : null;
}

function CurvedText({ content, width, size, font, bold, curve, align, fill, effects }: {
  content: string; width: number; size: number; font: string; bold: boolean; curve: number;
  align: "left" | "center" | "right"; fill: string; effects: Shadow;
}) {
  const lines = useMemo(() => {
    const measure = new MeasureText({ text: content, width, fontFamily: font, fontSize: size, fontStyle: bold ? "bold" : "normal" });
    const result = measure.textArr.map(line => line.text);
    measure.destroy();
    return result;
  }, [content, width, font, size, bold]);
  return lines.map((line, i) => <TextPath key={i} {...effects} text={line} y={i * size} align={align} fill={fill}
    fontSize={size} fontFamily={font} fontStyle={bold ? "bold" : "normal"}
    data={`M 0 ${size / 2} Q ${width / 2} ${size / 2 - curve * 2} ${width} ${size / 2}`} />);
}

function DetailNode({ detail, thickness = 12, effects }: { detail: DesignDetail; thickness?: number; effects: InkEffects }) {
  if(detail.symbol.startsWith("flag:"))return <UploadedImage src={"/flags/"+detail.symbol.slice(5)} shadow={effects} size={detail.size*1.4}/>;
  if(detail.kind==="emoji")return <UploadedImage src={emojiArtworkUrl(detail.symbol)} shadow={effects} size={detail.size}
    fallback={<FlatEmojiFallback detail={detail} shadow={effects}/>}/>;
  const art=detailArt(detail.kind,detail.symbol);
  if(art) {
    const line=detail.kind==="line";
    const scale=detail.size/(line?130:80);
    if(!art.filled)return <OutlinedStroke geometry={{data:art.path}} scale={scale} color={detail.color} thickness={thickness} effects={effects}/>;
    return <Path {...effects} data={art.path} scaleX={scale} scaleY={line?scale*thickness/12:scale}
      fill={detail.color} lineJoin="round"/>;
  }
  if (detail.kind === "line") {
    const half = detail.size / 2;
    const points = detail.symbol === "v" ? [-half, -20, 0, 25, half, -20] : detail.symbol === "w" ? [-half, -20, -half / 3, 25, half / 3, -20, half, 25] : detail.symbol === "wave" ? [-half, 0, -half / 2, -20, 0, 0, half / 2, 20, half, 0] : [-half, 0, half, 0];
    return <OutlinedStroke geometry={{points}} color={detail.color} thickness={thickness} effects={effects}/>;
  }
  return <Text {...effects} text={detail.symbol} fill={detail.color} fontSize={detail.size} fontFamily="Arial" fontStyle={detail.kind === "laurel" ? "bold" : "normal"} />;
}

type ArtworkProps = Pick<CanvasProps, "draft" | "images" | "logoUrl">;
function useCanvasFont(font:string|undefined){
  const [loaded,setLoaded]=useState<string>();
  const load=font!==undefined&&additionalFonts.has(font);
  useEffect(()=>{
    if(!load)return;
    let active=true;
    const weights=[400,700];
    void Promise.allSettled(weights.map(weight=>document.fonts.load(weight+' 16px "'+font+'"'))).then(()=>{
      if(active)setLoaded(font);
    });
    return ()=>{active=false;};
  },[font,load]);
  return load&&loaded!==font?undefined:font;
}

function ArtworkPiece({ id, draft, images, logoUrl, childrenProps }: ArtworkProps & { id: string; childrenProps?: React.ComponentProps<typeof Group> }) {
  const style = draft.pieces[id] ?? {};
  const font=useCanvasFont(style.font);
  if (style.hidden) return null;
  const vector = modelVector(id, draft.modelId, draft.additionalColors.length, draft.edition);
  const colorSlot = style.paletteIndex ?? vector?.slot ?? 2;
  const vectorColor = style.color ?? artworkInk(draft, colorSlot);
  const key = textKey(id);
  const detail = draft.details.find(d => d.id === id);
  const layout = {
    headline: [draft.headlineX, draft.headlineY, 280, draft.fontSize],
    slogan: [draft.sloganX, draft.sloganY, 280, 25], studentName: [80, 435, 200, 24], specialty: [430, 435, 220, 23],
  };
  const [x, y, width, size] = key ? layout[key] : [vector?.x ?? detail?.x ?? 510, vector?.y ?? detail?.y ?? 75, 130, 130];
  const content = key ? style.text ?? draft[key] : "";
  const lockup = draft.edition && key === "headline" && !style.vertical && !style.curve
    ? /^(PROMO)\s+(\d{2,4})$/i.exec(content.trim()) : null;
  const titleFont = font ?? "Barlow Condensed";
  const displayed = style.vertical ? Array.from(content).join("\n") : content;
  const effects = {
    stroke: style.border, strokeWidth: style.borderWidth ?? 0, fillAfterStrokeEnabled: true,
    shadowColor: style.shadow, shadowEnabled: !!style.shadow, shadowOpacity: (style.shadowOpacity ?? 65) / 100, shadowBlur: style.shadowBlur, shadowOffsetX: style.shadowOffset, shadowOffsetY: style.shadowY ?? style.shadowOffset
  };
  return <Group id={id} x={style.x ?? x} y={style.y ?? y} rotation={style.rotation ?? detail?.rotation ?? 0}
    scaleX={style.scale ?? 1} scaleY={style.scale ?? 1} {...childrenProps}>
    {lockup ? <>
      <Text {...effects} width={width} text={lockup[1]} align={style.align ?? "center"}
        stroke={style.border ?? draft.cupColor} strokeWidth={style.borderWidth ?? 1.8}
        fontFamily={titleFont} fontStyle="bold" fontSize={size * .61} height={size * .7} ellipsis
        fill={vectorColor} />
      <Text {...effects} y={size * .7} width={width} text={lockup[2]} align={style.align ?? "center"}
        fontFamily={titleFont} fontStyle="bold" fontSize={size * 1.3} height={size * 1.3}
        stroke={style.border ?? draft.cupColor} strokeWidth={style.borderWidth ?? 1.8} fill={vectorColor} />
    </> : key && style.curve && !style.vertical ? <CurvedText effects={effects} content={content} width={width} size={size} curve={style.curve}
      align={style.align ?? "center"} fill={vectorColor}
      font={font ?? (key === "headline" ? "Impact, Arial Black" : "Arial")} bold={key !== "headline"} />
      : key ? <Text {...effects} width={width} text={displayed} align={style.align ?? "center"} fill={vectorColor}
        fontSize={size} fontFamily={font ?? (key === "headline" ? "Impact, Arial Black" : "Arial")} fontStyle={key === "headline" ? "normal" : "bold"} />
        : style.vectorPath ? <Path {...effects} data={style.vectorPath} fill={vectorColor} />
          : vector?.kind === "path" ? <Path {...effects} data={vector.data} fill={vectorColor} />
          : vector?.kind === "rect" ? <Rect {...effects} width={vector.width} height={vector.height} fill={vectorColor} />
            : vector?.kind === "line" ? <OutlinedStroke geometry={{points:vector.points}} color={vectorColor}
                thickness={style.thickness ?? vector.thickness} effects={effects} join="miter"/>
              : vector ? <Line {...effects} points={vector.points} closed fill={vectorColor} lineJoin="miter"/>
                : detail ? <DetailNode effects={effects} thickness={style.thickness} detail={{ ...detail, color: style.color ?? detail.color }} /> : logoUrl && images[style.asset ?? "logo"] && <UploadedImage src={images[style.asset ?? 'logo']} shadow={effects} />}
  </Group>;
}

export function TemplatePreview({ draft, images, logoUrl }: ArtworkProps) {
  const artwork = useRef<Konva.Layer>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const width = 144;
  const height = Math.round(width * outerHeight / (2 * radius));
  useEffect(() => {
    const layer = artwork.current!;
    const faces = [front.current!, back.current!];
    const redraw = () => {
      const source = layer.getNativeCanvasElement();
      faces.forEach((canvas, face) => {
        const context = canvas.getContext("2d");
        if (context) drawCupFace(source, context, face, width, height);
      });
    };
    layer.on("draw.thumbnail", redraw);
    redraw();
    return () => { layer.off("draw.thumbnail", redraw); };
  }, [width, height]);

  return <span className="template-art" aria-hidden="true">
    <span className="template-face"><span className="template-cup"><canvas ref={front} width={width} height={height} /></span><span>Frente</span></span>
    <span className="template-face"><span className="template-cup"><canvas ref={back} width={width} height={height} /></span><span>Dorso</span></span>
    <span hidden><Stage width={360} height={280} scaleX={.5} scaleY={.5} listening={false}>
      <Layer ref={artwork} listening={false}><Rect width={720} height={560} fill={draft.cupColor} />
        {orderedPieces(draft, !!logoUrl).map(id => <ArtworkPiece key={id} id={id} draft={draft} images={images} logoUrl={logoUrl} />)}
      </Layer>
    </Stage></span>
  </span>;
}

export function DesignCanvas({ draft, logoUrl, selected, inspectorRef, geometryRef, images, onPieceFinish, onSelectDetail, onInteractionStart, onInteractionEnd, onPreviewChange }: CanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
  const artworkRef = useRef<Konva.Layer>(null);
  const [canvasWidth, setCanvasWidth] = useState(720);
  useEffect(() => {
    if (!wrapRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setCanvasWidth(entry.contentRect.width);
    });
    observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, []);
  const anchor = useRef<{ id: string | null; box: { x: number; y: number; width: number; height: number } } | null>(null);
  const transformer = useRef<Konva.Transformer>(null);
  useEffect(() => {
    const layer = artworkRef.current;
    const panel = inspectorRef.current;
    const wrap = wrapRef.current;
    const editor = panel?.closest(".editor-stage");
    if (!panel || panel.dataset.open !== 'true') anchor.current = null;
    if (!panel || !layer || !wrap || !(editor instanceof HTMLElement)) return;
    const position = () => {
      if (panel.dataset.open === "true" && getComputedStyle(panel).position === "fixed") {
        panel.style.removeProperty("left");
        panel.style.removeProperty("top");
        panel.style.removeProperty("max-height");
        return;
      }
      const node = layer.getChildren().find(child => child.id() === selected);
      if (!node) return;
      const liveBox = node.getClientRect({ relativeTo: layer });
      if (panel.dataset.open === 'true' && anchor.current?.id !== selected) anchor.current = { id: selected, box: liveBox };
      const logical = anchor.current?.box ?? liveBox;
      const factor = wrap.clientWidth / 720;
      const box = { x: logical.x * factor, y: logical.y * factor, width: logical.width * factor, height: logical.height * factor };
      const canvas = wrap.getBoundingClientRect();
      const bounds = editor.getBoundingClientRect();
      const actions = editor.querySelector(".piece-actions");
      const area = {
        left: bounds.left, top: bounds.top, width: bounds.width,
        height: actions ? Math.min(bounds.height, actions.getBoundingClientRect().top - bounds.top) : bounds.height
      };
      if (panel.dataset.pinned && panel.dataset.open === "true") {
        panel.style.left = Math.max(0, Math.min(panel.offsetLeft, area.width - panel.offsetWidth)) + "px";
        panel.style.top = Math.max(0, Math.min(panel.offsetTop, area.height - panel.offsetHeight)) + "px";
        return;
      }
      const left = canvas.left - area.left + box.x;
      const top = canvas.top - area.top + box.y;
      const gap = 10;
      const right = left + box.width + gap;
      const before = left - panel.offsetWidth - gap;
      const fitsRight = right + panel.offsetWidth <= area.width - gap;
      const fitsLeft = before >= gap;
      const below = top + box.height + gap;
      const spaceBelow = area.height - below - gap;
      const spaceAbove = top - 2 * gap;
      let x = fitsRight ? right : before;
      let y = top;
      panel.style.maxHeight = (area.height - 2 * gap) + "px";
      if (!fitsRight && !fitsLeft) {
        x = left;
        const useBelow = spaceBelow >= spaceAbove;
        panel.style.maxHeight = Math.max(90, useBelow ? spaceBelow : spaceAbove) + "px";
        y = useBelow ? below : top - panel.offsetHeight - gap;
      }
      panel.style.left = Math.max(gap, Math.min(x, area.width - panel.offsetWidth - gap)) + "px";
      panel.style.top = Math.max(gap, Math.min(y, area.height - panel.offsetHeight - gap)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(editor);
    observer.observe(panel);
    layer.on("draw.inspector", position);
    editor.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      layer.off("draw.inspector", position);
      editor.removeEventListener("scroll", position, true);
    };
  });
  useEffect(() => {
    const node = artworkRef.current?.getChildren().find(child => child.id() === selected);
    if (transformer.current?.nodes()[0] !== node) transformer.current?.nodes(node ? [node] : []);
    geometryRef.current = node ? patch => {
      if (patch.scale === undefined && patch.rotation === undefined) return patch;
      const bounds = node.getClientRect({ skipTransform: true, skipShadow: true });
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const previous = node.getTransform().point(center);
      const angle = (patch.rotation ?? node.rotation()) * Math.PI / 180;
      const size = patch.scale ?? node.scaleX();
      return {
        ...patch, x: previous.x - size * (center.x * Math.cos(angle) - center.y * Math.sin(angle)),
        y: previous.y - size * (center.x * Math.sin(angle) + center.y * Math.cos(angle))
      };
    } : null;
    transformer.current?.forceUpdate();
  }, [selected, draft, logoUrl, canvasWidth, geometryRef]);
  const ids = orderedPieces(draft, !!logoUrl).filter(id => !id.startsWith("logo") || images[draft.pieces[id]?.asset ?? "logo"]);
  const scale = canvasWidth / 720;
  useEffect(() => {
    const layer = artworkRef.current;
    if (!layer) return;
    const publish = () => onPreviewChange(layer.getNativeCanvasElement());
    layer.on("draw.preview", publish);
    layer.draw();
    return () => { layer.off("draw.preview", publish); };
  }, [onPreviewChange]);
  return (
    <div className="konva-wrap" ref={wrapRef} style={{ cursor: hover ? "pointer" : undefined }} aria-label="Lienzo editable de 27 por 21 centímetros">
      <Stage width={canvasWidth} height={560 * scale} scaleX={scale} scaleY={scale} onMouseDown={(event) => { if (event.target === event.target.getStage()) onSelectDetail(null); }}>
        <Layer ref={artworkRef}>
          <Group onClick={() => onSelectDetail(null)} onTap={() => onSelectDetail(null)}><Rect width={720} height={560} fill={draft.cupColor} />
          </Group>
          {ids.map(id => {
            return <ArtworkPiece key={id} id={id} draft={draft} images={images} logoUrl={logoUrl} childrenProps={{
              draggable: true,
              onMouseEnter: e => setHover({ id, ...e.currentTarget.getClientRect({ relativeTo: artworkRef.current! }) }),
              onMouseLeave: () => setHover(null),
              onClick: () => onSelectDetail(id), onTap: () => onSelectDetail(id),
              onDragStart: () => { onSelectDetail(id); onInteractionStart(); },
              onDragEnd: e => { onPieceFinish(id, { x: e.target.x(), y: e.target.y() }); onInteractionEnd(); },
              onTransformStart: onInteractionStart,
              onTransformEnd: e => { const node = e.target; onPieceFinish(id, { x: node.x(), y: node.y(), scale: Math.min(6, Math.max(.1, node.scaleX())), rotation: node.rotation() }); onInteractionEnd(); }
            }} />;
          })}
        </Layer>
        <Layer listening={false}>
          {hover && hover.id !== selected && <Rect x={hover.x} y={hover.y} width={hover.width} height={hover.height}
            stroke="#71b5ff" strokeWidth={2} strokeScaleEnabled={false} dash={[5, 3]} fill="rgba(75,150,255,.1)" />}
          {[0, 720 * (1 - sideMargin)].map(x =>
            <Rect key={x} x={x} width={720 * sideMargin} height={560} fill="rgba(103,110,121,.65)" />)}
          {[sideMargin, 1 - sideMargin].map(x =>
            <Line key={x} points={[720 * x, 0, 720 * x, 560]} stroke="rgba(255,255,255,.65)" dash={[10, 7]} strokeWidth={2} />)}
          {[foldMargin, 1 - foldMargin].map(y =>
            <Line key={y} points={[720 * sideMargin, 560 * y, 720 * (1 - sideMargin), 560 * y]} stroke="rgba(255,255,255,.65)" dash={[10, 7]} strokeWidth={2} />)}
          <Line points={[360, 0, 360, 560]} stroke="rgba(255,255,255,.3)" dash={[5, 7]} />
        </Layer>
        <Layer><Transformer ref={transformer} enabledAnchors={["top-left", "top-right", "bottom-left", "bottom-right"]}
          flipEnabled={false} anchorSize={9} borderDash={[4, 3]}
          boundBoxFunc={(oldBox, newBox) => {
            const node = transformer.current?.nodes()[0];
            const factor = node && oldBox.width ? node.scaleX() * newBox.width / oldBox.width : 1;
            return factor < .1 || factor > 6 ? oldBox : newBox;
          }} /></Layer>
      </Stage>
    </div>
  );
}
