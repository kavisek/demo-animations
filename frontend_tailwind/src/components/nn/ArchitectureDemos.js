"use client";

// Architectures: a small CNN drawn as stacks of feature maps, and a U-Net with its skip connections.
import { useEffect, useRef, useState } from "react";
import { ChartCard, Pills, Tooltip, TooltipRow, compact, useWidth } from "@/components/charts/chartKit";
import { Button, LAYER_COLORS, Swatch } from "@/components/nn/nnKit";

// --- CNN feature maps --------------------------------------------------------
// A LeNet-style digit classifier. `k` is the kernel or window size; `rf` the receptive field in input pixels.
const CNN = [
  { name: "Input", kind: "input", shape: [28, 28, 1], params: 0, op: "28×28 grayscale image", rf: 1 },
  { name: "Conv 1", kind: "conv", shape: [26, 26, 8], params: 80, op: "3×3 convolution, 8 filters, ReLU", k: 3, rf: 3 },
  { name: "Pool 1", kind: "pool", shape: [13, 13, 8], params: 0, op: "2×2 max pooling, stride 2", k: 2, rf: 4 },
  { name: "Conv 2", kind: "conv", shape: [11, 11, 16], params: 1168, op: "3×3 convolution, 16 filters, ReLU", k: 3, rf: 8 },
  { name: "Pool 2", kind: "pool", shape: [5, 5, 16], params: 0, op: "2×2 max pooling, stride 2", k: 2, rf: 10 },
  { name: "Flatten", kind: "flatten", shape: [400], params: 0, op: "Reshape 5×5×16 into a vector" },
  { name: "Dense", kind: "dense", shape: [64], params: 25664, op: "Fully connected, ReLU" },
  { name: "Output", kind: "output", shape: [10], params: 650, op: "Fully connected, softmax over 10 digits" },
];
const CNN_PARAMS = CNN.reduce((s, l) => s + l.params, 0);
const MAX_PARAMS = Math.max(...CNN.map((l) => l.params));
const shapeText = (s) => s.join("×");

// Geometry of one layer, centred on x: maps are stacks of skewed slices, vectors are bars
function cnnGeometry(layer, x, cy, slotW) {
  if (layer.shape.length === 1) {
    const h = 24 + 36 * Math.log10(layer.shape[0]);
    return { vector: true, x: x - 8, w: 16, top: cy - h / 2, h };
  }
  const side = 34 + 104 * (layer.shape[0] / 28);
  const slices = Math.min(layer.shape[2], 8);
  const faceW = Math.min(slotW * 0.42, side * 0.42);
  const gap = slices > 1 ? Math.min(5, (slotW * 0.8 - faceW) / (slices - 1)) : 0;
  const x0 = x - (faceW + gap * (slices - 1)) / 2;
  const skew = faceW * 0.5;
  // Point on the front slice: u across its width, v down its height (both 0–1)
  const front = x0 + gap * (slices - 1);
  const at = (u, v) => [front + u * faceW, cy - side / 2 + v * side + skew / 2 - u * skew];
  return { vector: false, side, slices, faceW, gap, x0, skew, at };
}

function slicePath(g, i, cy) {
  const xs = g.x0 + i * g.gap;
  const t = cy - g.side / 2;
  const b = cy + g.side / 2;
  return `M${xs},${t + g.skew / 2} L${xs + g.faceW},${t - g.skew / 2} L${xs + g.faceW},${b - g.skew / 2} L${xs},${b + g.skew / 2} Z`;
}

export function CnnDemo() {
  const [ref, width] = useWidth();
  const [sel, setSel] = useState(3);
  const [sweeping, setSweeping] = useState(false);
  const timers = useRef([]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);

  function sweep() {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    setSweeping(true);
    CNN.forEach((_, i) => timers.current.push(setTimeout(() => setSel(i), i * 480)));
    timers.current.push(setTimeout(() => setSweeping(false), CNN.length * 480));
  }

  const H = 250;
  const cy = 104;
  const slotW = (width - 16) / CNN.length;
  const cx = (i) => 8 + slotW * (i + 0.5);
  const geo = CNN.map((l, i) => cnnGeometry(l, cx(i), cy, slotW));
  const layer = CNN[sel];

  // Lines from the region of the previous layer that feeds one value of the selected layer
  function projection() {
    if (sel === 0) return null;
    const a = geo[sel - 1];
    const b = geo[sel];
    const prev = CNN[sel - 1];
    if (!a.vector && !b.vector) {
      const du = layer.k / prev.shape[0];
      const [u, v] = [0.3, 0.3];
      const corners = [a.at(u, v), a.at(u + du, v), a.at(u + du, v + du), a.at(u, v + du)];
      const target = b.at(u + du / 2, v + du / 2);
      return (
        <>
          <path d={`M${corners.map((p) => p.join(",")).join(" L")} Z`} fill="#111827" fillOpacity="0.25" stroke="#111827" strokeWidth="1.2" />
          {corners.map((p, i) => (
            <line key={i} x1={p[0]} y1={p[1]} x2={target[0]} y2={target[1]} stroke="#111827" strokeWidth="1" strokeDasharray="3 3" className="animate-march" />
          ))}
          <circle cx={target[0]} cy={target[1]} r="3" fill="#111827" />
        </>
      );
    }
    // Into a vector: every value of the previous layer feeds every unit
    const from = a.vector
      ? [0, 0.25, 0.5, 0.75, 1].map((t) => [a.x + a.w, a.top + t * a.h])
      : [a.at(1, 0), a.at(1, 0.5), a.at(1, 1)];
    const to = [0.15, 0.5, 0.85].map((t) => [b.x, b.top + t * b.h]);
    return from.flatMap((f, i) =>
      to.map((t, j) => <line key={`${i}.${j}`} x1={f[0]} y1={f[1]} x2={t[0]} y2={t[1]} stroke="#111827" strokeOpacity="0.5" strokeDasharray="3 3" className="animate-march" />),
    );
  }

  return (
    <ChartCard
      title="Digit classifier (LeNet-style CNN)"
      subtitle="Hover or click a layer to see what feeds it"
      controls={
        <Button primary icon="play" onClick={sweep} disabled={sweeping}>
          Forward pass
        </Button>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          {[
            ["conv", "Convolution"],
            ["pool", "Pooling"],
            ["dense", "Fully connected"],
            ["output", "Output"],
          ].map(([k, label]) => (
            <Swatch key={k} color={LAYER_COLORS[k]} label={label} />
          ))}
        </div>
      }
      table={{
        columns: ["Layer", "Operation", "Output shape", "Parameters"],
        rows: [...CNN.map((l) => [l.name, l.op, shapeText(l.shape), l.params.toLocaleString()]), ["Total", "", "", CNN_PARAMS.toLocaleString()]],
      }}
    >
      <div ref={ref}>
        <svg width={width} height={H} className="block" role="img" aria-label="Convolutional network: feature maps shrink in size and grow in depth, then flatten into fully connected layers">
          {CNN.map((l, i) => {
            const g = geo[i];
            const color = LAYER_COLORS[l.kind];
            const on = i === sel;
            return (
              <g
                key={l.name}
                role="button"
                tabIndex={0}
                aria-label={`${l.name}: ${l.op}, output ${shapeText(l.shape)}`}
                onMouseEnter={() => !sweeping && setSel(i)}
                onFocus={() => setSel(i)}
                onClick={() => setSel(i)}
                className="cursor-pointer focus:outline-hidden"
              >
                <rect x={cx(i) - slotW / 2} y={0} width={slotW} height={H} fill="transparent" />
                <g style={{ animationDelay: `${i * 90}ms` }} className="animate-fade-up">
                  <g style={{ opacity: on ? 1 : 0.4 }} className="transition-opacity duration-300">
                    {g.vector ? (
                      <rect x={g.x} y={g.top} width={g.w} height={g.h} rx="3" fill={color} />
                    ) : (
                      Array.from({ length: g.slices }, (_, s) => (
                        <path key={s} d={slicePath(g, s, cy)} fill={color} fillOpacity={0.35 + (0.65 * (s + 1)) / g.slices} stroke="#fff" strokeWidth="1" />
                      ))
                    )}
                  </g>
                  <text x={cx(i)} y={H - 36} textAnchor="middle" className={`text-[11px] transition-colors ${on ? "fill-gray-900 font-medium" : "fill-gray-600"}`}>
                    {l.name}
                  </text>
                  {slotW > 60 && (
                    <text x={cx(i)} y={H - 20} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">
                      {shapeText(l.shape)}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
          <g key={sel} className="pointer-events-none animate-fade-in">
            {projection()}
          </g>
        </svg>
      </div>

      <div key={sel} className="mt-2 grid animate-fade-in gap-x-6 gap-y-3 border-t border-gray-100 pt-4 text-sm sm:grid-cols-4">
        <Fact label="Layer" value={layer.name} sub={layer.op} wide />
        <Fact label="Output shape" value={shapeText(layer.shape)} sub={`${layer.shape.reduce((a, b) => a * b, 1).toLocaleString()} values`} />
        <Fact
          label={layer.rf ? "Receptive field" : "Parameters"}
          value={layer.rf ? `${layer.rf}×${layer.rf} px` : layer.params.toLocaleString()}
          sub={layer.rf ? "of the input each value sees" : `${((layer.params / CNN_PARAMS) * 100).toFixed(1)}% of the model`}
        />
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Where the {CNN_PARAMS.toLocaleString()} parameters are</h3>
        <ul className="space-y-1.5">
          {CNN.filter((l) => l.params).map((l, i) => (
            <li key={l.name} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-3 text-xs">
              <span className="text-gray-600">{l.name}</span>
              <span className="h-3 rounded-xs bg-gray-100">
                <span
                  className="block h-full origin-left animate-grow-x rounded-xs"
                  style={{ width: `${Math.max(0.6, (l.params / MAX_PARAMS) * 100)}%`, background: LAYER_COLORS[l.kind], animationDelay: `${600 + i * 120}ms` }}
                />
              </span>
              <span className="text-right tabular-nums text-gray-900">{compact(l.params)}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

function Fact({ label, value, sub, wide }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

// --- U-Net -------------------------------------------------------------------
const LEVELS = [
  { res: 128, ch: 64 },
  { res: 64, ch: 128 },
  { res: 32, ch: 256 },
  { res: 16, ch: 512 },
];
const BOTTOM = { res: 8, ch: 1024 };
const bw = (ch) => 8 * Math.log2(ch / 16); // block width grows with channel count
const bh = (res) => 14 + 38 * Math.sqrt(res / 128); // block height grows with resolution
const ENC = LAYER_COLORS.conv;
const DEC = LAYER_COLORS.dense;

export function UNetDemo() {
  const [ref, width] = useWidth();
  const [mode, setMode] = useState("U-Net");
  const [ready, setReady] = useState(false); // skips draw in after the blocks
  const [hover, setHover] = useState(null);
  const skips = mode === "U-Net" && ready;

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 1300);
    return () => clearTimeout(t);
  }, []);

  const H = 320;
  const margin = 20;
  const outW = 10;
  const stepX = Math.max(18, (width / 2 - margin - outW - 24 - bw(BOTTOM.ch) / 2) / 4);
  const rowY = (k) => 36 + k * 62;
  const encLeft = (k) => margin + k * stepX;
  const decRight = (k) => width - margin - outW - 16 - k * stepX;

  const blocks = [
    ...LEVELS.map((l, k) => ({ id: `enc${k}`, name: `Encoder ${k + 1}`, kind: "enc", k, ...l, order: k })),
    { id: "mid", name: "Bottleneck", kind: "mid", k: 4, ...BOTTOM, order: 4 },
    ...LEVELS.map((l, k) => ({ id: `dec${k}`, name: `Decoder ${k + 1}`, kind: "dec", k, ...l, order: 8 - k })),
  ];
  const geo = (b) => {
    const h = bh(b.res);
    const top = rowY(b.k) - h / 2;
    if (b.kind === "enc") return { left: encLeft(b.k), top, h, w: bw(b.ch), skipW: 0 };
    if (b.kind === "mid") return { left: width / 2 - bw(b.ch) / 2, top, h, w: bw(b.ch), skipW: 0 };
    const skipW = skips ? bw(b.ch) : 0;
    return { left: decRight(b.k) - bw(b.ch) - skipW, top, h, w: bw(b.ch), skipW };
  };
  const center = (b) => {
    const g = geo(b);
    return b.kind === "dec" ? decRight(b.k) - g.w / 2 : g.left + g.w / 2;
  };
  const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
  const down = [0, 1, 2, 3].map((k) => [byId[`enc${k}`], k < 3 ? byId[`enc${k + 1}`] : byId.mid]);
  const up = [0, 1, 2, 3].map((k) => [k < 3 ? byId[`dec${k + 1}`] : byId.mid, byId[`dec${k}`]]);

  const channels = (b) => (b.kind === "dec" ? (skips ? `${b.ch} + ${b.ch} → ${b.ch}` : `${b.ch} → ${b.ch}`) : String(b.ch));

  return (
    <ChartCard
      title="Segmentation network: 128×128 image in, per-pixel mask out"
      subtitle="Block height is resolution; block width is channel count"
      controls={<Pills label="Architecture" options={["U-Net", "Autoencoder"]} value={mode} onChange={setMode} />}
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={ENC} label="Encoder" />
          <Swatch color={LAYER_COLORS.bottleneck} label="Bottleneck" />
          <Swatch color={DEC} label="Decoder" />
          <Swatch color="#a9c9ef" label="Copied by skip" />
        </div>
      }
      table={{
        columns: ["Block", "Resolution", "Channels"],
        rows: [...[...blocks].sort((a, b) => a.order - b.order).map((b) => [b.name, `${b.res}×${b.res}`, channels(b)]), ["Output", "128×128", "2 (1×1 conv)"]],
      }}
    >
      <div ref={ref} className="relative" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        <svg width={width} height={H} className="pointer-events-none absolute inset-0" aria-hidden="true">
          <defs>
            {[
              ["unet-down", "#9ca3af"],
              ["unet-up", DEC],
              ["unet-skip", "#374151"],
            ].map(([id, c]) => (
              <marker key={id} id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0,0 L8,4 L0,8 Z" fill={c} />
              </marker>
            ))}
          </defs>
          {down.map(([a, b], i) => (
            <line
              key={a.id}
              x1={center(a)}
              y1={geo(a).top + geo(a).h + 2}
              x2={center(b)}
              y2={geo(b).top - 4}
              stroke="#9ca3af"
              strokeWidth="1.5"
              markerEnd="url(#unet-down)"
              style={{ animationDelay: `${200 + i * 110}ms` }}
              className="animate-fade-in"
            />
          ))}
          {up.map(([a, b], i) => (
            <line
              key={b.id}
              x1={center(a)}
              y1={geo(a).top - 2}
              x2={center(b)}
              y2={geo(b).top + geo(b).h + 4}
              stroke={DEC}
              strokeWidth="1.5"
              markerEnd="url(#unet-up)"
              style={{ animationDelay: `${650 + i * 110}ms` }}
              className="animate-fade-in"
            />
          ))}
          {/* Skip connections: copy encoder features straight across the U */}
          {LEVELS.map((l, k) => {
            const x1 = encLeft(k) + bw(l.ch) + 3;
            const x2 = decRight(k) - 2 * bw(l.ch) - 5;
            return (
              <g
                key={k}
                style={{
                  transform: skips ? "scaleX(1)" : "scaleX(0)",
                  opacity: skips ? 1 : 0,
                  transformOrigin: `${x1}px 0`,
                  transitionDelay: skips ? `${k * 90}ms` : "0ms",
                }}
                className="transition-[transform,opacity] duration-700 ease-ios"
              >
                <line x1={x1} y1={rowY(k)} x2={x2} y2={rowY(k)} stroke="#374151" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#unet-skip)" className="animate-march" />
                {k === 0 && (
                  <text x={(x1 + x2) / 2} y={rowY(k) - 7} textAnchor="middle" className="fill-gray-600 text-[10px]">
                    copy and concatenate
                  </text>
                )}
              </g>
            );
          })}
          <line
            x1={decRight(0) + 2}
            y1={rowY(0)}
            x2={width - margin - outW - 3}
            y2={rowY(0)}
            stroke={DEC}
            strokeWidth="1.5"
            markerEnd="url(#unet-up)"
            style={{ animationDelay: "1100ms" }}
            className="animate-fade-in"
          />
          {LEVELS.map((l, k) => (
            <text key={k} x={4} y={rowY(k) + bh(l.res) / 2 + 12} className="fill-gray-500 text-[10px] tabular-nums">
              {l.res}×{l.res}
            </text>
          ))}
          <text x={width / 2} y={rowY(4) + bh(BOTTOM.res) / 2 + 14} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">
            8×8×1024
          </text>
        </svg>

        {blocks.map((b) => {
          const g = geo(b);
          const color = b.kind === "enc" ? ENC : b.kind === "mid" ? LAYER_COLORS.bottleneck : DEC;
          return (
            <div
              key={b.id}
              role="img"
              aria-label={`${b.name}: ${b.res}×${b.res}, ${channels(b)} channels`}
              onMouseEnter={() => setHover(b)}
              style={{ left: g.left, top: g.top, height: g.h, animationDelay: `${b.order * 110}ms` }}
              className="absolute flex animate-fade-up overflow-hidden rounded-xs shadow-xs transition-[left] duration-700 ease-ios"
            >
              {b.kind === "dec" && <span style={{ width: g.skipW, background: "#a9c9ef" }} className="h-full transition-[width] duration-700 ease-ios" />}
              <span style={{ width: g.w, background: color }} className={`h-full transition-[filter] ${hover === b ? "brightness-110" : ""}`} />
            </div>
          );
        })}
        <div
          style={{ left: width - margin - outW, top: rowY(0) - bh(128) / 2, width: outW, height: bh(128), background: LAYER_COLORS.output, animationDelay: "1100ms" }}
          className="absolute animate-fade-up rounded-xs"
          role="img"
          aria-label="Output: 128×128 mask, 2 classes"
          onMouseEnter={() => setHover({ id: "out", name: "Output", res: 128, kind: "out", k: 0 })}
        />

        {hover && (
          <Tooltip show x={hover.kind === "out" ? width - margin : center(hover)} y={rowY(hover.k) - bh(hover.res) / 2} align={hover.kind === "enc" ? "left" : hover.kind === "mid" ? "center" : "right"}>
            <p className="mb-0.5 font-medium text-gray-900">{hover.name}</p>
            <TooltipRow label="Resolution" value={`${hover.res}×${hover.res}`} />
            <TooltipRow label="Channels" value={hover.kind === "out" ? "2 classes" : channels(hover)} />
            <TooltipRow
              label="Then"
              value={{ enc: "max pool 2×2", mid: "up-conv 2×2", dec: hover.k ? "up-conv 2×2" : "1×1 conv", out: "argmax per pixel" }[hover.kind]}
            />
          </Tooltip>
        )}
      </div>

      <p key={mode} className="mt-3 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        {mode === "U-Net"
          ? "Skip connections copy each encoder's high-resolution features across the U and concatenate them onto the decoder, so fine edges survive the trip through the 8×8 bottleneck."
          : "Without skips, the decoder has to rebuild a 128×128 mask from the 8×8 bottleneck alone, so masks come out blurry around object edges."}
      </p>
    </ChartCard>
  );
}
