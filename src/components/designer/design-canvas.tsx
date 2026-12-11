"use client";

import { type RefObject, createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Text as MeasureText } from "konva/lib/shapes/Text";
import type Konva from "konva";
import { Group, Image as KonvaImage, Layer, Line, Path, Rect, Shape, Stage, Text, TextPath, Transformer } from "react-konva";
import { detailArt, detailImageUrl } from "@/lib/detail-catalog";
import { modelVector } from "@/lib/model-vectors";
import { artworkFontStack } from "@/lib/artwork-fonts";
import { catalogEdition, catalogText } from "@/lib/egresados-catalog";
import { drawCupFace, foldMargin, outerHeight, printStrip, radius, sideMargin } from "@/lib/print-layout";
import { imageSizeOnCanvas } from "@/lib/image-processing/types";
import { isCanvasFontReady, localCanvasFont, loadCanvasFont, needsExtendedFont } from "./designer-fonts";
import { accentClearance, drawVarsityAccents, varsityLine } from "./varsity-lettering";
import { artworkInk, defaultPieceFont, maxPieceScale, minPieceScale, orderedPieces, textKey, type PieceStyle, type DesignDetail, type DesignDraft } from "@/lib/design";
import { type NameDetail } from "@/lib/name-details";
import { productionPixels } from "@/lib/production-layout";

const PrintImages = createContext<ReadonlyMap<string, HTMLImageElement> | null>(null);
const graphemeSegmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;

function graphemes(text: string) {
  return graphemeSegmenter ? Array.from(graphemeSegmenter.segment(text), segment => segment.segment) : Array.from(text);
}

const resizeAnchors = ["top-left", "top-center", "top-right", "middle-left", "middle-right",
  "bottom-left", "bottom-center", "bottom-right"];
const clampScale = (value:number) => Math.min(maxPieceScale, Math.max(minPieceScale, value));

type CanvasProps = {
  images: Record<string, string>;
  geometryRef: RefObject<((patch: PieceStyle) => PieceStyle) | null>;
  drawForSaveRef?: RefObject<((minimumWidth?: number) => HTMLCanvasElement | null) | null>;
  inspectorRef: RefObject<HTMLElement | null>;
  inspectorOpen: boolean;
  inspectorVisible: boolean;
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

function UploadedImage({ src, shadow, size = imageSizeOnCanvas, fallback, alphaHit }: {
  src: string; shadow: Shadow; size?: number; fallback?: React.ReactNode; alphaHit?: boolean;
}) {
  const nodeRef = useRef<Konva.Image>(null);
  const preloaded = useContext(PrintImages)?.get(src);
  const [loaded, setLoaded] = useState<{ src: string; image: HTMLImageElement | ImageBitmap }>();
  const [failedSource, setFailedSource] = useState<string>();
  useEffect(() => {
    if (preloaded) return;
    let active = true;
    let bitmap: ImageBitmap | undefined;
    const original = new window.Image();
    original.decoding = "async";
    original.onload = async () => {
      await original.decode().catch(() => {});
      if (!active) return;
      const limit = 1440;
      const longest = Math.max(original.naturalWidth, original.naturalHeight);
      if (longest > limit && typeof createImageBitmap === "function") {
        // Render a bounded copy. The full image stays available in the draft and image editor.
        bitmap = await createImageBitmap(original, {
          resizeWidth: Math.max(1, Math.round(original.naturalWidth*limit/longest)),
          resizeHeight: Math.max(1, Math.round(original.naturalHeight*limit/longest)),
          resizeQuality: "high",
        }).catch(() => undefined);
      }
      if (active) setLoaded({ src, image: bitmap ?? original });
      else bitmap?.close();
    };
    original.onerror = () => { if (active) setFailedSource(src); };
    original.src = src;
    return () => {
      active = false;
      original.onload = original.onerror = null;
      bitmap?.close();
    };
  }, [src, preloaded]);
  const image = preloaded ?? (loaded?.src === src ? loaded.image : undefined);
  const { shadowEnabled } = shadow;
  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node || !image || !alphaHit || failedSource === src || shadowEnabled) return;
    node.cache({ pixelRatio: 2 });
    node.drawHitFromCache(12);
    node.getLayer()?.batchDraw();
    return () => { node.clearCache(); };
  }, [image, alphaHit, size, src, failedSource, shadowEnabled]);
  if(failedSource===src) return fallback ?? null;
  return image ? <KonvaImage ref={nodeRef} {...shadow} image={image} width={size * image.width / Math.max(image.width, image.height)} height={size * image.height / Math.max(image.width, image.height)} /> : null;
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

function ArtworkText({ content, width, size, font, bold, curve, align, fill, effects }: {
  content: string; width: number; size: number; font: string; bold: boolean; curve?: number;
  align: "left" | "center" | "right"; fill: string; effects: InkEffects;
}) {
  const fontStyle = bold ? "bold" : "normal";
  const composed = useMemo(() => {
    const lines = content.split(/\r?\n/).map(line => ({ line, varsity: varsityLine(font, line) }));
    return lines.some(({ varsity }) => varsity) ? lines : undefined;
  }, [content, font]);
  const fittedWidth = useMemo(() => {
    const text = composed?.map(({ line, varsity }) => varsity?.text ?? line).join("\n") ?? content;
    const measure = new MeasureText({ text, fontFamily: font, fontSize: size, fontStyle });
    const result = Math.max(width, Math.ceil(measure.width()) + 1);
    measure.destroy();
    return result;
  }, [composed, content, width, font, size, fontStyle]);
  // Grow the text without moving its left edge, center or right edge, according to alignment.
  const x = (width - fittedWidth) * (align === "center" ? .5 : align === "right" ? 1 : 0);
  if (composed) {
    const rise = curve ?? 0;
    const top = size * accentClearance + Math.max(0, rise);
    const height = composed.length * size + top + Math.max(0, -rise);
    return <Shape {...effects} x={x} y={-top} width={fittedWidth} height={height} fill={fill}
      hitFunc={(context, shape) => {
        context.beginPath();
        context.rect(0, 0, fittedWidth, height);
        context.fillStrokeShape(shape);
      }}
      sceneFunc={context => {
        context.setAttr("font", `${fontStyle} ${size}px ${font}`);
        context.setAttr("textAlign", "left");
        context.setAttr("textBaseline", "alphabetic");
        const metrics = context.measureText("M");
        const baseline = size / 2 + (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
        composed.forEach(({ line, varsity }, index) => {
          const text = varsity?.text ?? line;
          const lineWidth = context.measureText(text).width;
          const left = (fittedWidth - lineWidth) * (align === "center" ? .5 : align === "right" ? 1 : 0);
          const y = top + baseline + index * size;
          if (!rise) {
            paintLettering(context, text, varsity, left, y, size, fill, effects);
            return;
          }
          let offset = 0;
          for (const glyph of graphemes(line)) {
            const part = varsityLine(font, glyph);
            const letter = part?.text ?? glyph;
            const advance = context.measureText(letter).width;
            const middle = left + offset + advance / 2;
            const t = middle / fittedWidth;
            context.save();
            context.translate(middle, y - 4 * rise * t * (1 - t));
            context.rotate(Math.atan(4 * rise * (2 * t - 1) / fittedWidth));
            paintLettering(context, letter, part, -advance / 2, 0, size, fill, effects);
            context.restore();
            offset += advance;
          }
        });
      }} />;
  }
  if (curve) {
    return content.split(/\r?\n/).map((line, i) => <TextPath key={i} {...effects} text={line} x={x} y={i * size} align={align} fill={fill}
      fontSize={size} fontFamily={font} fontStyle={fontStyle}
      data={`M 0 ${size / 2} Q ${fittedWidth / 2} ${size / 2 - curve * 2} ${fittedWidth} ${size / 2}`} />);
  }
  return <Text {...effects} x={x} width={fittedWidth} wrap="none" text={content} align={align} fill={fill}
    fontSize={size} fontFamily={font} fontStyle={fontStyle} />;
}

function paintLettering(context: Konva.Context, text: string, varsity: ReturnType<typeof varsityLine>,
  left: number, baseline: number, size: number, fill: string, effects: InkEffects) {
  const border = effects.strokeWidth || 0;
  if (effects.stroke && border) {
    context.setAttr("lineJoin", "round");
    context.setAttr("lineWidth", border);
    context.setAttr("strokeStyle", effects.stroke);
    context.strokeText(text, left, baseline);
  }
  context.setAttr("fillStyle", fill);
  context.fillText(text, left, baseline);
  if (varsity) drawVarsityAccents(context, varsity, left, baseline, size, fill, effects.stroke, border);
}

function CatalogLettering({ content, width, height, font, stretch, curve, align, fill, effects }: {
  content: string; width: number; height: number; font: string; stretch: number; curve?: number;
  align: "left" | "center" | "right"; fill: string; effects: InkEffects;
}) {
  return <Shape {...effects} width={width} height={height} fill={fill} lineJoin="round"
    hitFunc={(context, shape) => {
      context.beginPath();
      context.rect(0, 0, width, height);
      context.fillStrokeShape(shape);
    }}
    sceneFunc={context => {
      const lines = content.split(/\r?\n/);
      const lineHeight = height / lines.length;
      const border = effects.strokeWidth || 0;
      const fontFamily = artworkFontStack(font);
      function draw(text: string, x: number, y: number, maxWidth: number, maxHeight: number, rotation = 0) {
        if (!text.trim()) return;
        const varsity = varsityLine(font, text);
        const lettering = varsity?.text ?? text;
        context.save();
        context.translate(x, y);
        context.rotate(rotation);
        context.scale(stretch, 1);
        context.setAttr("textAlign", "left");
        context.setAttr("textBaseline", "alphabetic");
        context.setAttr("font", `200px ${fontFamily}`);
        const metrics = context.measureText(lettering);
        const clearance = varsity ? accentClearance : 0;
        const size = Math.max(1, 200 * Math.min(
          (maxWidth - border) / Math.max(1, metrics.width * stretch),
          (maxHeight - border) / Math.max(1, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + 200 * clearance),
        ));
        context.setAttr("font", `${size}px ${fontFamily}`);
        const fitted = context.measureText(lettering);
        const baseline = (fitted.actualBoundingBoxAscent - fitted.actualBoundingBoxDescent + size * clearance) / 2;
        const remaining = Math.max(0, (maxWidth - border) / stretch - fitted.width) / 2;
        const offset = align === "left" ? -remaining : align === "right" ? remaining : 0;
        paintLettering(context, lettering, varsity, offset - fitted.width / 2, baseline, size, fill, effects);
        context.restore();
      }
      lines.forEach((line, index) => {
        const y = (index + .5) * lineHeight;
        const glyphs = graphemes(line);
        if (!curve || glyphs.length < 2) {
          draw(line, width / 2, y, width, lineHeight);
          return;
        }
        const step = width / glyphs.length;
        glyphs.forEach((glyph, index) => {
          const position = (index + .5) / glyphs.length - .5;
          draw(glyph, (index + .5) * step, y + (4 * position ** 2 - .5) * curve, step * 1.05,
            lineHeight * .8, Math.sign(curve) * position * .54);
        });
      });
    }} />;
}

function DetailNode({ detail, thickness = 12, effects }: { detail: DesignDetail; thickness?: number; effects: InkEffects }) {
  const source = detailImageUrl(detail.kind, detail.symbol);
  if (source) {
    const emoji = detail.kind === "emoji" && !detail.symbol.startsWith("flag:");
    return <UploadedImage src={source} shadow={effects} size={emoji ? detail.size : detail.size * 1.4}
      fallback={emoji ? <FlatEmojiFallback detail={detail} shadow={effects}/> : undefined}/>;
  }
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
function useCanvasFont(font: string | undefined, content: string) {
  const printing = useContext(PrintImages) !== null;
  const [loaded, setLoaded] = useState<string>();
  const family = localCanvasFont(font);
  const extended = needsExtendedFont(content);
  const loadKey = family && (extended ? family + ":extended" : family);
  useEffect(() => {
    if (!family || printing) return;
    let active = true;
    void loadCanvasFont(family, extended).then(() => {
      if (active) setLoaded(loadKey);
    });
    return () => { active = false; };
  }, [family, extended, loadKey, printing]);
  return !printing && family && loaded !== loadKey && !isCanvasFontReady(family, extended) ? undefined : font;
}

type PrintMark = { detail: NameDetail; image: HTMLImageElement };

const ArtworkPiece = memo(function ArtworkPiece({ id, draft, images, logoUrl, childrenProps, printMark }: ArtworkProps & {
  id: string; childrenProps?: React.ComponentProps<typeof Group>; printMark?: PrintMark;
}) {
  const style = draft.pieces[id] ?? {};
  const key = textKey(id);
  const originalText = key ? style.text ?? draft[key] : "";
  const content = originalText.normalize("NFC");
  const font = useCanvasFont(key ? style.font ?? defaultPieceFont(key, draft.edition) : undefined, content);
  if (style.hidden) return null;
  const vector = modelVector(id, draft.modelId, draft.additionalColors.length, draft.edition);
  const colorSlot = style.paletteIndex ?? vector?.slot ?? 2;
  const vectorColor = style.color ?? vector?.ink ?? artworkInk(draft, colorSlot);
  const detail = draft.details.find(d => d.id === id);
  const layout = {
    headline: [draft.headlineX, draft.headlineY, 280, draft.fontSize],
    slogan: [draft.sloganX, draft.sloganY, 280, 25], studentName: [80, 435, 200, 24], specialty: [430, 435, 220, 23],
  };
  const [x, y, defaultWidth, defaultSize] = key ? layout[key] : [vector?.x ?? detail?.x ?? 510, vector?.y ?? detail?.y ?? 75, 130, 130];
  const width = style.textWidth ?? defaultWidth;
  const size = style.textSize ?? defaultSize;
  const displayed = style.vertical ? content.split(/\r?\n/).map(line => graphemes(line).join("\n")).join("\n") : content;
  const effects = {
    stroke: style.border, strokeWidth: style.borderWidth ?? 0, fillAfterStrokeEnabled: true,
    shadowColor: style.shadow, shadowEnabled: !!style.shadow, shadowOpacity: (style.shadowOpacity ?? 65) / 100, shadowBlur: style.shadowBlur, shadowOffsetX: style.shadowOffset, shadowOffsetY: style.shadowY ?? style.shadowOffset
  };
  const lettering = draft.edition === catalogEdition ? catalogText(draft.modelId, id) : undefined;
  const stamp = lettering?.stamp && content === lettering.text && style.font === lettering.font
    && style.align !== "left" && style.align !== "right"
    && Boolean(style.vertical) === (lettering.layout === "vertical")
    && (style.curve ?? 0) === (lettering.layout === "arc" ? lettering.box[3] * .22 : 0)
    ? lettering.stamp : undefined;
  const align = style.align ?? "center";
  const fontStack = artworkFontStack(font ?? "Arial");
  const bold = key !== "headline" || !!draft.edition;
  const text = !key ? null : stamp ? <Path {...effects} data={stamp} fill={vectorColor} lineJoin="round" />
    : style.textHeight ? <CatalogLettering effects={effects} content={displayed} width={width} height={style.textHeight}
      font={font ?? "Arial"} stretch={style.fontStretch ?? 1} curve={style.vertical ? undefined : style.curve}
      fill={vectorColor} align={align} />
    : <ArtworkText effects={effects} content={displayed} width={width} size={size} curve={style.vertical ? undefined : style.curve}
      align={align} fill={vectorColor} font={fontStack} bold={bold} />;
  return <Group id={id} x={style.x ?? x} y={style.y ?? y} rotation={style.rotation ?? detail?.rotation ?? 0}
    scaleX={style.scale ?? 1} scaleY={style.scaleY ?? style.scale ?? 1} {...childrenProps}>
    {key ? id === "studentName" && printMark
      ? <PrintedNameMark mark={printMark} content={content} width={width} size={size} style={style} font={fontStack} bold={bold}>{text}</PrintedNameMark>
      : text
        : style.vectorPath ? <Path {...effects} data={style.vectorPath} fill={vectorColor} />
          : vector?.kind === "path" ? <Path {...effects} data={vector.data} fill={vectorColor} />
          : vector?.kind === "rect" ? <Rect {...effects} width={vector.width} height={vector.height} fill={vectorColor} />
            : vector?.kind === "line" ? <OutlinedStroke geometry={{points:vector.points}} color={vectorColor}
                thickness={style.thickness ?? vector.thickness} effects={effects} join="miter"/>
              : vector ? <Line {...effects} points={vector.points} closed fill={vectorColor} lineJoin="miter"/>
                : detail ? <DetailNode effects={effects} thickness={style.thickness} detail={{ ...detail, color: style.color ?? detail.color }} /> : logoUrl && images[style.asset ?? "logo"] && <UploadedImage src={images[style.asset ?? 'logo']} shadow={effects} size={style.imageSize} alphaHit={!!childrenProps && style.alphaHit} />}
  </Group>;
});

function PrintedNameMark({ mark, content, width, size, style, font, bold, children }: {
  mark: PrintMark; content: string; width: number; size: number; style: PieceStyle; font: string; bold: boolean; children: React.ReactNode;
}) {
  const align = style.align ?? "center";
  const before = mark.detail.position === "before";
  const height = style.textHeight ?? (style.vertical ? size * graphemes(content).length : size);
  const iconSize = Math.min(height, style.textHeight ?? size);
  const ratio = mark.image.naturalWidth / mark.image.naturalHeight;
  const iconWidth = iconSize * Math.min(1, ratio);
  const iconHeight = iconSize * Math.min(1, 1 / ratio);
  const gap = Math.max(3, iconSize * .2);
  const span = iconWidth + gap;
  const anchor = align === "left" ? 0 : align === "right" ? width : width / 2;
  if (style.vertical) {
    const y = before ? -iconHeight - gap : height + gap;
    return <>{children}<KonvaImage image={mark.image} x={anchor - iconWidth / 2} y={y} width={iconWidth} height={iconHeight} /></>;
  }
  const metrics = document.createElement("canvas").getContext("2d")!;
  const lettering = varsityLine(style.font ?? "", content);
  metrics.font = style.textHeight ? `200px ${font}` : `${bold ? "bold" : "normal"} ${size}px ${font}`;
  const measured = metrics.measureText(lettering?.text ?? content);
  const border = style.borderWidth ?? 0;
  const stretch = style.fontStretch ?? 1;
  const paintWidth = style.textHeight
    ? style.curve ? width : Math.min(width, measured.width * stretch * Math.min(
      (width - border) / Math.max(1, measured.width * stretch),
      (height - border) / Math.max(1, measured.actualBoundingBoxAscent + measured.actualBoundingBoxDescent + (lettering ? 200 * accentClearance : 0)),
    ) + border)
    : measured.width + border + 1;
  const left = align === "left" ? 0 : align === "right" ? width - paintWidth : (width - paintWidth) / 2;
  const shift = align === "left" ? (before ? span : 0) : align === "right" ? (before ? 0 : -span) : (before ? span / 2 : -span / 2);
  return <Group x={shift}>{children}
    <KonvaImage image={mark.image} x={before ? left - span : left + paintWidth + gap}
      y={(height - iconHeight) / 2} width={iconWidth} height={iconHeight} />
  </Group>;
}

export function TemplatePreview({ draft, images, logoUrl, showFlat = false, flatOnly = false, lazy = false, onFlatArtwork }: ArtworkProps & {
  showFlat?: boolean; flatOnly?: boolean; lazy?: boolean; onFlatArtwork?: (canvas: HTMLCanvasElement) => void;
}) {
  const card = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(!lazy);
  const artwork = useRef<Konva.Layer>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const width = 144;
  const height = Math.round(width * outerHeight / (2 * radius));
  const stageWidth = showFlat || flatOnly ? 720 : 360;
  const stageHeight = stageWidth * 560 / 720;
  const strip = printStrip(stageWidth);
  useEffect(() => {
    if (!lazy || !card.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [lazy]);
  useEffect(() => {
    const layer = artwork.current;
    if (!layer) return;
    const faces = [front.current, back.current];
    const redraw = () => {
      const source = layer.getNativeCanvasElement();
      const canvas = flat.current;
      const sourceStrip = printStrip(source.width);
      if (canvas && sourceStrip.width && source.height) {
        canvas.getContext("2d")?.drawImage(source, sourceStrip.x, 0, sourceStrip.width, source.height,
          0, 0, canvas.width, canvas.height);
        onFlatArtwork?.(canvas);
      }
      faces.forEach((canvas, face) => {
        const context = canvas?.getContext("2d");
        if (context) drawCupFace(source, context, face, width, height);
      });
    };
    layer.on("draw.thumbnail", redraw);
    redraw();
    return () => { layer.off("draw.thumbnail", redraw); };
  }, [width, height, showFlat, flatOnly, inView, onFlatArtwork]);

  return <>
    {(showFlat || flatOnly) && <canvas ref={flat} className={flatOnly ? undefined : "reference-reconstruction"} width={strip.width} height={stageHeight}
      role="img" aria-label={flatOnly ? "Plantilla plana del diseño" : "Estampa reconstruida sobre la plantilla plana"} />}
    <span ref={card} className={flatOnly ? undefined : "template-art"} aria-hidden={showFlat ? undefined : true}
      role={showFlat ? "img" : undefined} aria-label={showFlat ? "Propuesta para el frente y el dorso del vaso" : undefined}>
    {!flatOnly && <><span className="template-face"><span className="template-cup" style={{ aspectRatio: width / height }}>
      {inView && <canvas ref={front} width={width} height={height} />}
    </span><span>Frente</span></span>
    <span className="template-face"><span className="template-cup" style={{ aspectRatio: width / height }}>
      {inView && <canvas ref={back} width={width} height={height} />}
    </span><span>Dorso</span></span></>}
    {inView && <span hidden><Stage width={stageWidth} height={stageHeight} scaleX={stageWidth/720} scaleY={stageWidth/720} listening={false}>
      <Layer ref={artwork} listening={false}><Rect width={720} height={560} fill={draft.cupColor} />
        {orderedPieces(draft, !!logoUrl).map(id => <ArtworkPiece key={id} id={id} draft={draft} images={images} logoUrl={logoUrl} />)}
      </Layer>
    </Stage></span>}
    </span>
  </>;
}

export function ProductionArtwork({ draft, images, preloaded, stageRef, printMark }: Pick<ArtworkProps, "draft" | "images"> & {
  preloaded: ReadonlyMap<string, HTMLImageElement>;
  stageRef: RefObject<Konva.Stage | null>;
  printMark?: PrintMark;
}) {
  const logoUrl = images.logo ?? Object.values(images)[0] ?? null;
  return <PrintImages.Provider value={preloaded}>
    <Stage ref={stageRef} width={productionPixels.width} height={productionPixels.height}
      scaleX={productionPixels.width / 720} scaleY={productionPixels.height / 560} listening={false}>
      <Layer listening={false}>
        <Rect width={720} height={560} fill={draft.cupColor} />
        {orderedPieces(draft, !!logoUrl).map(id => <ArtworkPiece key={id} id={id} draft={draft} images={images} logoUrl={logoUrl} printMark={id === "studentName" ? printMark : undefined} />)}
      </Layer>
    </Stage>
  </PrintImages.Provider>;
}

export const DesignCanvas = memo(function DesignCanvas({ draft, logoUrl, selected, inspectorRef, inspectorOpen, inspectorVisible, geometryRef, drawForSaveRef, images, onPieceFinish, onSelectDetail, onInteractionStart, onInteractionEnd, onPreviewChange }: CanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
  const artworkRef = useRef<Konva.Layer>(null);
  const [canvasWidth, setCanvasWidth] = useState(720);
  useLayoutEffect(() => {
    const stage = artworkRef.current?.getStage();
    if (!stage) return;
    const pixelBudget = 780_000;
    const density = Math.min(devicePixelRatio, Math.max(1, Math.sqrt(pixelBudget/(stage.width()*stage.height()))));
    for (const layer of stage.getLayers()) {
      const canvas = layer.getCanvas();
      if (canvas.getPixelRatio() === density) continue;
      canvas.setPixelRatio(density);
      layer.batchDraw();
    }
  }, [canvasWidth]);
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
    if (!inspectorOpen) anchor.current = null;
    if (!inspectorVisible || !panel || !layer || !wrap || !(editor instanceof HTMLElement)) return;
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
  }, [selected, inspectorRef, inspectorOpen, inspectorVisible]);
  useEffect(() => {
    const node = artworkRef.current?.getChildren().find(child => child.id() === selected);
    if (transformer.current?.nodes()[0] !== node) transformer.current?.nodes(node ? [node] : []);
    geometryRef.current = node ? patch => {
      if (patch.scale === undefined && patch.rotation === undefined) return patch;
      const bounds = node.getClientRect({ skipTransform: true, skipShadow: true });
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const previous = node.getTransform().point(center);
      const angle = (patch.rotation ?? node.rotation()) * Math.PI / 180;
      const widthScale = patch.scale ?? node.scaleX();
      const heightScale = patch.scale === undefined ? node.scaleY() : clampScale(node.scaleY() * widthScale / node.scaleX());
      const scaledX = center.x * widthScale;
      const scaledY = center.y * heightScale;
      return {
        ...patch,
        ...(patch.scale !== undefined && { scaleY: heightScale === widthScale ? undefined : heightScale }),
        x: previous.x - (scaledX * Math.cos(angle) - scaledY * Math.sin(angle)),
        y: previous.y - (scaledX * Math.sin(angle) + scaledY * Math.cos(angle))
      };
    } : null;
    transformer.current?.forceUpdate();
  }, [selected, draft, logoUrl, canvasWidth, geometryRef]);
  const ids = useMemo(() => orderedPieces(draft, !!logoUrl).filter(id =>
    !id.startsWith("logo") || images[draft.pieces[id]?.asset ?? "logo"]), [draft, logoUrl, images]);
  const pieceEvents = useMemo<React.ComponentProps<typeof Group>>(() => ({
    draggable: true,
    onMouseEnter: e => setHover({ id: e.currentTarget.id(), ...e.currentTarget.getClientRect({ relativeTo: artworkRef.current! }) }),
    onMouseLeave: () => setHover(null),
    onClick: e => onSelectDetail(e.currentTarget.id()),
    onTap: e => onSelectDetail(e.currentTarget.id()),
    onDragStart: e => { onSelectDetail(e.currentTarget.id()); onInteractionStart(); },
    onDragEnd: e => { onPieceFinish(e.currentTarget.id(), { x: e.target.x(), y: e.target.y() }); onInteractionEnd(); },
    onTransformStart: onInteractionStart,
    onTransformEnd: e => {
      const node = e.currentTarget;
      const scale = clampScale(node.scaleX()), scaleY = clampScale(node.scaleY());
      onPieceFinish(node.id(), { x: node.x(), y: node.y(), scale,
        scaleY: Math.abs(scaleY - scale) < .000001 ? undefined : scaleY, rotation: node.rotation() });
      onInteractionEnd();
    },
  }), [onPieceFinish, onSelectDetail, onInteractionStart, onInteractionEnd]);
  const scale = canvasWidth / 720;
  useLayoutEffect(() => {
    if (!drawForSaveRef) return;
    drawForSaveRef.current = minimumWidth => {
      const layer = artworkRef.current;
      if (!layer) return null;
      const logos = new Set(ids.filter(id => id.startsWith("logo")));
      for (const group of layer.getChildren()) {
        if (logos.has(group.id()) && "findOne" in group && group.findOne("Image")) logos.delete(group.id());
      }
      if (logos.size) return null;
      layer.draw();
      const canvas = layer.getNativeCanvasElement();
      return minimumWidth && canvas.width < minimumWidth
        ? layer.toCanvas({ pixelRatio: minimumWidth / layer.width() }) : canvas;
    };
    return () => { drawForSaveRef.current = null; };
  }, [ids, drawForSaveRef]);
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
          {ids.map(id => <ArtworkPiece key={id} id={id} draft={draft} images={images} logoUrl={logoUrl} childrenProps={pieceEvents} />)}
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
        <Layer><Transformer ref={transformer} enabledAnchors={resizeAnchors}
          flipEnabled={false} anchorSize={9} borderDash={[4, 3]}
          boundBoxFunc={(oldBox, newBox) => {
            const node = transformer.current?.nodes()[0];
            if (!node) return newBox;
            const widthScale = oldBox.width ? node.scaleX() * newBox.width / oldBox.width : node.scaleX();
            const heightScale = oldBox.height ? node.scaleY() * newBox.height / oldBox.height : node.scaleY();
            const valid = (value:number) => value >= minPieceScale - .000001 && value <= maxPieceScale + .000001;
            return valid(widthScale) && valid(heightScale) ? newBox : oldBox;
          }} /></Layer>
      </Stage>
    </div>
  );
});
