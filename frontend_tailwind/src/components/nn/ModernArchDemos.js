"use client";

// Architectures beyond the classic transformer stack:
// - a hybrid Mamba-Transformer mixture-of-experts, laid out like AI21's Jamba
// - a sparse mixture-of-experts transformer, sized like OpenAI's gpt-oss
// - JEPA, Meta's joint-embedding predictive architecture (I-JEPA and V-JEPA)
// - an autoregressive multimodal transformer, the general design behind Claude
// Layouts and sizes are the published ones where they exist. Routing, states, attention
// weights, losses, and generated text are illustrative.
import { useEffect, useRef, useState } from "react";
import { ChartCard, Pills, useWidth } from "@/components/charts/chartKit";
import { Button, LAYER_COLORS, NEUTRAL, Swatch, diverging, hash, hashString, mix } from "@/components/nn/nnKit";
import { Arrow, Box, MaskMatrix, Predictions, useForwardPass } from "@/components/nn/TransformerDemos";
import { ShapeStrip } from "@/components/nn/ShapeStrip";
import { hybridShapes, jepaShapes, multimodalShapes, sparseMoeShapes } from "@/components/nn/shapeSpecs";

const ATTN = LAYER_COLORS.conv;
const MAMBA = LAYER_COLORS.pool;
const MLP = LAYER_COLORS.dense;
const MOE = LAYER_COLORS.bottleneck;
const EMB = LAYER_COLORS.input;
const HEAD = LAYER_COLORS.output;
const SLIDING = mix("#ffffff", LAYER_COLORS.conv, 0.45);

const softmax = (xs) => {
  const m = Math.max(...xs.filter((v) => v !== -Infinity));
  const e = xs.map((v) => (v === -Infinity ? 0 : Math.exp(v - m)));
  const t = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / t);
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A router scores every expert, keeps the top k, and renormalises their gates to sum to 1
function route(key, layer, n, k) {
  // A few experts stand out per token, as with a trained router
  const probs = softmax(Array.from({ length: n }, (_, e) => hashString(key, layer, e, 41) * 3 + hashString(key, layer, e, 42) ** 6 * 6));
  const top = probs
    .map((p, e) => [p, e])
    .sort((a, b) => b[0] - a[0])
    .slice(0, k)
    .map(([, e]) => e);
  const total = top.reduce((s, e) => s + probs[e], 0);
  return { probs, top, gates: Object.fromEntries(top.map((e) => [e, probs[e] / total])) };
}

// --- Shared pieces -----------------------------------------------------------
function ExpertGrid({ n, cols, r, color }) {
  const max = Math.max(...r.probs);
  const labelled = n <= 32;
  return (
    <div className="grid max-w-md gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} role="img" aria-label={`Router picks experts ${r.top.map((e) => e + 1).join(", ")} of ${n}`}>
      {Array.from({ length: n }, (_, e) => {
        const on = r.top.includes(e);
        return (
          <div
            key={e}
            title={`Expert ${e + 1}: router score ${(r.probs[e] * 100).toFixed(1)}%${on ? `, gate ${Math.round(r.gates[e] * 100)}%` : ", not run"}`}
            className={`flex aspect-square items-center justify-center rounded-xs text-[9px] tabular-nums transition-all duration-300 ease-ios ${on ? "font-medium text-white" : "text-gray-500"}`}
            style={{
              background: on ? color : mix(NEUTRAL, color, (0.3 * r.probs[e]) / max),
              boxShadow: on ? "0 0 0 2px #111827" : "none",
              transform: on ? "scale(1.06)" : "scale(1)",
            }}
          >
            {labelled ? (on ? `${Math.round(r.gates[e] * 100)}%` : e + 1) : ""}
          </div>
        );
      })}
    </div>
  );
}

function TokenPicker({ tokens, t, onPick, label = "Token" }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-gray-500">{label}</span>
      {tokens.map((tok, j) => (
        <button
          key={j}
          type="button"
          role="radio"
          aria-checked={t === j}
          onClick={() => onPick(j)}
          className={`rounded-sm px-1.5 py-0.5 text-[11px] transition ${t === j ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
        >
          {tok}
        </button>
      ))}
    </div>
  );
}

function Panel({ title, children, className = "" }) {
  return (
    <div className={`rounded-md border border-gray-200 p-3 ${className}`}>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">{title}</h3>
      {children}
    </div>
  );
}

function Bar({ label, value, max, color, text }) {
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_1fr_4.5rem] items-center gap-2 text-xs">
      <span className="text-gray-600">{label}</span>
      <span className="h-2.5 rounded-xs bg-gray-100">
        <span className="block h-full rounded-xs transition-[width] duration-700 ease-ios" style={{ width: `${Math.max(0.6, (value / max) * 100)}%`, background: color }} />
      </span>
      <span className="text-right tabular-nums text-gray-900">{text}</span>
    </div>
  );
}

// Steps through 0..count-1, `dt` apart, then calls onDone
export function useSweep() {
  const [step, setStep] = useState(-1);
  const timers = useRef([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);
  function run(count, dt, onStep, onDone) {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    for (let s = 0; s < count; s++)
      timers.current.push(
        setTimeout(() => {
          setStep(s);
          onStep?.(s);
        }, s * dt),
      );
    timers.current.push(
      setTimeout(() => {
        setStep(-1);
        onDone?.();
      }, count * dt),
    );
  }
  return { step, running: step >= 0, run };
}

// --- Hybrid Mamba-Transformer MoE (Jamba layout) -------------------------------
// One Jamba block: 8 layers, attention at position 5 (1 attention : 7 Mamba), MoE on every
// other layer. The model stacks 4 blocks for 32 layers.
const J_LAYERS = Array.from({ length: 8 }, (_, i) => ({ i, mixer: i === 4 ? "attention" : "mamba", ffn: i % 2 === 1 ? "moe" : "mlp" }));
const H_TOKENS = ["The", "bank", "raised", "interest", "rates", "again", "today"];
const H_LINKS = { rates: { interest: 2.2, raised: 1.4, bank: 1 }, interest: { rates: 1.5, bank: 1.6 }, raised: { bank: 1.8 }, again: { raised: 1.6 }, today: { raised: 1.4, again: 0.8 } };
const KV_BYTES = 2 * 8 * 128 * 2; // keys and values · 8 KV heads · 128 dims · 2 bytes, per token per attention layer
const CONTEXTS = { "4K": 4096, "32K": 32768, "128K": 131072, "256K": 262144 };
const gib = (ctx, layers) => (ctx * layers * KV_BYTES) / 2 ** 30;
const MAMBA_STATE_MB = (28 * 8192 * 16 * 2) / 2 ** 20; // 28 Mamba layers · 8,192 channels · 16 states · 2 bytes

// Each Mamba layer's state after each token: h ← a·h + (1 − a)·x, with `a` chosen by the token (the "selective" part)
const MAMBA_STATES = Object.fromEntries(
  J_LAYERS.filter((l) => l.mixer === "mamba").map((l) => {
    let h = Array(16).fill(0);
    return [
      l.i,
      H_TOKENS.map((tok) => {
        const a = 0.3 + 0.6 * hashString(tok, l.i, 99);
        h = h.map((v, k) => a * v + (1 - a) * (hashString(tok, l.i, k) * 2 - 1));
        return { a, h };
      }),
    ];
  }),
);

function MambaPanel({ layer, t, setT }) {
  const states = MAMBA_STATES[layer];
  return (
    <Panel title={`Layer ${layer + 1} · Mamba (selective state space)`}>
      <div className="relative flex gap-1.5">
        <span className="absolute inset-x-4 top-[calc(50%+10px)] h-px bg-gray-300" aria-hidden="true" />
        {H_TOKENS.map((tok, j) => (
          <button key={j} type="button" onClick={() => setT(j)} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 transition-opacity duration-300" style={{ opacity: j <= t ? 1 : 0.25 }} aria-label={`State after “${tok}”`}>
            <span className={`max-w-full truncate rounded-sm px-1 text-[10px] ${j === t ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>{tok}</span>
            <span className={`grid w-full max-w-11 grid-cols-4 gap-px rounded-xs bg-white p-px ${j === t ? "ring-2 ring-gray-900" : "ring-1 ring-gray-200"}`}>
              {states[j].h.map((v, k) => (
                <span key={k} className="aspect-square transition-colors duration-500" style={{ background: diverging(v, 0.8) }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-gray-600">
        One fixed-size state carries everything read so far: 16 numbers per channel. Each token updates it, and the token itself decides how much of the old state to keep (here “{H_TOKENS[t]}” keeps {Math.round(states[t].a * 100)}%). Memory stays flat however long the text gets.
      </p>
    </Panel>
  );
}

function AttentionPanel({ layer, t, setT }) {
  const [ref, width] = useWidth(360);
  const n = H_TOKENS.length;
  const w = softmax(H_TOKENS.map((tok, j) => (j > t ? -Infinity : hashString(H_TOKENS[t], j, layer) * 1.2 + (H_LINKS[H_TOKENS[t].toLowerCase()]?.[tok.toLowerCase()] ?? 0))));
  const max = Math.max(...w);
  const x = (j) => ((j + 0.5) * width) / n;
  const base = 64;
  return (
    <Panel title={`Layer ${layer + 1} · Attention`}>
      <div ref={ref}>
        <svg width={width} height={base + 2} className="block" aria-hidden="true">
          {H_TOKENS.map((_, j) =>
            j <= t && j !== t ? (
              <path
                key={`${t}-${j}`}
                d={`M${x(t)},${base} Q${(x(t) + x(j)) / 2},${base - 14 - Math.abs(t - j) * 8} ${x(j)},${base}`}
                fill="none"
                stroke={ATTN}
                strokeWidth={1 + 6 * w[j]}
                strokeOpacity={0.2 + (0.8 * w[j]) / max}
                strokeLinecap="round"
                className="animate-fade-in"
              />
            ) : null,
          )}
          <circle cx={x(t)} cy={base} r="3" fill="#111827" />
        </svg>
        <div className="flex">
          {H_TOKENS.map((tok, j) => (
            <button key={j} type="button" onClick={() => setT(j)} className="flex min-w-0 flex-1 justify-center" style={{ opacity: j <= t ? 1 : 0.3 }}>
              <span className={`truncate rounded-sm px-1 text-[10px] ${j === t ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>{tok}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-gray-600">
        “{H_TOKENS[t]}” looks straight back at any earlier token, here mostly “{H_TOKENS[w.indexOf(max)]}”. That exact recall is what attention adds, but it has to keep keys and values for every token: {t + 1} so far in this layer.
      </p>
    </Panel>
  );
}

function FfnPanel({ layer, t }) {
  const moe = J_LAYERS[layer].ffn === "moe";
  if (!moe)
    return (
      <Panel title={`Layer ${layer + 1} · Dense MLP`}>
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <span className="h-6 w-6 shrink-0 rounded-xs" style={{ background: MLP }} />
          Every token runs the same feed-forward network: 4,096 → 14,336 → 4,096.
        </div>
      </Panel>
    );
  const r = route(H_TOKENS[t], layer, 16, 2);
  return (
    <Panel title={`Layer ${layer + 1} · Mixture of experts`}>
      <ExpertGrid n={16} cols={8} r={r} color={MOE} />
      <p className="mt-2 text-xs text-gray-600">
        The router sends “{H_TOKENS[t]}” to experts {r.top.map((e) => e + 1).join(" and ")} ({r.top.map((e) => `${Math.round(r.gates[e] * 100)}%`).join(" / ")}). The other 14 don&rsquo;t run for this token, so 16 experts&rsquo; worth of weights cost about 2 experts&rsquo; worth of compute.
      </p>
    </Panel>
  );
}

export function HybridDemo() {
  const [sel, setSel] = useState(4);
  const [t, setT] = useState(4);
  const [ctx, setCtx] = useState("256K");
  const sweep = useSweep();
  const layer = J_LAYERS[sel];

  return (
    <ChartCard
      title="Hybrid Mamba-Transformer with mixture of experts (Jamba layout)"
      subtitle="Mostly Mamba layers, one attention layer in eight, and experts on every other layer. Click a layer or a token."
      controls={
        <Button primary icon="play" disabled={sweep.running} onClick={() => sweep.run(8, 550, setSel)}>
          Forward pass
        </Button>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={MAMBA} label="Mamba" />
          <Swatch color={ATTN} label="Attention" />
          <Swatch color={MLP} label="Dense MLP" />
          <Swatch color={MOE} label="Mixture of experts" />
        </div>
      }
      table={{
        columns: ["Layer in block", "Sequence mixer", "Feed-forward"],
        rows: [
          ...J_LAYERS.map((l) => [`${l.i + 1}`, l.mixer === "mamba" ? "Mamba" : "Attention (32 heads, 8 KV heads)", l.ffn === "moe" ? "MoE: 16 experts, top 2" : "Dense MLP"]),
          ["Whole model", "4 blocks × 8 = 32 layers (4 attention, 28 Mamba)", "52B parameters, 12B active per token"],
        ],
      }}
    >
      <ShapeStrip layers={hybridShapes()} caption="One Mamba layer, the attention layer, and one MoE layer, for a 7-token input. Each slice is one token’s vector." initial={3} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-1.5">
          <Box color={HEAD} title="Language-model head" sub="Next-token probabilities" />
          <Arrow />
          <div className="rounded-lg border border-dashed border-gray-300 p-2">
            <p className="mb-1.5 flex justify-between text-[11px] text-gray-500">
              <span>Jamba block</span>
              <span>
                × <span className="font-medium text-gray-900">4</span> = 32 layers
              </span>
            </p>
            <div className="flex flex-col-reverse gap-1">
              {J_LAYERS.map((l) => (
                <button
                  key={l.i}
                  type="button"
                  onClick={() => setSel(l.i)}
                  aria-pressed={sel === l.i}
                  className={`grid grid-cols-[1.25rem_1fr_1fr] items-center gap-1 rounded-md p-0.5 text-left text-[11px] transition ${sel === l.i ? "bg-gray-900/5 shadow-[0_0_0_2px_rgba(17,24,39,0.8)]" : "hover:bg-gray-50"}`}
                >
                  <span className="text-center tabular-nums text-gray-400">{l.i + 1}</span>
                  <span className="truncate rounded-xs px-1.5 py-1 text-white" style={{ background: l.mixer === "mamba" ? MAMBA : ATTN }}>
                    {l.mixer === "mamba" ? "Mamba" : "Attention"}
                  </span>
                  <span className={`truncate rounded-xs px-1.5 py-1 ${l.ffn === "moe" ? "text-gray-900" : "text-white"}`} style={{ background: l.ffn === "moe" ? MOE : MLP }}>
                    {l.ffn === "moe" ? "MoE 16 → 2" : "MLP"}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Arrow />
          <Box color={EMB} title="Token embeddings" sub="No position embeddings: Mamba layers track order" />
        </div>

        <div className="space-y-3">
          <TokenPicker tokens={H_TOKENS} t={t} onPick={setT} />
          <div key={`m${sel}`} className="animate-fade-in">
            {layer.mixer === "mamba" ? <MambaPanel layer={sel} t={t} setT={setT} /> : <AttentionPanel layer={sel} t={t} setT={setT} />}
          </div>
          <div key={`f${sel}`} className="animate-fade-in">
            <FfnPanel layer={sel} t={t} />
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-4 border-t border-gray-100 pt-4 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-gray-500">KV cache at long context</h3>
            <Pills label="Context length" options={Object.keys(CONTEXTS)} value={ctx} onChange={setCtx} />
          </div>
          <div className="space-y-1.5">
            <Bar label="All attention (32 layers)" value={gib(CONTEXTS[ctx], 32)} max={32} color={ATTN} text={`${gib(CONTEXTS[ctx], 32).toFixed(1)} GiB`} />
            <Bar label="Hybrid (4 attention layers)" value={gib(CONTEXTS[ctx], 4)} max={32} color={MAMBA} text={`${gib(CONTEXTS[ctx], 4).toFixed(1)} GiB`} />
          </div>
          <p className="mt-2 text-xs text-gray-500">Per sequence, 16-bit, 8 KV heads of 128 dimensions. The 28 Mamba layers add a fixed ~{Math.round(MAMBA_STATE_MB)} MB of state at any length.</p>
        </div>
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Parameters</h3>
          <div className="space-y-1.5">
            <Bar label="Stored" value={52} max={52} color="#9ca3af" text="52B" />
            <Bar label="Used per token" value={12} max={52} color={MOE} text="12B" />
          </div>
          <p className="mt-2 text-xs text-gray-500">The 16 experts on each MoE layer hold most of the weights, but every token runs only 2 of them.</p>
        </div>
      </div>

      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
        Each part covers another&rsquo;s weakness. Mamba layers read text in linear time with a fixed-size memory, but they compress the past, so exact lookups suffer. The occasional attention layer restores precise recall at an eighth of the usual KV cache. Mixture-of-experts layers add capacity without adding per-token compute. Layout and sizes follow AI21&rsquo;s Jamba (2024); routing, states, and attention weights are illustrative.
      </p>
    </ChartCard>
  );
}

// --- Sparse MoE transformer (gpt-oss) ----------------------------------------
const OSS = {
  "gpt-oss-120b": { layers: 36, experts: 128, topK: 4, total: 116.8, active: 5.1 },
  "gpt-oss-20b": { layers: 24, experts: 32, topK: 4, total: 20.9, active: 3.6 },
};
const OSS_TOKENS = ["The", "capital", "of", "France", "is"];
const sliding = (l) => l % 2 === 0; // dense and sliding-window attention alternate layer by layer
const MINI = 24; // mini mask: 24 cells × 32 tokens = 768 tokens, so the 128-token window is 4 cells

function WindowMask({ isSliding }) {
  const cell = 7;
  return (
    <svg width={MINI * cell} height={MINI * cell} className="block shrink-0" role="img" aria-label={isSliding ? "Sliding-window causal mask" : "Full causal mask"}>
      {Array.from({ length: MINI }, (_, i) =>
        Array.from({ length: MINI }, (_, j) => {
          const on = j <= i && (!isSliding || i - j < 4);
          return <rect key={`${i}-${j}`} x={j * cell} y={i * cell} width={cell - 1} height={cell - 1} fill={on ? ATTN : j <= i ? "#e5e7eb" : "#f9fafb"} className="transition-[fill] duration-500" style={{ transitionDelay: `${(i + j) * 6}ms` }} />;
        }),
      )}
    </svg>
  );
}

export function SparseMoeDemo() {
  const [sizeName, setSizeName] = useState("gpt-oss-120b");
  const [sel, setSel] = useState(1);
  const [t, setT] = useState(4);
  const sweep = useSweep();
  const size = OSS[sizeName];
  const layer = Math.min(sel, size.layers - 1);
  const r = route(OSS_TOKENS[t], layer, size.experts, size.topK);
  const isSliding = sliding(layer);

  return (
    <ChartCard
      title="Sparse mixture-of-experts transformer (gpt-oss)"
      subtitle="Every layer has attention plus a router that picks 4 experts per token. Click a layer, pick a token, or run a forward pass."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills label="Model" options={Object.keys(OSS)} value={sizeName} onChange={setSizeName} />
          <Button primary icon="play" disabled={sweep.running} onClick={() => sweep.run(size.layers, Math.round(2200 / size.layers), setSel)}>
            Forward pass
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={ATTN} label="Full attention" />
          <Swatch color={SLIDING} label="Sliding-window attention" />
          <Swatch color={MOE} label="Mixture of experts" />
        </div>
      }
      table={{
        columns: ["", ...Object.keys(OSS)],
        rows: [
          ["Layers", ...Object.values(OSS).map((s) => s.layers)],
          ["Experts per layer", ...Object.values(OSS).map((s) => s.experts)],
          ["Experts per token", ...Object.values(OSS).map((s) => s.topK)],
          ["Total parameters", ...Object.values(OSS).map((s) => `${s.total}B`)],
          ["Active per token", ...Object.values(OSS).map((s) => `${s.active}B`)],
          ["Hidden size", "2,880", "2,880"],
          ["Attention", "64 query heads, 8 KV heads", "64 query heads, 8 KV heads"],
          ["Sliding window", "128 tokens", "128 tokens"],
          ["Context", "131,072 tokens", "131,072 tokens"],
        ],
      }}
    >
      <ShapeStrip layers={sparseMoeShapes(size)} caption={`One ${sizeName} layer for a 5-token input: grouped-query attention, then routing to ${size.topK} of ${size.experts} experts.`} initial={5} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div className="flex flex-col gap-1.5">
          <Box color={HEAD} title="Unembedding" sub="Next-token probabilities" />
          <Arrow />
          <div className="rounded-lg border border-dashed border-gray-300 p-2">
            <p className="mb-1.5 flex justify-between text-[11px] text-gray-500">
              <span>Transformer block</span>
              <span className="tabular-nums">
                {sweep.running ? `layer ${layer + 1} of ` : "× "}
                <span key={size.layers} className="inline-block animate-pop-in font-medium text-gray-900">{size.layers}</span>
              </span>
            </p>
            <div className="flex flex-col-reverse gap-px">
              {Array.from({ length: size.layers }, (_, l) => (
                <button
                  key={`${sizeName}-${l}`}
                  type="button"
                  onClick={() => setSel(l)}
                  aria-label={`Layer ${l + 1}: ${sliding(l) ? "sliding-window" : "full"} attention, then mixture of experts`}
                  className="grid h-[7px] animate-fade-in grid-cols-2 gap-px rounded-[1px] transition-shadow"
                  style={{ animationDelay: `${l * 15}ms`, boxShadow: l === layer ? "0 0 0 2px #111827" : "none" }}
                >
                  <span className="rounded-[1px]" style={{ background: sliding(l) ? SLIDING : ATTN }} />
                  <span className="rounded-[1px]" style={{ background: MOE }} />
                </button>
              ))}
            </div>
          </div>
          <Arrow />
          <Box color={EMB} title="Token embeddings" sub="2,880 numbers per token; RoPE positions" />
        </div>

        <div className="space-y-3">
          <TokenPicker tokens={OSS_TOKENS} t={t} onPick={setT} />
          <Panel title={`Layer ${layer + 1} · ${isSliding ? "Sliding-window" : "Full"} attention`}>
            <div className="flex flex-wrap items-center gap-4">
              <WindowMask isSliding={isSliding} />
              <p className="min-w-48 flex-1 text-xs text-gray-600">
                {isSliding
                  ? "Each token sees only the last 128 tokens (drawn to scale against 768). Cheap, and its KV cache stops growing past the window."
                  : "Each token sees every earlier token. Alternating with sliding-window layers keeps long-range recall while halving the attention cost of long prompts."}{" "}
                Both kinds use grouped-query attention (64 query heads share 8 key-value heads) and learned attention sinks.
              </p>
            </div>
          </Panel>
          <Panel title={`Layer ${layer + 1} · Router: ${size.topK} of ${size.experts} experts`}>
            <ExpertGrid n={size.experts} cols={16} r={r} color={MOE} />
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
              {r.top.map((e) => (
                <li key={e} className="tabular-nums">
                  Expert {e + 1} · <span className="text-gray-900">{Math.round(r.gates[e] * 100)}%</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-gray-500">
              “{OSS_TOKENS[t]}” runs {size.topK} of {size.experts} experts ({((size.topK / size.experts) * 100).toFixed(1)}%). Each layer routes again, so a token visits a different team of experts at every depth.
            </p>
          </Panel>
        </div>
      </div>

      <div className="mt-5 border-t border-gray-100 pt-4">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Parameters, {sizeName}</h3>
        <div className="space-y-1.5">
          <Bar label="Stored" value={size.total} max={size.total} color="#9ca3af" text={`${size.total}B`} />
          <Bar label="Used per token" value={size.active} max={size.total} color={MOE} text={`${size.active}B`} />
        </div>
      </div>

      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
        In a sparse MoE transformer, each block&rsquo;s feed-forward network is replaced by many small expert networks and a router. The model stores far more knowledge than it computes with on any one token, which is how gpt-oss-120b runs about as fast as a 5B dense model. Sizes and layout are from OpenAI&rsquo;s gpt-oss model card (2025); routing choices are illustrative.
      </p>
    </ChartCard>
  );
}

// --- JEPA --------------------------------------------------------------------
// I-JEPA: from one large context block, predict the embeddings of 4 target blocks, each 15–20%
// of the image with an aspect ratio of 0.75–1.5. Targets are cut out of the context.
const G = 12;
const TARGET_COLORS = [LAYER_COLORS.dense, LAYER_COLORS.output, LAYER_COLORS.bottleneck, "#7c3aed"];
const DIM = 8;

// A small synthetic scene: sky, sun, hills, and a tree
function patchColor(r, c, shift = 0) {
  if (Math.hypot(r - 2.4, c - 8.6 - shift) < 1.7) return "#f5b700";
  if (c === 3 && r >= 7 && r <= 9) return "#7c4a21";
  if (Math.hypot(r - 6, c - 3) < 1.9) return "#2f8a3c";
  if (r > 7.2 + 1.4 * Math.sin(c / 2.1)) return mix("#4caf50", "#2e7d32", (r - 7) / 5);
  return mix("#cfe8ff", "#5aa0e6", 1 - r / 8);
}

function sampleMasks(seed) {
  const rnd = (k) => hash(seed, k, 77);
  const targets = Array.from({ length: 4 }, (_, b) => {
    const s = 0.15 + 0.05 * rnd(b * 4);
    const ar = 0.75 + 0.75 * rnd(b * 4 + 1);
    const h = clamp(Math.round(Math.sqrt(s * G * G * ar)), 1, G);
    const w = clamp(Math.round(Math.sqrt((s * G * G) / ar)), 1, G);
    return { r0: Math.floor(rnd(b * 4 + 2) * (G - h + 1)), c0: Math.floor(rnd(b * 4 + 3) * (G - w + 1)), h, w };
  });
  const side = Math.round(G * Math.sqrt(0.85 + 0.15 * rnd(99)));
  const ctx = { r0: Math.floor(rnd(100) * (G - side + 1)), c0: Math.floor(rnd(101) * (G - side + 1)), side };
  const targetOf = (r, c) => targets.findIndex((b) => r >= b.r0 && r < b.r0 + b.h && c >= b.c0 && c < b.c0 + b.w);
  const inContext = (r, c) => r >= ctx.r0 && r < ctx.r0 + ctx.side && c >= ctx.c0 && c < ctx.c0 + ctx.side && targetOf(r, c) < 0;
  return { targets, targetOf, inContext };
}

function PatchGrid({ m, shift = 0, size = 18, small = false }) {
  return (
    <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${G}, ${size}px)` }}>
      {Array.from({ length: G * G }, (_, k) => {
        const r = Math.floor(k / G);
        const c = k % G;
        const b = m.targetOf(r, c);
        const ctx = m.inContext(r, c);
        return (
          <span
            key={k}
            className="transition-[opacity,box-shadow] duration-500"
            style={{
              width: size,
              height: size,
              background: patchColor(r, c, shift),
              opacity: ctx ? 1 : b >= 0 ? 0.55 : 0.18,
              boxShadow: b >= 0 ? `inset 0 0 0 ${small ? 1.5 : 2}px ${TARGET_COLORS[b]}` : "none",
            }}
          />
        );
      })}
    </div>
  );
}

const JEPA_STEPS = [
  { id: "mask", text: "Sample a large context block and 4 target blocks. Target patches are removed from the context." },
  { id: "context", text: "The context encoder (a ViT) embeds only the visible context patches." },
  { id: "target", text: "The target encoder embeds the whole image. It's an EMA copy of the context encoder and gets no gradients." },
  { id: "predict", text: "The predictor takes the context embeddings plus a mask token at each target position, and predicts those patches' embeddings." },
  { id: "loss", text: "Loss: the L2 distance between predicted and target embeddings, in embedding space. No pixels are ever reconstructed." },
  { id: "update", text: "Backpropagate into the predictor and context encoder only, then nudge the target encoder toward them: θ̄ ← 0.996·θ̄ + 0.004·θ." },
];

function Stage({ title, sub, color, on, dashed }) {
  return (
    <div
      className={`min-w-0 flex-1 rounded-md border bg-white px-2.5 py-2 transition-shadow duration-200 ${dashed ? "border-dashed border-gray-400" : "border-gray-200"}`}
      style={{ borderTopColor: color, borderTopWidth: 3, boxShadow: on ? "0 0 0 2px rgba(17,24,39,0.8)" : "none" }}
    >
      <p className="text-xs text-gray-900">{title}</p>
      <p className="text-[11px] leading-snug text-gray-500">{sub}</p>
    </div>
  );
}

const Right = () => <span className="self-center text-gray-400" aria-hidden="true">→</span>;

export function JepaDemo() {
  const [mode, setMode] = useState("I-JEPA (images)");
  const [seed, setSeed] = useState(3);
  const [trained, setTrained] = useState(0);
  const sweep = useSweep();
  const m = sampleMasks(seed);
  const video = mode !== "I-JEPA (images)";
  const cur = sweep.step >= 0 ? JEPA_STEPS[sweep.step].id : null;
  const decay = 0.62 ** trained;
  const target = (b) => Array.from({ length: DIM }, (_, d) => hash(seed, b, d, 5) * 2 - 1);
  const predicted = (b) => target(b).map((v, d) => v + (hash(seed, b, d, 6) * 2 - 1) * 0.9 * decay);
  const loss = TARGET_COLORS.reduce((s, _, b) => s + predicted(b).reduce((a, v, d) => a + (v - target(b)[d]) ** 2, 0) / DIM, 0) / 4;

  function step() {
    sweep.run(
      JEPA_STEPS.length,
      900,
      (s) => s === 0 && setSeed((x) => x + 1),
      () => setTrained((n) => n + 1),
    );
  }

  return (
    <ChartCard
      title="JEPA: predict what's missing, in embedding space"
      subtitle="A context encoder and predictor learn to describe hidden regions; a slowly updated target encoder supplies the answers."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills label="Variant" options={["I-JEPA (images)", "V-JEPA (video)"]} value={mode} onChange={setMode} />
          <Button primary icon="play" disabled={sweep.running} onClick={step}>
            Training step
          </Button>
          <Button icon="refresh" disabled={sweep.running} onClick={() => setSeed((x) => x + 1)}>
            New masks
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color="#5aa0e6" label="Context (visible)" />
          {TARGET_COLORS.map((c, b) => (
            <Swatch key={b} color={c} label={`Target ${b + 1}`} ring />
          ))}
        </div>
      }
      table={{
        columns: ["Component", "Sees", "Trained by"],
        rows: [
          ["Context encoder (ViT)", "Context patches only", "Gradients from the loss"],
          ["Predictor (narrow ViT)", "Context embeddings + mask tokens at target positions", "Gradients from the loss"],
          ["Target encoder (ViT)", "The whole image (or clip)", "EMA of the context encoder, no gradients"],
          ["Loss", "Predicted vs. target embeddings of the 4 target blocks", "L2 distance"],
        ],
      }}
    >
      <ShapeStrip layers={jepaShapes(video)} caption="One training step, from pixels to the loss. Sizes are for I-JEPA’s ViT-H/14 (V-JEPA: ViT-L)." initial={4} />
      <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div>
          <div className={`rounded-md transition-shadow duration-200 ${cur === "mask" ? "shadow-[0_0_0_2px_rgba(17,24,39,0.8)]" : ""}`}>
            {video ? (
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((f) => (
                  <div key={f}>
                    <PatchGrid m={m} shift={f * 0.7} size={6} small />
                    <p className="mt-0.5 text-center text-[10px] text-gray-500">frame {f + 1}</p>
                  </div>
                ))}
              </div>
            ) : (
              <PatchGrid m={m} />
            )}
          </div>
          <p className="mt-2 max-w-64 text-xs text-gray-500">
            {video
              ? "V-JEPA hides the same region in every frame (a tube), so the answer can't be copied from a neighbouring frame."
              : "Bright patches are the context. Outlined patches are the targets; faded ones are outside both."}
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex gap-2">
            <Stage title="Context patches" sub="What the model is shown" color="#5aa0e6" on={cur === "context"} />
            <Right />
            <Stage title="Context encoder" sub="ViT · trained" color={LAYER_COLORS.conv} on={cur === "context" || cur === "update"} />
            <Right />
            <Stage title="Predictor" sub="Narrow ViT + mask tokens" color={LAYER_COLORS.dense} on={cur === "predict" || cur === "update"} />
          </div>
          <div className="relative flex justify-center">
            <span className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${cur === "update" ? "border-gray-900 bg-gray-900 text-white" : "border-dashed border-gray-400 text-gray-500"}`}>
              ↓ EMA copy of weights (no gradients flow back)
            </span>
          </div>
          <div className="flex gap-2">
            <Stage title={video ? "Whole clip" : "Whole image"} sub="Every patch" color="#9ca3af" on={cur === "target"} />
            <Right />
            <Stage title="Target encoder" sub="ViT · EMA, frozen" color={LAYER_COLORS.conv} dashed on={cur === "target" || cur === "update"} />
            <Right />
            <Stage title="Target embeddings" sub="Only the target blocks" color="#7c3aed" on={cur === "target"} />
          </div>

          <div className={`rounded-md bg-gray-50 p-3 transition-shadow duration-200 ${cur === "loss" ? "shadow-[0_0_0_2px_rgba(17,24,39,0.8)]" : ""}`}>
            <div className="mb-2 flex items-baseline justify-between text-xs">
              <span className="text-gray-500">Predicted vs. target embedding, per target block</span>
              <span className="tabular-nums text-gray-900">
                L2 loss <span key={trained} className="inline-block animate-pop-in font-medium">{loss.toFixed(3)}</span>
                <span className="ml-1 text-gray-400">after {trained} step{trained === 1 ? "" : "s"}</span>
              </span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {TARGET_COLORS.map((c, b) => (
                <div key={b} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ boxShadow: `inset 0 0 0 2px ${c}` }} />
                  <div className="flex-1 space-y-px">
                    {[predicted(b), target(b)].map((vec, k) => (
                      <div key={k} className="grid gap-px" style={{ gridTemplateColumns: `repeat(${DIM}, minmax(0, 1fr))` }} title={k ? "Target embedding" : "Predicted embedding"}>
                        {vec.map((v, d) => (
                          <span key={d} className="h-2.5 transition-colors duration-700" style={{ background: diverging(v, 1.2) }} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-gray-400">Top row predicted, bottom row target. Training steps pull them together.</p>
          </div>

          <p key={sweep.step} className="min-h-8 animate-fade-in text-xs text-gray-700">
            {sweep.step >= 0 ? (
              <>
                <span className="font-medium">
                  {sweep.step + 1}/{JEPA_STEPS.length}
                </span>{" "}
                {JEPA_STEPS[sweep.step].text}
              </>
            ) : (
              "Press Training step to walk through one update."
            )}
          </p>
        </div>
      </div>

      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
        JEPA, from Yann LeCun&rsquo;s group at Meta, learns by predicting abstract representations rather than pixels, so it can ignore unpredictable detail like exact leaf textures and focus on what&rsquo;s there and where. It needs no hand-made augmentations or negative pairs; the EMA target encoder and the predictor stop it from collapsing to a constant. I-JEPA (2023) works on images and V-JEPA (2024) on video. Mask shapes follow I-JEPA; embeddings and losses are illustrative.
      </p>
    </ChartCard>
  );
}

// --- Autoregressive multimodal transformer (Claude-style) ----------------------
const IMG_TOKENS = ["img1", "img2", "img3", "img4"];
const PROMPT_TOKENS = ["What", "is", "in", "this", "image", "?"];
const ANSWER = [
  { tok: "A", pred: [["A", 0.58], ["The", 0.21], ["This", 0.12]] },
  { tok: "sun", pred: [["sun", 0.47], ["bright", 0.22], ["landscape", 0.14]] },
  { tok: "over", pred: [["over", 0.51], ["above", 0.28], ["and", 0.09]] },
  { tok: "green", pred: [["green", 0.62], ["rolling", 0.19], ["grassy", 0.1]] },
  { tok: "hills", pred: [["hills", 0.83], ["fields", 0.09], ["grass", 0.04]] },
];
const MM_LAYERS = 16; // drawing only: Anthropic hasn't published Claude's depth

export function MultimodalDemo() {
  const [gen, setGen] = useState(0);
  const [sel, setSel] = useState(IMG_TOKENS.length + PROMPT_TOKENS.length - 1);
  const pass = useForwardPass(MM_LAYERS);
  const answer = ANSWER.slice(0, gen).map((a) => a.tok);
  const tokens = [...IMG_TOKENS, ...PROMPT_TOKENS, ...answer];
  const finished = gen === ANSWER.length;
  const inLayers = pass.step >= 1 && pass.step <= MM_LAYERS;
  const lit = (s) => (pass.running && pass.step === s ? "shadow-[0_0_0_2px_rgba(17,24,39,0.8)]" : "");

  function generate() {
    pass.run(() => {
      setGen(gen + 1);
      setSel(IMG_TOKENS.length + PROMPT_TOKENS.length + gen);
    });
  }
  function reset() {
    pass.reset();
    setGen(0);
    setSel(IMG_TOKENS.length + PROMPT_TOKENS.length - 1);
  }

  const kind = (i) => (i < IMG_TOKENS.length ? "img" : i < IMG_TOKENS.length + PROMPT_TOKENS.length ? "text" : "out");
  const chipColor = { img: mix("#ffffff", MAMBA, 0.3), text: mix("#ffffff", ATTN, 0.22), out: mix("#ffffff", HEAD, 0.3) };

  return (
    <ChartCard
      title="Autoregressive multimodal transformer (the design behind Claude)"
      subtitle="Image and text become one token sequence; a decoder-only transformer writes the answer one token at a time."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Button primary icon="play" onClick={generate} disabled={pass.running || finished}>
            Generate next token
          </Button>
          <Button icon="refresh" onClick={reset} disabled={pass.running || gen === 0}>
            Reset
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={MAMBA} label="Image tokens" />
          <Swatch color={ATTN} label="Text tokens" />
          <Swatch color={HEAD} label="Generated tokens" />
        </div>
      }
      table={{
        columns: ["Stage", "What happens", "Published for Claude?"],
        rows: [
          ["Image input", "Image is split into patches and encoded into vectors the transformer can read", "Images are supported; the encoder design isn't published"],
          ["Text input", "Text is split into tokens and embedded", "Yes, in general terms"],
          ["Transformer", "Decoder-only, causal attention over the whole mixed sequence", "Transformer-based; layer count and size aren't published"],
          ["Output", "Next-token prediction, fed back in one token at a time", "Yes"],
          ["Pretraining", "Next-token prediction on large text and image data", "Yes"],
          ["Fine-tuning", "RLHF and Constitutional AI", "Yes"],
        ],
      }}
    >
      <ShapeStrip layers={multimodalShapes(tokens.length)} caption="From pixels and words to the next token. Widths aren’t published for Claude, so they’re labelled d." initial={3} />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Box color={HEAD} on={pass.step === MM_LAYERS + 1} title="Next-token head" sub="Probabilities over the vocabulary; the pick is appended to the input" />
          <Arrow />
          <div className={`rounded-lg border border-dashed border-gray-300 p-2 transition-shadow duration-150 ${inLayers ? "shadow-[0_0_0_2px_rgba(17,24,39,0.6)]" : ""}`}>
            <p className="mb-1.5 flex justify-between text-[11px] text-gray-500">
              <span>Decoder-only transformer · causal attention</span>
              <span className="tabular-nums">{inLayers ? `layer ${pass.step}` : "× N layers"}</span>
            </p>
            <div className="flex flex-col-reverse gap-px">
              {Array.from({ length: MM_LAYERS }, (_, i) => (
                <span key={i} className="h-1.5 rounded-[1px] transition-colors duration-100" style={{ background: pass.step > i ? ATTN : "#d1d5db" }} />
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-gray-400">Depth drawn for illustration; Claude&rsquo;s isn&rsquo;t published.</p>
          </div>
          <Arrow />
          <div className="grid grid-cols-2 gap-2">
            <div className={`rounded-md border border-gray-200 border-l-4 bg-white px-2.5 py-2 transition-shadow ${lit(0)}`} style={{ borderLeftColor: MAMBA }}>
              <p className="text-xs text-gray-900">Vision encoder</p>
              <p className="text-[11px] text-gray-500">Patches → image tokens</p>
            </div>
            <div className={`rounded-md border border-gray-200 border-l-4 bg-white px-2.5 py-2 transition-shadow ${lit(0)}`} style={{ borderLeftColor: ATTN }}>
              <p className="text-xs text-gray-900">Tokenizer + embeddings</p>
              <p className="text-[11px] text-gray-500">Words → text tokens</p>
            </div>
          </div>
          <div className="grid grid-cols-2 items-center gap-2">
            <div className="flex justify-center">
              <div className="grid gap-px" style={{ gridTemplateColumns: "repeat(12, 6px)" }} aria-label="Input image">
                {Array.from({ length: 144 }, (_, k) => (
                  <span key={k} style={{ width: 6, height: 6, background: patchColor(Math.floor(k / 12), k % 12) }} />
                ))}
              </div>
            </div>
            <p className="text-center text-xs text-gray-700">“What is in this image?”</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">One sequence, read left to right</h3>
            <div className="flex flex-wrap gap-1">
              {tokens.map((tok, i) => (
                <button key={`${i}-${tok}`} type="button" onClick={() => setSel(i)} className={`rounded-sm px-1.5 py-0.5 text-[11px] text-gray-800 ${kind(i) === "out" && i === tokens.length - 1 && gen ? "animate-pop-in" : ""}`} style={{ background: chipColor[kind(i)], boxShadow: i === sel ? "0 0 0 1.5px #111827" : "none" }}>
                  {tok}
                </button>
              ))}
              {pass.running && <span className="animate-pulse rounded-sm border border-dashed border-gray-400 px-1.5 py-0.5 text-[11px] text-gray-500">?</span>}
            </div>
          </div>
          <MaskMatrix tokens={tokens} causal sel={Math.min(sel, tokens.length - 1)} onSelect={setSel} />
          <Predictions
            title={gen ? `Next token after “${tokens[tokens.length - 2]}”` : "Next token"}
            items={gen ? ANSWER[gen - 1].pred : []}
            show={gen > 0 && !pass.running}
            placeholder={pass.running ? "Running the stack…" : "Generate to start the answer."}
          />
        </div>
      </div>

      <p className="mt-5 border-t border-gray-100 pt-3 text-xs text-gray-600">
        Text tokens attend to image tokens like any earlier word, so the answer can describe the picture. Each new token runs the whole stack once and joins the input, the same loop as GPT. Anthropic has published that Claude is a transformer trained by next-token prediction, accepts images, and is fine-tuned with RLHF and Constitutional AI; its layer count, size, and image encoder aren&rsquo;t public, so those parts are illustrative.
      </p>
    </ChartCard>
  );
}
