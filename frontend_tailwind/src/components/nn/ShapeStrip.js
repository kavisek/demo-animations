"use client";

// A left-to-right strip of the tensors a model produces, drawn like the CNN feature-map diagram:
// images as stacked maps, token sequences as one slice per token (height grows with width), and
// vectors as bars (height grows with length). Click a tensor, or step through a forward pass.
import { useEffect, useRef, useState } from "react";
import { TooltipRow, useWidth } from "@/components/charts/chartKit";
import { Button } from "@/components/nn/nnKit";
import { LAYER_ABOUT } from "@/components/nn/shapeSpecs";

const H = 230;
const CY = 96;
const MAX_H = 150;
const MIN_SLOT = 78;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Geometry for one tensor centred on cx. `dims` drives the drawing; `label` is what's printed.
function geometry(dims, cx, slotW) {
  if (dims.length === 1) {
    const h = clamp(18 + 30 * Math.log10(dims[0] + 1), 18, MAX_H);
    return { bar: true, x: cx - 7, w: 14, top: CY - h / 2, h };
  }
  const image = dims.length === 3;
  const side = image ? clamp(40 + 34 * Math.log10(dims[0] / 8 + 1), 40, MAX_H) : clamp(26 + 30 * Math.log10(dims[1] / 32 + 1), 26, MAX_H);
  const slices = Math.min(image ? dims[2] : dims[0], image ? 6 : 10);
  const faceW = image ? Math.min(slotW * 0.42, side * 0.42) : Math.min(slotW * 0.2, 16);
  const gap = slices > 1 ? Math.min(image ? 5 : 4.5, (slotW * 0.78 - faceW) / (slices - 1)) : 0;
  const x0 = cx - (faceW + gap * (slices - 1)) / 2;
  const skew = faceW * (image ? 0.5 : 0.7);
  return { bar: false, side, slices, faceW, gap, x0, skew };
}

function slicePath(g, i) {
  const xs = g.x0 + i * g.gap;
  const t = CY - g.side / 2;
  const b = CY + g.side / 2;
  return `M${xs},${t + g.skew / 2} L${xs + g.faceW},${t - g.skew / 2} L${xs + g.faceW},${b - g.skew / 2} L${xs},${b + g.skew / 2} Z`;
}

// Right and left edges of a tensor, for the dashed lines between neighbours
const rightEdge = (g) => (g.bar ? [g.x + g.w, g.top, g.top + g.h] : [g.x0 + g.gap * (g.slices - 1) + g.faceW, CY - g.side / 2, CY + g.side / 2]);
const leftEdge = (g) => (g.bar ? [g.x, g.top, g.top + g.h] : [g.x0, CY - g.side / 2 + g.skew / 2, CY + g.side / 2 + g.skew / 2]);

const values = (dims) => dims.reduce((a, b) => a * b, 1);
// Labels with a symbol (d, C, M, N, H×W, vocab) have no fixed size; the drawing size is a stand-in
const symbolic = (label) => /\b[dCMNTHW]\b|vocab/.test(label ?? "");
const fmtParams = (p) => (typeof p === "string" ? p : p >= 1e9 ? `${+(p / 1e9).toFixed(2)}B` : p >= 1e6 ? `${+(p / 1e6).toFixed(1)}M` : p.toLocaleString());

/**
 * layers: [{ name, dims, label?, color, op, params?, note?, count? }]
 * - dims: numbers used for the drawing ([n] bar, [tokens, width] slices, [h, w, c] image)
 * - label: printed shape when it differs from dims (e.g. "T × d")
 * - count: values text when dims don't give the real count
 */
export function ShapeStrip({ layers, title = "Tensor shapes through the model", caption, initial = 1 }) {
  const [ref, measured] = useWidth(720);
  const [sel, setSel] = useState(Math.min(initial, layers.length - 1));
  const [sweeping, setSweeping] = useState(false);
  const [tip, setTip] = useState(null); // index of the hovered or focused tensor
  const [scroll, setScroll] = useState(0);
  const timers = useRef([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);

  const n = layers.length;
  const width = Math.max(measured, n * MIN_SLOT);
  const slotW = (width - 16) / n;
  const cx = (i) => 8 + slotW * (i + 0.5);
  const geo = layers.map((l, i) => geometry(l.dims, cx(i), slotW));
  const cur = Math.min(sel, n - 1);
  const layer = layers[cur];

  function sweep() {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    setSweeping(true);
    layers.forEach((_, i) => timers.current.push(setTimeout(() => setSel(i), i * 420)));
    timers.current.push(setTimeout(() => setSweeping(false), n * 420));
  }

  function links() {
    if (cur === 0) return null;
    const [ax, at, ab] = rightEdge(geo[cur - 1]);
    const [bx, bt, bb] = leftEdge(geo[cur]);
    const from = [0.15, 0.5, 0.85].map((t) => at + t * (ab - at));
    const to = [0.2, 0.5, 0.8].map((t) => bt + t * (bb - bt));
    return from.flatMap((f, i) => to.map((t, j) => <line key={`${i}.${j}`} x1={ax + 2} y1={f} x2={bx - 2} y2={t} stroke="#111827" strokeOpacity="0.45" strokeDasharray="3 3" className="animate-march" />));
  }

  return (
    <section className="mb-6 border-b border-gray-100 pb-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</h3>
          {caption && <p className="text-xs text-gray-500">{caption}</p>}
        </div>
        <Button icon="play" onClick={sweep} disabled={sweeping}>
          Step through
        </Button>
      </div>
      <div className="relative">
      <div ref={ref} className="overflow-x-auto" onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}>
        <svg width={width} height={H} className="block" role="img" aria-label={`${title}: ${layers.map((l) => `${l.name} ${l.label ?? l.dims.join("×")}`).join(", ")}`}>
          {layers.map((l, i) => {
            const g = geo[i];
            const on = i === cur;
            return (
              <g
                key={l.name}
                role="button"
                tabIndex={0}
                aria-label={`${l.name}: ${l.op}, shape ${l.label ?? l.dims.join("×")}`}
                onMouseEnter={() => {
                  setTip(i);
                  if (!sweeping) setSel(i);
                }}
                onMouseLeave={() => setTip(null)}
                onFocus={() => {
                  setTip(i);
                  setSel(i);
                }}
                onBlur={() => setTip(null)}
                onClick={() => setSel(i)}
                className="cursor-pointer focus:outline-hidden"
              >
                <rect x={cx(i) - slotW / 2} y={0} width={slotW} height={H} fill="transparent" />
                <g style={{ animationDelay: `${i * 80}ms` }} className="animate-fade-up">
                  <g style={{ opacity: on ? 1 : 0.4 }} className="transition-opacity duration-300">
                    {g.bar ? (
                      <rect x={g.x} y={g.top} width={g.w} height={g.h} rx="3" fill={l.color} />
                    ) : (
                      Array.from({ length: g.slices }, (_, s) => <path key={s} d={slicePath(g, s)} fill={l.color} fillOpacity={0.35 + (0.65 * (s + 1)) / g.slices} stroke="#fff" strokeWidth="1" />)
                    )}
                  </g>
                  <text x={cx(i)} y={H - 38} textAnchor="middle" className={`text-[11px] transition-colors ${on ? "fill-gray-900 font-medium" : "fill-gray-600"}`}>
                    {l.name}
                  </text>
                  <text x={cx(i)} y={H - 22} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">
                    {l.label ?? l.dims.join("×")}
                  </text>
                </g>
              </g>
            );
          })}
          <g key={cur} className="pointer-events-none animate-fade-in">
            {links()}
          </g>
        </svg>
      </div>
      {tip !== null && (
        // Opens below the labels, so it never runs under the sticky header above the strip
        <div
          role="status"
          className="pointer-events-none absolute z-20 animate-fade-in rounded-md bg-white px-2.5 py-1.5 text-xs text-gray-700 shadow-lg ring-1 ring-black/10"
          style={{ left: cx(tip) - scroll, top: H - 10, transform: `translateX(${tip < 2 ? "-24px" : tip > n - 3 ? "calc(-100% + 24px)" : "-50%"})` }}
        >
          <div className="w-64 space-y-1 whitespace-normal">
            <p className="font-medium text-gray-900">{layers[tip].name}</p>
            <p className="leading-snug text-gray-600">{layers[tip].about ?? LAYER_ABOUT[layers[tip].name] ?? layers[tip].op}</p>
            <div className="border-t border-gray-100 pt-1">
              <TooltipRow color={layers[tip].color} label="Shape" value={layers[tip].label ?? layers[tip].dims.join("×")} />
            </div>
          </div>
        </div>
      )}
      </div>
      <div key={cur} className="mt-1 grid animate-fade-in gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <div className="sm:col-span-2">
          <p className="text-xs text-gray-500">Tensor</p>
          <p className="text-gray-900">{layer.name}</p>
          <p className="text-xs text-gray-500">{layer.op}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Shape</p>
          <p className="tabular-nums text-gray-900">{layer.label ?? layer.dims.join("×")}</p>
          <p className="text-xs text-gray-500">{layer.count ?? (symbolic(layer.label) ? "Size depends on the symbols" : `${values(layer.dims).toLocaleString()} ${values(layer.dims) === 1 ? "value" : "values"}`)}</p>
        </div>
        {layer.params !== undefined ? (
          <div>
            <p className="text-xs text-gray-500">Parameters</p>
            <p className="tabular-nums text-gray-900">{fmtParams(layer.params)}</p>
            <p className="text-xs text-gray-500">{layer.note ?? "in the step that makes this tensor"}</p>
          </div>
        ) : (
          <div>
            <p className="text-xs text-gray-500">Note</p>
            <p className="text-xs text-gray-700">{layer.note ?? "No learned parameters in this step"}</p>
          </div>
        )}
      </div>
    </section>
  );
}
