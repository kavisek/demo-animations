"use client";

// Architectures: BERT (encoder-only, bidirectional) and GPT (decoder-only, causal), drawn as
// transformer stacks next to their attention masks. Predictions are illustrative, not model output.
import { useEffect, useId, useRef, useState } from "react";
import { ChartCard, Pills, useWidth } from "@/components/charts/chartKit";
import { Button, LAYER_COLORS, NEG, NEUTRAL, Swatch, hashString, mix } from "@/components/nn/nnKit";
import { ShapeStrip } from "@/components/nn/ShapeStrip";
import { bertShapes, gptShapes } from "@/components/nn/shapeSpecs";

const ATTN = LAYER_COLORS.conv;
const FFN = LAYER_COLORS.dense;
const EMB = LAYER_COLORS.input;
const HEAD = LAYER_COLORS.output;
const SEG_B = LAYER_COLORS.pool;
const NORM = "#9ca3af";

// Published sizes. Feed-forward width is 4× the hidden size in all four.
const BERT_SIZES = {
  "BERT-Base": { layers: 12, hidden: 768, heads: 12, context: 512, params: "110M" },
  "BERT-Large": { layers: 24, hidden: 1024, heads: 16, context: 512, params: "340M" },
};
const GPT_SIZES = {
  "GPT-1": { layers: 12, hidden: 768, heads: 12, context: 512, params: "117M" },
  "GPT-2 XL": { layers: 48, hidden: 1600, heads: 25, context: 1024, params: "1.5B" },
};

// --- Attention weights -------------------------------------------------------
// Each token leans on itself, its neighbours, and a few related words, so the rows read sensibly
const LINKS = {
  bank: { deposit: 2.2, deposited: 2, money: 2, went: 1.2 },
  "[mask]": { deposit: 1.7, money: 1.6, went: 1.4, bank: 0, the: 0.5 },
  deposit: { bank: 2, money: 1.6, to: 0.6 },
  deposited: { bank: 1.8, money: 1.8 },
  money: { deposit: 2, deposited: 2, bank: 1.6 },
  went: { i: 1.3, bank: 1.2 },
  to: { went: 1, bank: 0.8 },
  ".": { went: 0.9, money: 1.1 },
  "[cls]": { "[sep]": 1, bank: 1.2, deposited: 1.2, penguins: 1.4, fly: 1 },
  penguins: { fly: 1.8, cannot: 1 },
  // Multimodal demo: answer words look back at the image tokens that show them
  a: { image: 1.4, what: 1.2, "?": 0.8 },
  sun: { img1: 1.6, img2: 2.6 },
  over: { sun: 1.6, img2: 1 },
  green: { img3: 1.8, img4: 2.4 },
  hills: { img4: 2.6, img3: 1.8, green: 1.4 },
  fly: { penguins: 2, cannot: 1.2 },
};

// A few head types that turn up again and again in trained models (Clark et al., 2019, "What Does
// BERT Look At?"; the first-token "attention sink" in GPT-style models). Real layers have 12 to 25
// heads; these stand in for the common patterns. Each scores how much query i wants key j.
const HEADS = {
  "Word links": {
    note: "Links words that belong together, like “bank”, “deposit” and “money”, wherever they sit.",
    score: (q, k, i, j) => hashString(q, j, 3) * 1.2 + (i === j ? 0.6 : 0) + (Math.abs(i - j) === 1 ? 0.7 : 0) + (LINKS[q.toLowerCase()]?.[k.toLowerCase()] ?? 0),
  },
  "Previous token": {
    note: "Looks one position back. Heads like this give every token a sense of word order.",
    score: (q, k, i, j) => (j === i - 1 || (i === 0 && j === 0) ? 4 : 0) + hashString(q, j, 5) * 0.4,
  },
  "Next token": {
    note: "Looks one position ahead. Only an encoder can have this head: GPT's mask hides the next token.",
    score: (q, k, i, j, n) => (j === i + 1 || (i === n - 1 && j === i) ? 4 : 0) + hashString(q, j, 6) * 0.4,
  },
  "[SEP] and [CLS]": {
    note: "Parks most of its attention on the special tokens. Trained BERT does this a lot, as a way to switch a head off for a token.",
    score: (q, k, i, j) => (k === "[SEP]" ? 3.4 : k === "[CLS]" ? 2.6 : 0) + hashString(q, j, 7) * 0.4,
  },
  "First token": {
    note: "Parks attention on the first token, the “attention sink” seen in GPT-style models, again a way to do little.",
    score: (q, k, i, j) => (j === 0 ? 3.2 : 0) + (i === j ? 0.8 : 0) + hashString(q, j, 8) * 0.4,
  },
  Broad: {
    note: "Spreads attention almost evenly, averaging everything the token is allowed to see.",
    score: (q, k, i, j) => hashString(q, j, 9) * 0.3,
  },
};
const BERT_HEADS = ["Word links", "Previous token", "Next token", "[SEP] and [CLS]", "Broad"];
const GPT_HEADS = ["Word links", "Previous token", "First token", "Broad"];

function attention(tokens, causal, head) {
  const { score } = HEADS[head];
  return tokens.map((q, i) => {
    const scores = tokens.map((k, j) => (causal && j > i ? -Infinity : score(q, k, i, j, tokens.length)));
    const mx = Math.max(...scores);
    const e = scores.map((v) => (v === -Infinity ? 0 : Math.exp(v - mx)));
    const total = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / total);
  });
}

// --- Forward pass: embeddings, then every layer, then the head ----------------
export function useForwardPass(layers) {
  const [step, setStep] = useState(-1); // -1 idle · 0 embeddings · 1..L layers · L+1 head · L+2 done
  const timers = useRef([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);
  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
  };
  function run(onDone) {
    clear();
    const total = layers + 2;
    const dt = Math.max(25, Math.round(1500 / total));
    for (let s = 0; s <= total; s++) timers.current.push(setTimeout(() => setStep(s), s * dt));
    if (onDone) timers.current.push(setTimeout(onDone, total * dt));
  }
  function reset() {
    clear();
    setStep(-1);
  }
  return { step, running: step >= 0 && step < layers + 2, done: step === layers + 2, run, reset };
}

// --- Shared pieces -----------------------------------------------------------
export function Arrow() {
  return (
    <svg width="12" height="14" viewBox="0 0 12 14" className="mx-auto block text-gray-400" aria-hidden="true">
      <path d="M6 13V2M2 6l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Box({ color, on, title, sub }) {
  return (
    <div
      className={`rounded-md border border-gray-200 border-l-4 bg-white px-3 py-2 transition-shadow duration-150 ${on ? "shadow-[0_0_0_2px_rgba(17,24,39,0.75)]" : ""}`}
      style={{ borderLeftColor: color }}
    >
      <p className="text-sm text-gray-900">{title}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function Sub({ color, label, detail }) {
  return (
    <div className="flex items-center gap-2 rounded-sm bg-gray-50 px-2 py-1.5 text-xs">
      <span className="h-2.5 w-2.5 shrink-0 rounded-xs" style={{ background: color }} />
      <span className="text-gray-800">{label}</span>
      {detail && <span key={detail} className="ml-auto animate-fade-in text-right tabular-nums text-gray-500">{detail}</span>}
    </div>
  );
}

function TokenChips({ tokens, segB = -1, mask = -1, fresh = -1, pending = false }) {
  return (
    <div className="flex flex-wrap justify-center gap-1">
      {tokens.map((t, i) => {
        const special = /^\[.*\]$/.test(t);
        return (
          <span
            key={`${i}-${t}`}
            className={`rounded-sm px-1.5 py-0.5 text-[11px] ${i === fresh ? "animate-pop-in" : ""} ${special ? "font-mono text-gray-500" : "text-gray-800"}`}
            style={{
              background: i === mask ? mix("#ffffff", HEAD, 0.35) : i >= fresh && fresh >= 0 ? mix("#ffffff", HEAD, 0.2) : "#f3f4f6",
              boxShadow: segB >= 0 && i >= segB ? `inset 0 -2px 0 ${SEG_B}` : undefined,
            }}
          >
            {t}
          </span>
        );
      })}
      {pending && <span className="animate-pulse rounded-sm border border-dashed border-gray-400 px-1.5 py-0.5 text-[11px] text-gray-500">?</span>}
    </div>
  );
}

function Stack({ kind, size, step, headTitle, headSub, children }) {
  const L = size.layers;
  const inLayers = step >= 1 && step <= L;
  const bert = kind === "bert";
  return (
    <div className="flex flex-col gap-1.5">
      <Box color={HEAD} on={step === L + 1} title={headTitle} sub={headSub} />
      <Arrow />
      <div className="flex gap-2">
        <div className={`flex-1 rounded-lg border border-dashed border-gray-300 p-2 transition-shadow duration-150 ${inLayers ? "shadow-[0_0_0_2px_rgba(17,24,39,0.6)]" : ""}`}>
          <p className="mb-1.5 flex items-baseline justify-between text-[11px] text-gray-500">
            <span>{bert ? "Encoder block" : "Decoder block"}</span>
            <span className="tabular-nums">
              {inLayers ? `layer ${step} of ` : "× "}
              <span key={L} className="inline-block animate-pop-in font-medium text-gray-900">{L}</span>
            </span>
          </p>
          <div className="space-y-1">
            <Sub color={NORM} label="Add & layer norm" />
            <Sub color={FFN} label="Feed-forward" detail={`${size.hidden} → ${size.hidden * 4} → ${size.hidden}`} />
            <Sub color={NORM} label="Add & layer norm" />
            <Sub color={ATTN} label={bert ? "Self-attention" : "Masked self-attention"} detail={`${size.heads} heads · ${bert ? "both directions" : "earlier tokens only"}`} />
          </div>
        </div>
        {/* One tick per layer, filling bottom-up as the pass climbs the stack */}
        <div className="flex w-2.5 flex-col-reverse gap-px" role="img" aria-label={`${L} stacked layers`}>
          {Array.from({ length: L }, (_, i) => (
            <span
              key={`${L}-${i}`}
              className="min-h-px flex-1 animate-fade-in rounded-[1px] transition-colors duration-100"
              style={{ background: step > i ? ATTN : "#d1d5db", animationDelay: `${i * 12}ms` }}
            />
          ))}
        </div>
      </div>
      <Arrow />
      <Box color={EMB} on={step === 0} title={bert ? "Token + segment + position embeddings" : "Token + position embeddings"} sub={`Each token becomes a ${size.hidden}-number vector`} />
      <Arrow />
      {children}
    </div>
  );
}

function HeadPicker({ heads, head, onChange, total }) {
  return (
    <div className="mb-3 space-y-1.5">
      <div role="radiogroup" aria-label="Attention head" className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs text-gray-500">Head</span>
        {heads.map((h) => (
          <button
            key={h}
            type="button"
            role="radio"
            aria-checked={head === h}
            onClick={() => onChange(h)}
            className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs transition ${head === h ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-600 hover:border-gray-400 hover:text-gray-900"}`}
          >
            {h}
          </button>
        ))}
      </div>
      <p key={head} className="animate-fade-in text-xs text-gray-600">
        {HEADS[head].note} <span className="text-gray-400">{heads.length} common patterns shown; each layer of this model has {total} heads.</span>
      </p>
    </div>
  );
}

export function MaskMatrix({ tokens, causal, sel, onSelect, head = "Word links" }) {
  const id = useId().replace(/:/g, "");
  const [ref, width] = useWidth(360);
  const A = attention(tokens, causal, head);
  const n = tokens.length;
  const label = 70;
  const top = 62;
  const cell = Math.max(14, Math.min(28, Math.floor((width - label - 46) / n)));
  return (
    <div ref={ref}>
      <svg width={label + cell * n + 44} height={top + cell * n + 2} className="block" role="img" aria-label={causal ? "Causal attention mask: each token sees itself and earlier tokens only" : "Full attention mask: every token sees every other token"}>
        <defs>
          <pattern id={`hatch-${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" fill="#f9fafb" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="#d1d5db" strokeWidth="1.5" />
          </pattern>
        </defs>
        {tokens.map((t, j) => (
          <text key={`c${j}`} transform={`translate(${label + j * cell + cell / 2 + 3} ${top - 6}) rotate(-55)`} className="animate-fade-in fill-gray-500 text-[10px]">
            {t}
          </text>
        ))}
        {tokens.map((t, i) => {
          const max = Math.max(...A[i]);
          return (
            <g key={`r${i}`} onClick={() => onSelect(i)} className="cursor-pointer">
              <text x={label - 6} y={top + i * cell + cell / 2} dy="0.32em" textAnchor="end" className={`text-[10px] ${i === sel ? "fill-gray-900 font-medium" : "fill-gray-500"}`}>
                {t}
              </text>
              {tokens.map((_, j) => {
                const masked = causal && j > i;
                return (
                  <rect
                    key={j}
                    x={label + j * cell + 1}
                    y={top + i * cell + 1}
                    width={cell - 2}
                    height={cell - 2}
                    rx="2"
                    style={{ fill: masked ? `url(#hatch-${id})` : mix(NEUTRAL, NEG, A[i][j] / max) }}
                    opacity={masked || i === sel ? 1 : 0.35}
                    className="animate-fade-in transition-[fill,opacity] duration-300"
                  >
                    <title>{masked ? `${t} cannot see ${tokens[j]} (masked)` : `${t} → ${tokens[j]}: ${Math.round(A[i][j] * 100)}% of its attention`}</title>
                  </rect>
                );
              })}
            </g>
          );
        })}
        <rect x={label - 1} y={top + sel * cell} width={cell * n + 2} height={cell} rx="3" fill="none" stroke="#111827" strokeWidth="1.5" className="pointer-events-none transition-all duration-300 ease-ios" />
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Swatch color={NEG} label="Can attend (darker = more weight)" />
        {causal && (
          <span className="flex items-center gap-1.5 text-xs text-gray-600">
            <svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" fill={`url(#hatch-${id})`} /></svg>
            Masked (future token)
          </span>
        )}
      </div>
    </div>
  );
}

export function Predictions({ title, items, show, placeholder }) {
  return (
    <div className="rounded-md bg-gray-50 p-3">
      <p className="mb-2 text-xs text-gray-500">{title}</p>
      {show ? (
        <ul className="space-y-1">
          {items.map(([label, p], i) => (
            <li key={label} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-xs">
              <span className={i === 0 ? "font-medium text-gray-900" : "text-gray-600"}>{label}</span>
              <span className="h-2 rounded-xs bg-gray-200">
                <span className="block h-full origin-left animate-grow-x rounded-xs" style={{ width: `${p * 100}%`, background: i === 0 ? HEAD : "#9ca3af", animationDelay: `${i * 70}ms` }} />
              </span>
              <span className="text-right tabular-nums text-gray-700">{Math.round(p * 100)}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-gray-400">{placeholder}</p>
      )}
    </div>
  );
}

function specTable(sizes, kind) {
  const names = Object.keys(sizes);
  const row = (label, f) => [label, ...names.map((n) => f(sizes[n]))];
  return {
    columns: ["", ...names],
    rows: [
      row("Layers", (s) => s.layers),
      row("Hidden size", (s) => s.hidden.toLocaleString()),
      row("Attention heads", (s) => s.heads),
      row("Feed-forward size", (s) => (s.hidden * 4).toLocaleString()),
      row("Max tokens", (s) => s.context.toLocaleString()),
      row("Parameters", (s) => s.params),
      row("Attention", () => (kind === "bert" ? "Bidirectional" : "Causal (left to right)")),
      row("Pretraining", () => (kind === "bert" ? "Masked LM + next sentence" : "Next-token prediction")),
    ],
  };
}

// --- BERT --------------------------------------------------------------------
// Lowercase, as in bert-base-uncased
const MLM_TOKENS = ["[CLS]", "i", "went", "to", "the", "[MASK]", "to", "deposit", "money", ".", "[SEP]"];
const MLM_MASK = 5;
const MLM_PRED = [
  ["bank", 0.72],
  ["branch", 0.09],
  ["atm", 0.04],
  ["office", 0.03],
  ["store", 0.02],
];
const NSP_A = ["[CLS]", "i", "went", "to", "the", "bank", "[SEP]"];
const NSP_B = {
  "Follows on": { tokens: ["i", "deposited", "money", "[SEP]"], pred: [["IsNext", 0.94], ["NotNext", 0.06]] },
  Unrelated: { tokens: ["penguins", "cannot", "fly", "[SEP]"], pred: [["NotNext", 0.93], ["IsNext", 0.07]] },
};

export function BertDemo() {
  const [sizeName, setSizeName] = useState("BERT-Base");
  const [task, setTask] = useState("Masked LM");
  const [pair, setPair] = useState("Follows on");
  const [sel, setSel] = useState(MLM_MASK);
  const [head, setHead] = useState(BERT_HEADS[0]);
  const size = BERT_SIZES[sizeName];
  const pass = useForwardPass(size.layers);
  const mlm = task === "Masked LM";
  const tokens = mlm ? MLM_TOKENS : [...NSP_A, ...NSP_B[pair].tokens];

  const changeTask = (t) => {
    setTask(t);
    setSel(t === "Masked LM" ? MLM_MASK : 0);
    pass.reset();
  };

  return (
    <ChartCard
      title="BERT: an encoder-only transformer"
      subtitle="Every token attends to every other token, in both directions. Run a forward pass, then click a row of the mask."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills
            label="Model size"
            options={Object.keys(BERT_SIZES)}
            value={sizeName}
            onChange={(v) => {
              setSizeName(v);
              pass.reset();
            }}
          />
          <Pills label="Pretraining task" options={["Masked LM", "Next sentence"]} value={task} onChange={changeTask} />
          <Button primary icon="play" onClick={() => pass.run()} disabled={pass.running}>
            Forward pass
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={EMB} label="Embeddings" />
          <Swatch color={ATTN} label="Self-attention" />
          <Swatch color={FFN} label="Feed-forward" />
          <Swatch color={HEAD} label="Output head" />
          {!mlm && <Swatch color={SEG_B} label="Sentence B" />}
        </div>
      }
      table={specTable(BERT_SIZES, "bert")}
    >
      <ShapeStrip layers={bertShapes(size, tokens.length, task)} caption={`One encoder block in detail; ${sizeName} stacks ${size.layers} of them. Each slice is one token’s vector.`} initial={3} />
      <div className="grid gap-8 md:grid-cols-2">
        <Stack
          kind="bert"
          size={size}
          step={pass.step}
          headTitle={mlm ? "Masked LM head" : "Next-sentence head on [CLS]"}
          headSub={mlm ? "Predicts the hidden word from the vector at [MASK]" : "Classifies the pair as IsNext or NotNext"}
        >
          <TokenChips tokens={tokens} mask={mlm ? MLM_MASK : -1} segB={mlm ? -1 : NSP_A.length} />
        </Stack>

        <div className="space-y-4">
          <div>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Attention mask: who can see whom</h3>
            <p className="mb-2 text-xs text-gray-500">Each row is a token; its cells show the tokens it reads. No cell is masked.</p>
            <HeadPicker heads={BERT_HEADS} head={head} onChange={setHead} total={size.heads} />
            <MaskMatrix key={task + pair} tokens={tokens} causal={false} sel={sel} onSelect={setSel} head={head} />
          </div>
          {mlm ? (
            <Predictions title="[MASK] →" items={MLM_PRED} show={pass.done} placeholder="Run a forward pass to fill in the mask." />
          ) : (
            <div className="space-y-2">
              <Pills
                label="Sentence B"
                options={Object.keys(NSP_B)}
                value={pair}
                onChange={(v) => {
                  setPair(v);
                  pass.reset();
                }}
              />
              <Predictions title="Does sentence B follow sentence A?" items={NSP_B[pair].pred} show={pass.done} placeholder="Run a forward pass to classify the pair." />
            </div>
          )}
        </div>
      </div>

      <p key={task} className="mt-5 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        {mlm
          ? "About 15% of tokens are hidden during pretraining. Because attention runs both ways, the [MASK] row draws on “deposit money” to its right as well as “went to the” to its left, which is how BERT knows this bank holds money and isn't a riverbank. Predictions are illustrative."
          : "Next-sentence prediction reads both sentences at once, separated by [SEP], with a segment embedding marking sentence B. The [CLS] vector summarises the pair and feeds a small classifier. Fine-tuning reuses the same trick: swap this head for one that does sentiment, entity tagging, or question answering. Predictions are illustrative."}
      </p>
    </ChartCard>
  );
}

// --- GPT ---------------------------------------------------------------------
const PROMPT = ["I", "went", "to", "the", "bank", "to"];
const CONTINUATION = [
  { tok: "deposit", pred: [["deposit", 0.41], ["get", 0.18], ["withdraw", 0.12], ["pay", 0.06]] },
  { tok: "money", pred: [["money", 0.63], ["a", 0.14], ["my", 0.09], ["cash", 0.05]] },
  { tok: ".", pred: [[".", 0.48], ["and", 0.21], ["there", 0.08], [",", 0.07]] },
];

export function GptDemo() {
  const [sizeName, setSizeName] = useState("GPT-1");
  const [gen, setGen] = useState(0);
  const [sel, setSel] = useState(PROMPT.length - 1);
  const [head, setHead] = useState(GPT_HEADS[0]);
  const size = GPT_SIZES[sizeName];
  const pass = useForwardPass(size.layers);
  const tokens = [...PROMPT, ...CONTINUATION.slice(0, gen).map((c) => c.tok)];
  const finished = gen === CONTINUATION.length;

  function generate() {
    pass.run(() => {
      setGen(gen + 1);
      setSel(PROMPT.length + gen);
    });
  }
  function reset() {
    pass.reset();
    setGen(0);
    setSel(PROMPT.length - 1);
  }

  return (
    <ChartCard
      title="GPT: a decoder-only transformer"
      subtitle="Each token attends only to itself and the tokens before it. Generate one token at a time and watch the mask grow."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills
            label="Model size"
            options={Object.keys(GPT_SIZES)}
            value={sizeName}
            onChange={(v) => {
              setSizeName(v);
              pass.reset();
            }}
          />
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
          <Swatch color={EMB} label="Embeddings" />
          <Swatch color={ATTN} label="Masked self-attention" />
          <Swatch color={FFN} label="Feed-forward" />
          <Swatch color={HEAD} label="Output head" />
        </div>
      }
      table={specTable(GPT_SIZES, "gpt")}
    >
      <ShapeStrip layers={gptShapes(sizeName, size, tokens.length)} caption={`One decoder block in detail; ${sizeName} stacks ${size.layers}. The sequence grows by one slice per generated token.`} initial={3} />
      <div className="grid gap-8 md:grid-cols-2">
        <Stack kind="gpt" size={size} step={pass.step} headTitle="Language-model head" headSub="Turns the last token's vector into next-token probabilities">
          <TokenChips tokens={tokens} fresh={gen > 0 ? PROMPT.length : -1} pending={pass.running} />
        </Stack>

        <div className="space-y-4">
          <div>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Attention mask: who can see whom</h3>
            <p className="mb-2 text-xs text-gray-500">Each row is a token; everything right of the diagonal is masked, so no token sees the future.</p>
            <HeadPicker heads={GPT_HEADS} head={head} onChange={setHead} total={size.heads} />
            <MaskMatrix tokens={tokens} causal sel={Math.min(sel, tokens.length - 1)} onSelect={setSel} head={head} />
          </div>
          <Predictions
            title={gen ? `Next token after “${tokens[tokens.length - 2]}”` : "Next token"}
            items={gen ? CONTINUATION[gen - 1].pred : []}
            show={gen > 0 && !pass.running}
            placeholder={pass.running ? "Running the stack…" : "Generate to predict the next token."}
          />
        </div>
      </div>

      <p className="mt-5 border-t border-gray-100 pt-3 text-xs text-gray-600">
        GPT is trained to predict the next token, so it can never look ahead: the mask hides every later position. To write text it runs the whole stack once per token and feeds each pick back in as input, which is why it generates fluently but, unlike BERT, can&rsquo;t use the words that come after a gap. Probabilities are illustrative.
      </p>
    </ChartCard>
  );
}
