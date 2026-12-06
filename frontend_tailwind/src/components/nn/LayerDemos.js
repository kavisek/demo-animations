"use client";

// Building blocks: a fully connected network you can run and train, and a sliding convolution kernel.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChartCard, Pills, useWidth } from "@/components/charts/chartKit";
import { Button, GRAD, NEG, POS, Stepper, Swatch, diverging, fmt, hash, inkOn, mix } from "@/components/nn/nnKit";

// --- Feedforward network -----------------------------------------------------
const INPUTS = [0.9, -0.6, 0.4, 0.75, -0.3, 0.55];
const TARGETS = [0.8, -0.7, 0.5, -0.4, 0.6, -0.5];
const STEP_MS = 650;
const LR = 0.6;
const R = 14;

// Weights start from a hash of their position, and training stores updated values as overrides
function makeParams(overrides) {
  return {
    w: (l, i, j) => overrides[`w${l}.${i}.${j}`] ?? (hash(l, i, j) * 2 - 1) * 1.1,
    b: (l, j) => overrides[`b${l}.${j}`] ?? (hash(l, j, 7) * 2 - 1) * 0.3,
  };
}

function forward(sizes, p) {
  const acts = [INPUTS.slice(0, sizes[0])];
  const zs = [acts[0]];
  for (let l = 1; l < sizes.length; l++) {
    const z = Array.from({ length: sizes[l] }, (_, j) => acts[l - 1].reduce((s, a, i) => s + a * p.w(l, i, j), p.b(l, j)));
    zs.push(z);
    acts.push(z.map(Math.tanh));
  }
  return { acts, zs };
}

// ∂loss/∂z for every neuron (mean squared error, tanh activations)
function backward(sizes, p, acts) {
  const L = sizes.length;
  const out = acts[L - 1];
  const deltas = Array(L).fill(null);
  deltas[L - 1] = out.map((a, j) => ((2 * (a - TARGETS[j])) / out.length) * (1 - a * a));
  for (let l = L - 2; l >= 1; l--) {
    deltas[l] = acts[l].map((a, i) => deltas[l + 1].reduce((s, d, j) => s + d * p.w(l + 1, i, j), 0) * (1 - a * a));
  }
  return deltas;
}

const lossOf = (acts) => {
  const out = acts[acts.length - 1];
  return out.reduce((s, a, j) => s + (a - TARGETS[j]) ** 2, 0) / out.length;
};

const layerName = (l, L) => (l === 0 ? "Input" : l === L - 1 ? "Output" : `Hidden ${l}`);

export function MlpDemo() {
  const [ref, width] = useWidth();
  const [sizes, setSizes] = useState([3, 5, 4, 2]);
  const [overrides, setOverrides] = useState({});
  const [lit, setLit] = useState(0); // layers 0..lit show their activations
  const [gradFrom, setGradFrom] = useState(Infinity); // layers ≥ gradFrom show their gradients
  const [active, setActive] = useState(null); // the step whose signals are moving: { dir, layer, key }
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState([]);
  const [hover, setHover] = useState(null); // [layer, neuron]
  const timers = useRef([]);
  const runRef = useRef(null);

  const p = useMemo(() => makeParams(overrides), [overrides]);
  const { acts, zs } = useMemo(() => forward(sizes, p), [sizes, p]);
  const deltas = useMemo(() => backward(sizes, p, acts), [sizes, p, acts]);
  const loss = lossOf(acts);
  const L = sizes.length;

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
  };

  // Steps a forward pass (and, when training, a backward pass and an update) layer by layer
  function run(train) {
    clearTimers();
    const steps = [];
    for (let l = 1; l < L; l++) steps.push({ dir: "fwd", layer: l });
    if (train) for (let l = L - 1; l >= 1; l--) steps.push({ dir: "bwd", layer: l });
    const later = (ms, fn) => timers.current.push(setTimeout(fn, ms));
    setRunning(true);
    setLit(0);
    setGradFrom(Infinity);
    steps.forEach((s, k) =>
      later(k * STEP_MS + 60, () => {
        setActive({ ...s, key: k });
        if (s.dir === "fwd") setLit(s.layer);
        else setGradFrom(s.layer);
      }),
    );
    later(steps.length * STEP_MS + 60, () => {
      setActive(null);
      setRunning(false);
      if (!train) return;
      // Gradient descent: move every weight and bias a little against its gradient
      const next = { ...overrides };
      for (let l = 1; l < L; l++) {
        for (let j = 0; j < sizes[l]; j++) {
          next[`b${l}.${j}`] = p.b(l, j) - LR * deltas[l][j];
          for (let i = 0; i < sizes[l - 1]; i++) next[`w${l}.${i}.${j}`] = p.w(l, i, j) - LR * deltas[l][j] * acts[l - 1][i];
        }
      }
      setOverrides(next);
      setGradFrom(Infinity);
      setHistory((h) => [...(h.length ? h : [loss]), lossOf(forward(sizes, makeParams(next)).acts)]);
    });
  }

  useEffect(() => {
    runRef.current = run;
  });

  // Run one forward pass once the network has drawn itself in
  useEffect(() => {
    const list = timers.current;
    const t = setTimeout(() => runRef.current(false), 1000);
    return () => {
      clearTimeout(t);
      list.forEach(clearTimeout);
    };
  }, []);

  function resize(next) {
    setSizes(next);
    setLit(Infinity);
    setGradFrom(Infinity);
    setHistory([]);
    setHover(null);
  }

  const H = 300;
  const top = 34;
  const bottom = 10;
  const m = { l: 44, r: 96 };
  const colX = (l) => m.l + (l * (width - m.l - m.r)) / (L - 1);
  const nodeY = (l, j) => {
    const n = sizes[l];
    const gap = Math.min(50, (H - top - bottom) / n);
    return (top + H - bottom) / 2 + (j - (n - 1) / 2) * gap;
  };

  const edges = [];
  for (let l = 1; l < L; l++)
    for (let i = 0; i < sizes[l - 1]; i++) for (let j = 0; j < sizes[l]; j++) edges.push({ l, i, j, w: p.w(l, i, j) });
  const touches = (e) => !hover || (e.l === hover[0] && e.j === hover[1]) || (e.l - 1 === hover[0] && e.i === hover[1]);

  const params = sizes.map((n, l) => (l === 0 ? 0 : sizes[l - 1] * n + n));
  const losses = history.length ? history : [loss];

  return (
    <ChartCard
      title="Fully connected network"
      subtitle="Each neuron computes tanh(Σ weight × input + bias). Hover a neuron to inspect it."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Button primary icon="play" onClick={() => run(false)} disabled={running}>
            Forward pass
          </Button>
          <Button icon="refresh" onClick={() => run(true)} disabled={running}>
            Train step
          </Button>
          <span className="ml-2 text-xs text-gray-500">Hidden layers</span>
          <Stepper
            label="hidden layers"
            value={L - 2}
            min={1}
            max={4}
            disabled={running}
            onChange={(v) => resize(v > L - 2 ? [...sizes.slice(0, -1), 4, sizes[L - 1]] : [...sizes.slice(0, -2), sizes[L - 1]])}
          />
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={POS} label="Positive" />
          <Swatch color={NEG} label="Negative" />
          <Swatch color={GRAD} label="Gradient" ring />
        </div>
      }
      table={{
        columns: ["Layer", "Units", "Activation", "Parameters"],
        rows: [
          ...sizes.map((n, l) => [layerName(l, L), n, l === 0 ? "—" : "tanh", params[l].toLocaleString()]),
          ["Total", sizes.reduce((s, n) => s + n, 0), "", params.reduce((s, n) => s + n, 0).toLocaleString()],
        ],
      }}
    >
      <div ref={ref} className="relative">
        <svg width={width} height={H} className="block" role="img" aria-label={`Neural network with layer sizes ${sizes.join(", ")}`} onMouseLeave={() => setHover(null)}>
          {sizes.map((_, l) => (
            <text key={l} x={colX(l)} y={14} textAnchor="middle" className="fill-gray-500 text-[11px]">
              {layerName(l, L)}
            </text>
          ))}

          {edges.map((e) => (
            <line
              key={`${e.l}.${e.i}.${e.j}`}
              x1={colX(e.l - 1)}
              y1={nodeY(e.l - 1, e.i)}
              x2={colX(e.l)}
              y2={nodeY(e.l, e.j)}
              pathLength="1"
              stroke={e.w < 0 ? NEG : POS}
              style={{
                strokeWidth: 0.6 + Math.min(3.4, Math.abs(e.w) * 2.2),
                opacity: touches(e) ? (hover ? 0.9 : 0.45) : 0.06,
                animationDelay: `${(e.l - 1) * 160}ms`,
              }}
              className="animate-draw transition-[stroke-width,opacity] duration-500 [stroke-dasharray:1]"
            />
          ))}

          {/* Signals: a dash runs along every edge into the layer being computed */}
          {active &&
            edges
              .filter((e) => e.l === active.layer)
              .map((e) => (
                <line
                  key={`s${active.key}.${e.i}.${e.j}`}
                  x1={colX(e.l - 1)}
                  y1={nodeY(e.l - 1, e.i)}
                  x2={colX(e.l)}
                  y2={nodeY(e.l, e.j)}
                  pathLength="1"
                  strokeDasharray="0.14 1"
                  strokeLinecap="round"
                  strokeWidth="2.5"
                  stroke={active.dir === "fwd" ? "#374151" : GRAD}
                  style={{ animationDirection: active.dir === "bwd" ? "reverse" : "normal" }}
                  className="pointer-events-none animate-signal"
                />
              ))}

          {sizes.map((n, l) =>
            Array.from({ length: n }, (_, j) => {
              const shown = l <= lit;
              const a = acts[l][j];
              const g = l >= gradFrom && deltas[l] ? deltas[l][j] : null;
              // Fill in as the signal arrives, not when the step starts
              const delay = active?.dir === "fwd" && active.layer === l ? STEP_MS * 0.6 : 0;
              return (
                <g
                  key={`${l}.${j}`}
                  style={{ transform: `translate(${colX(l)}px, ${nodeY(l, j)}px)` }}
                  className="cursor-default transition-transform duration-500 ease-ios"
                  onMouseEnter={() => setHover([l, j])}
                >
                  <g style={{ animationDelay: `${l * 160}ms`, transformBox: "fill-box", transformOrigin: "center" }} className="animate-hud-in">
                    <circle
                      r={R + 4}
                      fill="none"
                      stroke={GRAD}
                      style={{ strokeWidth: g == null ? 0 : 1 + Math.min(6, Math.abs(g) * 14), opacity: g == null ? 0 : 0.85 }}
                      className="transition-all duration-300"
                    />
                    <circle
                      r={R}
                      fill={shown ? diverging(a) : "#fff"}
                      stroke={hover?.[0] === l && hover?.[1] === j ? "#111827" : shown ? "#fff" : "#d1d5db"}
                      strokeWidth="1.5"
                      style={{ transitionDelay: `${delay}ms` }}
                      className="transition-[fill,stroke] duration-300"
                    />
                    {shown && (
                      <text
                        key={`${lit}.${a.toFixed(2)}`}
                        textAnchor="middle"
                        dy="0.34em"
                        fill={inkOn(a)}
                        style={{ animationDelay: `${delay}ms` }}
                        className="pointer-events-none animate-fade-in text-[9px] font-medium tabular-nums"
                      >
                        {fmt(a)}
                      </text>
                    )}
                    {l === 0 && (
                      <text x={-R - 6} textAnchor="end" dy="0.32em" className="fill-gray-500 text-[11px]">
                        x{j + 1}
                      </text>
                    )}
                    {l === L - 1 && (
                      <text x={R + 8} dy="0.32em" className="fill-gray-500 text-[10px] tabular-nums">
                        target {fmt(TARGETS[j])}
                      </text>
                    )}
                  </g>
                </g>
              );
            }),
          )}
        </svg>

        {/* Width of each layer */}
        <div className="relative h-8">
          {sizes.map((n, l) => (
            <div key={l} className="absolute -translate-x-1/2 transition-[left] duration-500 ease-ios" style={{ left: colX(l) }}>
              <Stepper
                label={`${layerName(l, L)} units`}
                value={n}
                min={1}
                max={l === 0 ? INPUTS.length : l === L - 1 ? TARGETS.length : 6}
                disabled={running}
                onChange={(v) => resize(sizes.map((s, k) => (k === l ? v : s)))}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 pt-3 text-xs">
        <div className="min-h-9 min-w-0 flex-1">
          {hover ? (
            <NeuronInfo l={hover[0]} j={hover[1]} L={L} z={zs[hover[0]][hover[1]]} a={acts[hover[0]][hover[1]]} b={hover[0] ? p.b(hover[0], hover[1]) : null} g={deltas[hover[0]]?.[hover[1]]} />
          ) : (
            <p className="text-gray-500">
              <span className="font-medium text-gray-700">Forward pass</span> sends the inputs through the network.{" "}
              <span className="font-medium text-gray-700">Train step</span> also sends the error back and nudges every weight.
            </p>
          )}
        </div>
        <LossSpark values={losses} />
      </div>
    </ChartCard>
  );
}

function NeuronInfo({ l, j, L, z, a, b, g }) {
  const stats =
    l === 0
      ? [["input", fmt(a)]]
      : [
          ["bias", fmt(b)],
          ["z", fmt(z)],
          ["tanh(z)", fmt(a)],
          ["∂loss/∂z", fmt(g, 3)],
        ];
  return (
    <div className="flex animate-fade-in flex-wrap items-baseline gap-x-4 gap-y-1">
      <span className="text-sm font-medium text-gray-900">
        {layerName(l, L)} · neuron {j + 1}
      </span>
      {stats.map(([k, v]) => (
        <span key={k} className="flex items-baseline gap-1.5">
          <span className="text-gray-500">{k}</span>
          <span className="font-mono tabular-nums text-gray-900">{v}</span>
        </span>
      ))}
    </div>
  );
}

function LossSpark({ values }) {
  const W = 120;
  const H = 30;
  const max = Math.max(...values) || 1;
  const x = (i) => (values.length < 2 ? W : (i / (values.length - 1)) * W);
  const y = (v) => 3 + (1 - v / max) * (H - 6);
  const last = values[values.length - 1];
  return (
    <div className="flex items-center gap-3">
      <svg width={W} height={H} className="overflow-visible" aria-hidden="true">
        <line x1="0" x2={W} y1={H - 3} y2={H - 3} stroke="#e5e7eb" />
        {values.length > 1 && (
          <path d={values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} fill="none" stroke={GRAD} strokeWidth="1.5" strokeLinejoin="round" />
        )}
        <circle key={values.length} cx={x(values.length - 1)} cy={y(last)} r="3" fill={GRAD} style={{ transformBox: "fill-box", transformOrigin: "center" }} className="animate-hud-in" />
      </svg>
      <div className="text-right">
        <p className="text-gray-500">{values.length > 1 ? `Loss after ${values.length - 1} step${values.length > 2 ? "s" : ""}` : "Loss"}</p>
        <p key={last} className="animate-pop-in font-mono text-sm tabular-nums text-gray-900">{last.toFixed(4)}</p>
      </div>
    </div>
  );
}

// --- Convolution kernel ------------------------------------------------------
// A 7×7 handwritten "7"
const IMAGE = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 1, 1, 1, 0],
  [0, 0, 0, 0, 0.5, 1, 0],
  [0, 0, 0, 0.5, 1, 0, 0],
  [0, 0, 0.5, 1, 0, 0, 0],
  [0, 0, 1, 0.5, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
];
const N = IMAGE.length;
const K = 3;
const CELL = 30;
const KERNELS = {
  "Vertical edge": [[1, 0, -1], [1, 0, -1], [1, 0, -1]],
  "Horizontal edge": [[1, 1, 1], [0, 0, 0], [-1, -1, -1]],
  Sharpen: [[0, -1, 0], [-1, 5, -1], [0, -1, 0]],
  Blur: [[1, 2, 1], [2, 4, 2], [1, 2, 1]].map((r) => r.map((v) => v / 16)),
};

const short = (v) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(3))).replace("-", "−");
const term = (v) => (v < 0 ? `(${short(v)})` : short(v));

export function ConvolutionDemo() {
  const [kernelName, setKernelName] = useState("Vertical edge");
  const [padding, setPadding] = useState("No padding");
  const [stride, setStride] = useState("Stride 1");
  const [pos, setPos] = useState(0); // output cells 0..pos are computed
  const [playing, setPlaying] = useState(true);

  const kernel = KERNELS[kernelName];
  const pad = padding === "Zero padding" ? 1 : 0;
  const s = stride === "Stride 2" ? 2 : 1;
  const size = N + 2 * pad;
  const out = Math.floor((size - K) / s) + 1;
  const total = out * out;
  const pixel = (r, c) => (r < pad || c < pad || r >= N + pad || c >= N + pad ? 0 : IMAGE[r - pad][c - pad]);
  const origin = (k) => [Math.floor(k / out) * s, (k % out) * s];
  const values = Array.from({ length: total }, (_, k) => {
    const [r0, c0] = origin(k);
    let v = 0;
    for (let dr = 0; dr < K; dr++) for (let dc = 0; dc < K; dc++) v += pixel(r0 + dr, c0 + dc) * kernel[dr][dc];
    return v;
  });
  const max = Math.max(1, ...values.map(Math.abs));
  const kMax = Math.max(...kernel.flat().map(Math.abs));

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setPos((p) => (p >= total ? 0 : p + 1)), pos >= total ? 1800 : 600);
    return () => clearTimeout(t);
  }, [playing, pos, total]);

  const change = (setter) => (v) => {
    setter(v);
    setPos(0);
  };

  const done = pos >= total;
  const cur = Math.min(pos, total - 1);
  const [wr, wc] = origin(cur);
  const inWindow = (r, c) => !done && r >= wr && r < wr + K && c >= wc && c < wc + K;
  const terms = [];
  for (let dr = 0; dr < K; dr++) for (let dc = 0; dc < K; dc++) terms.push(`${term(pixel(wr + dr, wc + dc))}×${term(kernel[dr][dc])}`);

  return (
    <ChartCard
      title={`${K}×${K} convolution`}
      subtitle={`${N}×${N} input → ${out}×${out} feature map`}
      controls={<Pills label="Kernel" options={Object.keys(KERNELS)} value={kernelName} onChange={change(setKernelName)} />}
      legend={
        <div className="flex flex-wrap items-center gap-2">
          <Pills label="Padding" options={["No padding", "Zero padding"]} value={padding} onChange={change(setPadding)} />
          <Pills label="Stride" options={["Stride 1", "Stride 2"]} value={stride} onChange={change(setStride)} />
        </div>
      }
    >
      <div className="flex flex-wrap items-start justify-center gap-x-10 gap-y-6">
        <Panel label="Input">
          <div className="relative" style={{ width: size * CELL, height: size * CELL }}>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${size}, ${CELL}px)` }}>
              {Array.from({ length: size * size }, (_, k) => {
                const r = Math.floor(k / size);
                const c = k % size;
                const padded = r < pad || c < pad || r >= N + pad || c >= N + pad;
                const v = pixel(r, c);
                return (
                  <div
                    key={k}
                    style={{ height: CELL, background: padded ? "#fff" : mix("#ffffff", "#1f2937", v) }}
                    className={`flex animate-fade-in items-center justify-center text-[10px] tabular-nums ${padded ? "border border-dashed border-gray-300 text-gray-300" : "border border-gray-200/70"} ${v > 0.55 ? "text-white" : "text-gray-500"}`}
                  >
                    {(padded || inWindow(r, c)) && short(v)}
                  </div>
                );
              })}
            </div>
            {/* The kernel window: slides over the input, with its weights in each corner */}
            <div
              className={`pointer-events-none absolute grid grid-cols-3 rounded-sm border-2 border-blue-600 bg-blue-500/10 transition-[left,top,opacity] duration-300 ease-out ${done ? "opacity-0" : ""}`}
              style={{ left: wc * CELL, top: wr * CELL, width: K * CELL, height: K * CELL }}
            >
              {kernel.flat().map((w, i) => (
                <span key={i} className="pr-0.5 text-right text-[8px] font-medium leading-tight text-blue-700">
                  ×{short(w)}
                </span>
              ))}
            </div>
          </div>
        </Panel>

        <Panel label="Kernel">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${K}, ${CELL + 6}px)` }}>
            {kernel.flat().map((w, i) => (
              <div
                key={`${kernelName}${i}`}
                style={{ height: CELL + 6, background: diverging(w, kMax), color: inkOn(w, kMax), animationDelay: `${i * 30}ms` }}
                className="flex animate-pop-in items-center justify-center border border-white text-[11px] font-medium tabular-nums"
              >
                {short(w)}
              </div>
            ))}
          </div>
        </Panel>

        <Panel label="Feature map">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${out}, ${CELL}px)` }}>
            {values.map((v, k) => {
              const shown = k <= pos;
              return (
                <button
                  key={`${kernelName}${padding}${stride}${k}`}
                  type="button"
                  aria-label={`Output ${Math.floor(k / out) + 1}, ${(k % out) + 1}: ${fmt(v)}`}
                  onClick={() => {
                    setPlaying(false);
                    setPos(k);
                  }}
                  style={{ height: CELL, background: shown ? diverging(v, max) : "#fff", color: shown ? inkOn(v, max) : undefined }}
                  className={`flex items-center justify-center text-[10px] font-medium tabular-nums transition-colors duration-300 ${
                    shown ? "border border-white" : "border border-dashed border-gray-200 hover:bg-gray-50"
                  } ${k === pos && !done ? "relative z-10 ring-2 ring-blue-600" : ""}`}
                >
                  {shown && fmt(v, 1)}
                </button>
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
        <p key={done ? "done" : cur} className="min-w-0 flex-1 animate-fade-in font-mono text-xs leading-relaxed text-gray-600">
          {done ? (
            <span className="font-sans">Feature map complete. Click any output cell to see how it was computed.</span>
          ) : (
            <>
              {terms.join(" + ")} = <span className="font-medium text-gray-900">{fmt(values[cur])}</span>
            </>
          )}
        </p>
        <div className="flex items-center gap-2">
          <Button icon={playing ? "pause" : "play"} onClick={() => setPlaying((v) => !v)}>
            {playing ? "Pause" : "Play"}
          </Button>
          <Button
            icon="skip-next"
            onClick={() => {
              setPlaying(false);
              setPos((p) => (p >= total ? 0 : p + 1));
            }}
          >
            Step
          </Button>
        </div>
      </div>
    </ChartCard>
  );
}

function Panel({ label, children }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      {children}
      <figcaption className="text-xs text-gray-500">{label}</figcaption>
    </figure>
  );
}
