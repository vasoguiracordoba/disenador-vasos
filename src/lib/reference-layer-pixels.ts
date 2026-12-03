import { fitReferenceBox, type ReferenceBox } from "./reference-design";
import { maxReferenceObjects, type ReferenceLayerPlan } from "./reference-layer-plan";

type Bounds = { left: number; top: number; right: number; bottom: number };
type RGB = [number, number, number];
type Region = Bounds & { count: number };

const rgb = (hex: string): RGB => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)) as RGB;
const area = (box: Bounds) => (box.right - box.left) * (box.bottom - box.top);
const toHex = (color: RGB) => "#" + color.map(value => Math.round(value).toString(16).padStart(2, "0")).join("");

function bounds(box: ReferenceBox, width: number, height: number, padding: number): Bounds {
  const { x, y, width: w, height: h } = fitReferenceBox(box);
  return { left: Math.max(0, Math.floor(x * width / 1000) - padding),
    top: Math.max(0, Math.floor(y * height / 1000) - padding),
    right: Math.min(width, Math.ceil((x + w) * width / 1000) + padding),
    bottom: Math.min(height, Math.ceil((y + h) * height / 1000) + padding) };
}

function distance(data: Uint8ClampedArray, offset: number, color: RGB) {
  return (data[offset] - color[0]) ** 2 + (data[offset+1] - color[1]) ** 2 + (data[offset+2] - color[2]) ** 2;
}

function restoreGlyphs(image: ImageData, box: Bounds, mask: Uint8Array) {
  const { data, width } = image;
  const w = box.right - box.left, h = box.bottom - box.top;
  const offset = (x: number, y: number) => ((y + box.top) * width + x + box.left) * 4;
  const pair = (a: number, b: number) =>
    (data[a] - data[b]) ** 2 + (data[a+1] - data[b+1]) ** 2 + (data[a+2] - data[b+2]) ** 2;
  // Find the closest original pixels in both directions, before altering any of them.
  const above = new Int32Array(mask.length);
  const below = new Int32Array(mask.length);
  for (let x = 0; x < w; x++) {
    for (let y = 1; y < h; y++) if (mask[y*w+x]) above[y*w+x] = above[(y-1)*w+x] || y;
    for (let y = h-2; y >= 0; y--) if (mask[y*w+x]) below[y*w+x] = below[(y+1)*w+x] || y+2;
  }
  const patch = new Uint8Array(mask.length*3);
  const uncertainColors: number[] = [];
  let total = 0;
  for (let y = 1; y < h-1; y++) {
    for (let x = 1; x < w-1; x++) {
      if (!mask[y*w+x]) continue;
      const left = x-1;
      let right = x+1;
      while (mask[y*w+right]) right++;
      const a = offset(left,y), b = offset(right,y);
      for (; x < right; x++) {
        total++;
        const i = y*w+x;
        const top = above[i]-1, bottom = below[i]-1;
        const c = offset(x,top), d = offset(x,bottom);
        const across = pair(a,b), down = pair(c,d);
        const maxDifference = 46 ** 2;
        const ambiguous = across > maxDifference && down > maxDifference;
        if (ambiguous) uncertainColors.push(a,b,c,d);
        const horizontal = ambiguous ? right-left <= bottom-top :
          across <= maxDifference && (down > maxDifference || right-left <= bottom-top);
        const [start, end, fraction] = horizontal ? [a,b,(x-left)/(right-left)] : [c,d,(y-top)/(bottom-top)];
        for (let channel = 0; channel < 3; channel++) {
          const mix = ambiguous ? Math.round(fraction) : fraction;
          patch[i*3+channel] = Math.round(data[start+channel]*(1-mix)+data[end+channel]*mix);
        }
      }
    }
  }
  if (!total || uncertainColors.length > 4*total*.4) return false;
  if (uncertainColors.length > 4*total*.04) {
    // Use the dominant colors rather than the first samples, which may land on a border.
    const histogram = new Map<number, { offset: number; count: number }>();
    for (const offset of uncertainColors) {
      const key = (data[offset] >> 5)*64 + (data[offset+1] >> 5)*8 + (data[offset+2] >> 5);
      const color = histogram.get(key);
      if (color) color.count++;
      else histogram.set(key, { offset, count: 1 });
    }
    const colors = [...histogram.values()].sort((a,b) => b.count-a.count).map(color => color.offset);
    const first = colors[0];
    const second = colors.find(sample => pair(sample, first) > 46 ** 2);
    if (second === undefined || uncertainColors.filter(sample =>
      Math.min(pair(sample, first), pair(sample, second)) > 64 ** 2).length > uncertainColors.length*.15) return false;
  }
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const destination = offset(i % w, Math.floor(i / w));
    for (let channel = 0; channel < 3; channel++) data[destination+channel] = patch[i*3+channel];
  }
  return true;
}

function expand(box: Region, x: number, y: number) {
  box.left = Math.min(box.left, x);
  box.top = Math.min(box.top, y);
  box.right = Math.max(box.right, x + 1);
  box.bottom = Math.max(box.bottom, y + 1);
  box.count++;
}

function discardNeighboringInk(mask: Uint8Array, w: number, box: Bounds, expected: Bounds) {
  const queue = new Uint32Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let size = 1, inside = 0;
    queue[0] = start;
    mask[start] = 2;
    for (let i = 0; i < size; i++) {
      const pixel = queue[i], x = pixel%w, y = Math.floor(pixel/w);
      if (x+box.left >= expected.left && x+box.left < expected.right &&
        y+box.top >= expected.top && y+box.top < expected.bottom) inside++;
      const visit = (neighbor: number) => {
        if (mask[neighbor] !== 1) return;
        mask[neighbor] = 2;
        queue[size++] = neighbor;
      };
      if (x > 0) visit(pixel-1);
      if (x+1 < w) visit(pixel+1);
      if (y > 0) visit(pixel-w);
      if (pixel+w < mask.length) visit(pixel+w);
    }
    if (inside < size*.6) {
      for (let i = 0; i < size; i++) mask[queue[i]] = 0;
    }
  }
}

function separateText(image: ImageData, text: ReferenceLayerPlan["texts"][number], approximate = false) {
  const rotated = text.orientation === "vertical" || text.orientation === "angled";
  const rotation = rotated ? text.rotation ?? 0 : 0;
  if (rotated && !rotation) return;
  const angle = rotation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const { width, height, data } = image;
  const color = rgb(text.color);
  const expected = bounds(text.box, width, height, 0);
  const padding = Math.ceil(Math.min(height*.02, Math.max(height*.008, (expected.bottom-expected.top)*.2)));
  const box = bounds(text.box, width, height, padding);
  const w = box.right - box.left, h = box.bottom - box.top;
  const mask = new Uint8Array(w * h);
  const upper = new Int32Array(w).fill(h);
  const ink: Region = { left: width, top: height, right: 0, bottom: 0, count: 0 };
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (distance(data, ((y + box.top) * width + x + box.left) * 4, color) > 64 ** 2) continue;
    mask[y*w+x] = 1;
  }
  discardNeighboringInk(mask, w, box, expected);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y*w+x]) continue;
    const px = x + box.left, py = y + box.top;
    expand(ink, px, py);
    upper[x] = Math.min(upper[x], y);
    if (rotated) {
      const u = px*cos+py*sin, v = py*cos-px*sin;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
  }
  const inkWidth = ink.right - ink.left;
  const inkHeight = ink.bottom - ink.top;
  const lineWidth = rotated ? maxU-minU+1 : inkWidth;
  const lineHeight = rotated ? maxV-minV+1 : inkHeight;
  const halo = Math.max(2, Math.round(height * .003), Math.min(12, Math.round(lineHeight * .045)));
  if (ink.count < Math.max(8, w*h*.016) || ink.count > w*h*.64 || lineWidth < 5 || lineHeight < Math.max(5,height*.008)) return;
  if (text.text.trim().length >= 3 && lineWidth < lineHeight) return;
  if (inkWidth < (expected.right - expected.left) * (approximate ? .4 : .55) ||
    inkHeight < (expected.bottom - expected.top) * .5) return;
  if (ink.left <= box.left+halo+1 || ink.top <= box.top+halo+1 || ink.right >= box.right-halo-1 || ink.bottom >= box.bottom-halo-1) return;

  let curve = 0;
  if (text.orientation === "arch-up" || text.orientation === "arch-down") {
    const topAt = (from: number, to: number) => {
      const start = ink.left-box.left;
      const top = upper.slice(start+Math.floor(from*inkWidth), start+Math.ceil(to*inkWidth))
        .filter(y => y < h).sort();
      return top[Math.floor(top.length*.2)];
    };
    const left = topAt(.03,.20), center = topAt(.40,.60), right = topAt(.80,.97);
    if (left === undefined || center === undefined || right === undefined) return;
    curve = ((left+right)/2-center) * 1.5;
    if ((text.orientation === "arch-up" ? curve : -curve) < inkHeight*.03 || Math.abs(curve) > inkHeight*.55) return;
  }

  // Include antialiased edges. Reject the patch if the original colors around the ink cannot reconstruct it.
  const extended = mask.slice();
  for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
    const pixel = y*w+x;
    if (!mask[pixel]) continue;
    for (let dy = -halo; dy <= halo; dy++) {
      if (y+dy < 0 || y+dy >= h) continue;
      const spread = halo+1-Math.abs(dy);
      extended.fill(1, (y+dy)*w+Math.max(0,x-spread), (y+dy)*w+Math.min(w,x+spread+1));
    }
  }
  if (!restoreGlyphs(image, box, extended)) return;
  const left = rotated ? minU*cos-minV*sin : ink.left;
  const top = rotated ? minU*sin+minV*cos : ink.top;
  return { ...text, bounds: { left, top, right: left+lineWidth, bottom: top+lineHeight }, rotation, curve };
}

function estimateBackground(image: ImageData, hint: RGB) {
  const sums = [0, 0, 0];
  let matches = 0;
  for (let offset = 0; offset < image.data.length; offset += 64) {
    if (distance(image.data, offset, hint) > 56 ** 2) continue;
    for (let channel = 0; channel < 3; channel++) sums[channel] += image.data[offset+channel];
    matches++;
  }
  return { coverage: matches / Math.ceil(image.data.length/64), color: matches ? sums.map(sum => sum/matches) as RGB : hint };
}

function findForeground(image: ImageData, color: RGB, focusRegions: Bounds[]) {
  const { width, height, data } = image;
  const labels = new Int32Array(width*height);
  // Estimate the empty ink locally so a gentle background gradient doesn't become a floating object.
  for (let y = 0; y < height; y++) {
    const row = y*width;
    const local: RGB = [0, 0, 0];
    let samples = 0;
    for (let x = 0; x < width; x += 8) {
      const offset = (row+x)*4;
      if (distance(data, offset, color) > 64 ** 2) continue;
      samples++;
      for (let channel = 0; channel < 3; channel++) local[channel] += data[offset+channel];
    }
    const rowColor = samples >= width/80 ? local.map(channel=>channel/samples) as RGB : color;
    for (let x = 0; x < width; x++) {
      if (distance(data,(row+x)*4,rowColor) > 34 ** 2) labels[row+x] = -1;
    }
    for (const box of focusRegions) {
      if (y < box.top || y >= box.bottom) continue;
      for (let x = box.left; x < box.right; x++) {
        if (distance(data,(row+x)*4,rowColor) > 19 ** 2) labels[row+x] = -1;
      }
    }
  }
  const regions: Region[] = [];
  const queue = new Uint32Array(labels.length);
  for (let pixel = 0; pixel < labels.length; pixel++) {
    if (labels[pixel] !== -1) continue;
    const label = regions.length+1;
    const region: Region = { left: width, top: height, right: 0, bottom: 0, count: 0 };
    let next = 0, end = 1;
    queue[0] = pixel;
    labels[pixel] = label;
    function visit(index: number) {
      if (labels[index] === -1) { labels[index] = label; queue[end++] = index; }
    }
    while (next < end) {
      const current = queue[next++];
      const x = current % width, y = Math.floor(current / width);
      expand(region, x, y);
      if (x > 0) visit(current-1);
      if (x+1 < width) visit(current+1);
      if (y > 0) visit(current-width);
      if (y+1 < height) visit(current+width);
    }
    regions.push(region);
  }
  return { labels, regions };
}

function overlap(a: Bounds, b: Bounds) {
  return Math.max(0, Math.min(a.right,b.right)-Math.max(a.left,b.left)) *
    Math.max(0, Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
}

function markOutlines(width: number, height: number, objects: ReferenceLayerPlan["objects"]) {
  const owners = new Uint8Array(width * height);
  objects.forEach(({ outline, box }, index) => {
    if (!outline || outline.length < 3) return;
    const region = bounds(box, width, height, Math.ceil(Math.min(width,height)*.02));
    const points = outline.map(({ x, y }) => ({ x: x*width/1000, y: y*height/1000 }));
    const top = Math.max(region.top, Math.floor(Math.min(...points.map(point => point.y))));
    const bottom = Math.min(region.bottom, Math.ceil(Math.max(...points.map(point => point.y))));
    for (let y = top; y < bottom; y++) {
      const center = y+.5;
      const crossings = points.flatMap((a, i) => {
        const b = points[(i+1) % points.length];
        return (a.y > center) !== (b.y > center) ? [a.x+(b.x-a.x)*(center-a.y)/(b.y-a.y)] : [];
      }).sort((a, b) => a-b);
      for (let i = 0; i+1 < crossings.length; i += 2) {
        const start = Math.max(region.left, Math.ceil(crossings[i]-.5));
        const end = Math.min(region.right, Math.ceil(crossings[i+1]-.5));
        if (end > start) owners.fill(index+1, y*width+start, y*width+end);
      }
    }
  });
  return owners;
}

function extractObjects(image: ImageData, names: string[], groupAt: (pixel: number) => number) {
  const { width, height, data } = image;
  const boxes: Region[] = names.map(() => ({ left: width, top: height, right: 0, bottom: 0, count: 0 }));
  for (let i = 0; i < width*height; i++) {
    const group = groupAt(i);
    if (group) expand(boxes[group], i % width, Math.floor(i / width));
  }
  const objects = boxes.map((box, group) => {
    if (box.count) return { label: names[group], bounds: box, pixels: new ImageData(box.right-box.left, box.bottom-box.top) };
  });
  for (let i = 0; i < width*height; i++) {
    const object = objects[groupAt(i)];
    if (!object) continue;
    const { bounds: box, pixels } = object;
    const offset = ((Math.floor(i/width)-box.top)*pixels.width+i%width-box.left)*4;
    for (let channel = 0; channel < 4; channel++) pixels.data[offset+channel] = data[i*4+channel];
  }
  return objects.filter(object => object !== undefined);
}

function restoreObjectBackground(image: ImageData, owners: Uint8Array, color: RGB) {
  const { width, height, data } = image;
  // Skip antialiased edges when looking for clean background samples.
  const mask = new Uint8Array(owners.length);
  const margin = Math.max(1, Math.ceil(Math.min(width,height)*.003));
  for (let y = 0; y < height; y++) {
    const row = y*width;
    for (let x = 0; x < width; x++) {
      if (!owners[row+x]) continue;
      const left = Math.max(0,x-margin);
      while (x+1 < width && owners[row+x+1]) x++;
      const right = Math.min(width,x+margin+1);
      for (let dy = Math.max(0,y-margin); dy <= Math.min(height-1,y+margin); dy++) {
        mask.fill(1, dy*width+left, dy*width+right);
      }
    }
  }
  const above = new Uint16Array(mask.length);
  const below = new Uint16Array(mask.length);
  // Record known background rows before filling any pixels.
  for (let x = 0; x < width; x++) {
    let top = 0, bottom = 0;
    for (let y = 0; y < height; y++) {
      const i = y*width+x, reverse = (height-y-1)*width+x;
      if (mask[i]) above[i] = top;
      else top = y+1;
      if (mask[reverse]) below[reverse] = bottom;
      else bottom = height-y;
    }
  }
  for (let y = 0; y < height; y++) {
    const row = y*width;
    for (let x = 0; x < width; x++) {
      if (!mask[row+x]) continue;
      const left = x-1;
      let right = x+1;
      while (right < width && mask[row+right]) right++;
      for (; x < right; x++) {
        const i = row+x, top = above[i]-1, bottom = below[i]-1;
        const dx = left >= 0 && right < width ? right-left : left >= 0 ? (x-left)*2 : (right-x)*2;
        const dy = top >= 0 && bottom >= 0 ? bottom-top : top >= 0 ? (y-top)*2 : (bottom-y)*2;
        const wx = left >= 0 || right < width ? 1/(dx*dx) : 0;
        const wy = top >= 0 || bottom >= 0 ? 1/(dy*dy) : 0;
        const a = (row+(left >= 0 ? left : right))*4, b = (row+(right < width ? right : left))*4;
        const c = ((top >= 0 ? top : bottom)*width+x)*4, d = ((bottom >= 0 ? bottom : top)*width+x)*4;
        const fx = left >= 0 && right < width ? (x-left)/dx : 0;
        const fy = top >= 0 && bottom >= 0 ? (y-top)/dy : 0;
        for (let channel = 0; channel < 3; channel++) {
          const horizontal = wx ? (data[a+channel]*(1-fx)+data[b+channel]*fx)*wx : 0;
          const vertical = wy ? (data[c+channel]*(1-fy)+data[d+channel]*fy)*wy : 0;
          data[i*4+channel] = wx+wy ? (horizontal+vertical)/(wx+wy) : color[channel];
        }
      }
    }
  }
}

function separateOutlinedObjects(image: ImageData, objects: ReferenceLayerPlan["objects"], color: RGB) {
  const { width, height } = image;
  const candidates = objects.filter(object => (object.outline?.length ?? 0) >= 3 &&
    (object.box.width < 930 || object.box.height < 930));
  if (!candidates.length) return [];
  const owners = markOutlines(width, height, candidates);
  const counts = new Uint32Array(candidates.length+1);
  for (const owner of owners) counts[owner]++;
  if (counts[0] < owners.length*.12) return [];
  const groupAt = (pixel: number) => counts[owners[pixel]] >= 16 ? owners[pixel] : 0;
  const parts = extractObjects(image, ["", ...candidates.map(object => object.label)], groupAt);
  for (let i = 0; i < owners.length; i++) owners[i] = groupAt(i);
  if (parts.length) restoreObjectBackground(image, owners, color);
  return parts;
}

function splitRegions(labels: Int32Array, regions: Region[], owners: Uint8Array, objectCount: number) {
  const votes = new Map<number, Uint32Array>();
  for (let i = 0; i < labels.length; i++) {
    const region = labels[i], owner = owners[i];
    if (!region || !owner) continue;
    if (!votes.has(region)) votes.set(region, new Uint32Array(objectCount+1));
    votes.get(region)![owner]++;
  }
  const splits = new Map<number, { members: Set<number>; primary: number }>();
  for (const [region, counts] of votes) {
    const members = new Set<number>();
    let primary = 0, coverage = 0;
    counts.forEach((count, owner) => {
      if (count < Math.max(16, regions[region-1].count*.045)) return;
      members.add(owner);
      coverage += count;
      if (count > counts[primary]) primary = owner;
    });
    if (members.size && coverage >= regions[region-1].count*(members.size > 1 ? .46 : .7)) {
      splits.set(region, { members, primary });
    }
  }
  return splits;
}

function extendObjectMasks(width: number, labels: Int32Array, owners: Uint8Array, splits: ReturnType<typeof splitRegions>) {
  if (![...splits.values()].some(split => split.members.size > 1)) return;
  const queue = new Uint32Array(labels.length);
  let end = 0;
  for (let i = 0; i < labels.length; i++) {
    const split = splits.get(labels[i]);
    if (!split || split.members.size < 2) continue;
    if (split.members.has(owners[i])) queue[end++] = i;
    else owners[i] = 0;
  }
  for (let next = 0; next < end; next++) {
    const pixel = queue[next], x = pixel%width;
    const visit = (neighbor: number) => {
      if (labels[neighbor] !== labels[pixel] || owners[neighbor]) return;
      owners[neighbor] = owners[pixel];
      queue[end++] = neighbor;
    };
    if (x) visit(pixel-1);
    if (x+1 < width) visit(pixel+1);
    if (pixel >= width) visit(pixel-width);
    if (pixel+width < labels.length) visit(pixel+width);
  }
}

export function solidReferenceShape(image: ImageData) {
  const { width, height, data } = image;
  if (width < 16 || height < 16) return;
  const color: RGB = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i+3]) continue;
    count++;
    for (let channel = 0; channel < 3; channel++) color[channel] += data[i+channel];
  }
  if (count < width*height*.65) return;
  for (let channel = 0; channel < 3; channel++) color[channel] /= count;
  let uneven = 0, outsideEllipse = 0, coreCount = 0;
  const core: RGB = [0, 0, 0];
  for (let i = 0; i < width*height; i++) {
    if (data[i*4+3]) {
      if (distance(data, i*4, color) > 22 ** 2) uneven++;
      else {
        coreCount++;
        for (let channel = 0; channel < 3; channel++) core[channel] += data[i*4+channel];
      }
    }
    const ellipse = ((2*(i%width)+1)/width-1)**2 + ((2*Math.floor(i/width)+1)/height-1)**2 < 1;
    if (ellipse !== !!data[i*4+3]) outsideEllipse++;
  }
  if (uneven > count*.06 || !coreCount) return;
  const fill = toHex(core.map(channel=>channel/coreCount) as RGB);
  if (count >= width*height*.975) return { shape: "rectangle", color: fill } as const;
  if (outsideEllipse < width*height*.025) return { shape: "ellipse", color: fill } as const;
}

export function separateReferencePixels(image: ImageData, plan: ReferenceLayerPlan) {
  const base = estimateBackground(image, rgb(plan.baseColor));
  const baseColor = toHex(base.color);
  const texts = plan.texts.flatMap(text => {
    let result = separateText(image, text);
    if (!result && text.orientation === "horizontal" && text.box.width >= 45 && text.box.height >= 18) {
      // Search close to the proposed line when vision placed the box slightly above or below the ink.
      const shift = Math.min(55, Math.round(text.box.height*.65));
      for (const y of [text.box.y-shift, text.box.y+shift]) {
        if (y < 0 || y+text.box.height > 1000) continue;
        result = separateText(image, { ...text, box: { ...text.box, y } }, true);
        if (result) break;
      }
    }
    return result ? [result] : [];
  });
  const withBackground = () => ({
    baseColor, texts, objects: separateOutlinedObjects(image, plan.objects, base.color), detailed: true,
  });
  // A vision plan can call an illustration detailed even when its empty field
  // is nearly uniform. In that case the pixels are a better edge detector.
  const keepBackground = plan.background === "detailed";
  if (base.coverage < (keepBackground ? .62 : .42)) return withBackground();
  const { width, height } = image;
  const targets = plan.objects.map(object => ({ label: object.label, bounds: bounds(object.box,width,height,Math.ceil(width*.014)) }));
  const focus = targets.map(object=>object.bounds).filter(box=>area(box) < width*height*.11);
  const foreground = findForeground(image, base.color, focus);
  const fragmented = foreground.regions.filter(region => region.count >= 16).length > 80;
  const spansWrap = foreground.regions.some(region => region.right-region.left > width*.75 &&
    region.count > width*height*.08 && !targets.some(target => overlap(target.bounds, region) >= area(region)*.8));
  if (fragmented || spansWrap) return withBackground();
  const { labels, regions } = foreground;
  const hasOutlines = plan.objects.some(object => (object.outline?.length ?? 0) >= 3);
  const owners = hasOutlines ? markOutlines(width, height, plan.objects) : undefined;
  const splits = owners ? splitRegions(labels, regions, owners, targets.length) : undefined;
  if (owners && splits) extendObjectMasks(width, labels, owners, splits);
  const assignments = new Int32Array(regions.length+1);
  const extra = regions.map((region,index)=>({region,index})).filter(({ region })=>region.count>=16);
  const unmatched: number[] = [];
  for (const { region, index } of extra) {
    if (splits?.has(index+1)) continue;
    let target = -1, score = .24;
    targets.forEach((object, i) => {
      const intersection = overlap(object.bounds, region);
      const hasOutline = (plan.objects[i].outline?.length ?? 0) >= 3;
      // A shifted polygon can still name an entire isolated component.
      // A small ornament box must never claim a much larger illustration.
      const portion = hasOutline ? intersection / Math.max(area(object.bounds), area(region)) : intersection / area(region);
      if (portion > score || (portion === score && target >= 0 && area(object.bounds) < area(targets[target].bounds))) {
        score = portion;
        target = i;
      }
    });
    if (target >= 0) assignments[index+1] = target+1;
    else unmatched.push(index);
  }
  const names = ["", ...targets.map(target => target.label)];
  const reserved = new Set<number>();
  splits?.forEach(split => split.members.forEach(member => reserved.add(member)));
  for (const assignment of assignments) if (assignment) reserved.add(assignment);
  const available = maxReferenceObjects - reserved.size;
  unmatched.sort((a,b)=>regions[b].count-regions[a].count);
  for (const index of unmatched.slice(0, available)) {
    assignments[index+1] = names.length;
    names.push("Elemento de la estampa");
  }
  const remaining = unmatched.slice(available);
  if (remaining.length) {
    for (const index of remaining) assignments[index+1] = names.length;
    names.push("Detalles de la estampa");
  }

  const groupAt = (pixel: number) => {
    const region = labels[pixel];
    if (owners && splits?.size) {
      const split = splits.get(region);
      if (split) return split.members.has(owners[pixel]) ? owners[pixel] : split.primary;
    }
    return assignments[region];
  };
  const objects = extractObjects(image, names, groupAt);
  if (keepBackground && objects.length) {
    const owners = Uint8Array.from(labels, (_, pixel) => Number(Boolean(groupAt(pixel))));
    restoreObjectBackground(image, owners, base.color);
  }
  return { baseColor, texts, objects, detailed: keepBackground };
}
