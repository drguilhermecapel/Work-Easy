import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// Pixel space of the offline, locally rendered raster in maps/preview.py.
const width = 1200;
const height = 1146;
const west = -46.643;
const north = -23.616;
const x = (lng: number) => (lng - west) / 0.008 * width;
const y = (lat: number) => (north - lat) / 0.007 * height;

interface Props {
  points: { lat: number; lng: number }[];
  route: [number, number][];
  children?: ReactNode;
}

/** Start as close to the center of the itinerary as the raster and visible markers allow. */
function cropOrigin(first: number, last: number, span: number, raster: number) {
  const midpoint = (first + last - span) / 2;
  const edge = raster - span;
  const withinRaster = Math.max(Math.min(0, edge), Math.min(midpoint, Math.max(0, edge)));
  return Math.max(last - span, Math.min(withinRaster, first));
}

/** The public demo remains legible while WebGL starts and on devices without it. */
export default function SampleMapPreview({ points, route, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(width / height);
  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    const measure = () => {
      const box = node.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) setAspect(box.width / box.height);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const coords = [...points.map(p => [x(p.lng), y(p.lat)]), ...route.map(([lng, lat]) => [x(lng), y(lat)])];
  const xs = coords.map(p => p[0]);
  const ys = coords.map(p => p[1]);
  const minX = xs.length ? Math.min(...xs) : width / 2;
  const maxX = xs.length ? Math.max(...xs) : width / 2;
  const minY = ys.length ? Math.min(...ys) : height / 2;
  const maxY = ys.length ? Math.max(...ys) : height / 2;
  const rasterWidth = Math.min(width, height * aspect);
  // Fit the route with some street context. On wide or narrow screens sacrifice that context
  // before exposing an edge of the raster. The 16px marker radius in raster space is always kept.
  const markerPad = 16;
  const needed = Math.max(maxX - minX + 2 * markerPad, (maxY - minY + 2 * markerPad) * aspect);
  const preferred = Math.max(maxX - minX + 210, (maxY - minY + 180) * aspect);
  const cropWidth = coords.length ? Math.max(needed, Math.min(rasterWidth, preferred)) : rasterWidth;
  const cropHeight = cropWidth / aspect;
  const left = cropOrigin(minX - markerPad, maxX + markerPad, cropWidth, width);
  const top = cropOrigin(minY - markerPad, maxY + markerPad, cropHeight, height);
  const line = route.map(([lng, lat]) => x(lng) + ',' + y(lat)).join(' ');
  return <div ref={host} className="absolute inset-0 overflow-hidden bg-[#e9efe9]">
    <svg aria-hidden="true" className="size-full" viewBox={`${left} ${top} ${cropWidth} ${cropHeight}`}>
      <image href="/maps/saude-preview.webp" width={width} height={height} />
      {route.length > 1 && <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={line} stroke="white" strokeWidth="8" vectorEffect="non-scaling-stroke" />
        <polyline points={line} stroke="#3e5ce5" strokeWidth="5" vectorEffect="non-scaling-stroke" />
      </g>}
      {points.map((point, index) => <g key={index} transform={`translate(${x(point.lng)} ${y(point.lat)})`}>
        {index === 0
          ? <circle r="13" fill="#172635" stroke="white" strokeWidth="4" />
          : <rect x="-12" y="-12" width="24" height="24" rx="5" fill="#3e5ce5" stroke="white" strokeWidth="4" />}
        <circle r="4" fill="white" />
      </g>)}
    </svg>
    {children}
  </div>;
}
