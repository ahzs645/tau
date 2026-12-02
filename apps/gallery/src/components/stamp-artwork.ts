import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import type { Vector2 } from 'three';

const presentationProperties = [
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'visibility',
  'display',
];

function applyPresentationRule(xml: Document, rule: CSSStyleRule): void {
  for (const node of xml.querySelectorAll(rule.selectorText)) {
    for (const property of presentationProperties) {
      const value = rule.style.getPropertyValue(property);
      if (value) {
        node.setAttribute(property, value);
      }
    }
  }
}

function svgWithPresentationAttributes(bytes: Uint8Array<ArrayBuffer>): string {
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'image/svg+xml');
  if (xml.documentElement.localName !== 'svg') {
    throw new Error('Choose a valid SVG artwork file.');
  }
  // SVGLoader reads presentation attributes. Detached SVG documents can have inactive stylesheets.
  for (const element of xml.querySelectorAll('style')) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(element.textContent);
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSStyleRule) {
        applyPresentationRule(xml, rule);
      }
    }
  }
  for (const node of xml.querySelectorAll('*')) {
    if (node.getAttribute('display') === 'none' || (node instanceof SVGElement && node.style.display === 'none')) {
      node.remove();
    }
  }
  return new XMLSerializer().serializeToString(xml);
}

/** Flatten uploaded SVG paths, including group transforms and holes, once for both solid kernels. */
export function readStampArtwork(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const { paths } = new SVGLoader().parse(svgWithPresentationAttributes(bytes));
  type Point = [number, number];
  const coordinates = (points: Vector2[]): Point[] => points.map(({ x, y }) => [x, y]);
  const fills: Point[][][] = [];
  const strokes: Array<{ points: Point[]; width: number }> = [];
  for (const path of paths) {
    const style = path.userData?.['style'] as
      | {
          fill?: string;
          fillOpacity?: number;
          stroke?: string;
          strokeWidth?: number;
          strokeOpacity?: number;
          visibility?: string;
          opacity?: number;
        }
      | undefined;
    if (!style || style.visibility === 'hidden' || style.opacity === 0) {
      continue;
    }
    if (style.fill && style.fill !== 'none' && style.fillOpacity !== 0) {
      for (const shape of SVGLoader.createShapes(path)) {
        const { shape: outline, holes } = shape.extractPoints(24);
        if (outline.length >= 3) {
          fills.push([coordinates(outline), ...holes.map((hole) => coordinates(hole))]);
        }
      }
    }
    if (style.stroke && style.stroke !== 'none' && style.strokeOpacity !== 0 && (style.strokeWidth ?? 1) > 0) {
      for (const curve of path.subPaths) {
        const points = coordinates(curve.getPoints(24));
        if (points.length > 1) {
          strokes.push({ points, width: style.strokeWidth ?? 1 });
        }
      }
    }
  }
  return new TextEncoder().encode(JSON.stringify({ fills, strokes }));
}
