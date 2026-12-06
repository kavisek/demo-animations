"use client";

// Sequence models: a recurrent cell that rolls and unrolls through time, and self-attention heads.
import { useEffect, useState } from "react";
import { ChartCard, Pills, useWidth } from "@/components/charts/chartKit";
import { Button, NEG, POS, Swatch, diverging, fmt, hash, hashString, mix } from "@/components/nn/nnKit";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const sub = (n) => [...String(n)].map((d) => SUB[d]).join("");

// --- Recurrent network -------------------------------------------------------
const WORDS = ["The", "cat", "sat", "on", "the", "mat"];
const HID = 4;

// h_t = tanh(W_x · x_t + W_h · h_{t-1}), with word embeddings and weights from a hash
const STATES = (() => {
  const out = [];
  let h = Array(HID).fill(0);
  for (const w of WORDS) {
    const x = Array.from({ length: HID }, (_, k) => hashString(w.toLowerCase(), k) * 2 - 1);
    h = Array.from({ length: HID }, (_, j) =>
      Math.tanh(x.reduce((s, xi, i) => s + xi * (hash(11, i, j) * 2 - 1) * 0.9, 0) + h.reduce((s, hi, i) => s + hi * (hash(23, i, j) * 2 - 1) * 0.8, 0)),
    );
    out.push(h);
  }
  return out;
})();

export function RnnDemo() {
  const [ref, width] = useWidth();
  const [mode, setMode] = useState("Unrolled");
  const [step, setStep] = useState(0); // tokens processed so far
  const [playing, setPlaying] = useState(true);
  const T = WORDS.length;
  const rolled = mode === "Rolled";
  const active = step - 1;

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setStep((s) => (s >= T ? 0 : s + 1)), step === 0 ? 700 : step >= T ? 2400 : 1100);
    return () => clearTimeout(t);
  }, [playing, step, T]);

  const H = 250;
  const slot = (width - 40) / T;
  const CW = Math.max(44, Math.min(78, slot - 26));
  const CH = 62;
  const cellTop = 66;
  const cy = cellTop + CH / 2;
  const chipY = 194;
  const cx = (t) => 20 + slot * (t + 0.5);
  const mid = width / 2;
  const cellX = (t) => (rolled ? mid : cx(t));
  const shownCell = Math.max(active, 0);
  const r = mid + CW / 2;
  const loop = `M${r},${cy} C${r + 50},${cy} ${r + 50},${cellTop - 34} ${mid + 14},${cellTop - 34} Q${mid},${cellTop - 34} ${mid},${cellTop - 4}`;

  return (
    <ChartCard
      title="Recurrent network reading a sentence"
      subtitle="One cell with one set of weights, run once per word"
      controls={<Pills label="View" options={["Unrolled", "Rolled"]} value={mode} onChange={setMode} />}
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={POS} label="Positive state" />
          <Swatch color={NEG} label="Negative state" />
        </div>
      }
      table={{
        columns: ["Step", "Word", ...Array.from({ length: HID }, (_, k) => `h${k + 1}`)],
        rows: WORDS.map((w, t) => [`t = ${t + 1}`, w, ...STATES[t].map((v) => fmt(v))]),
      }}
    >
      <div ref={ref} className="relative overflow-hidden" style={{ height: H }}>
        <svg width={width} height={H} className="pointer-events-none absolute inset-0" aria-hidden="true">
          <defs>
            {[
              ["rnn-gray", "#9ca3af"],
              ["rnn-blue", "#2563eb"],
            ].map(([id, c]) => (
              <marker key={id} id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0,0 L8,4 L0,8 Z" fill={c} />
              </marker>
            ))}
          </defs>

          {/* Unrolled: the hidden state passes right, from each copy of the cell to the next */}
          <g style={{ opacity: rolled ? 0 : 1, transitionDelay: rolled ? "0ms" : "450ms" }} className="transition-opacity duration-300">
            {WORDS.map((_, t) => {
              const x1 = t === 0 ? 2 : cx(t - 1) + CW / 2 + 2;
              const x2 = cx(t) - CW / 2 - 3;
              const hot = t === active;
              return (
                <g key={t}>
                  <line x1={x1} y1={cy} x2={x2} y2={cy} stroke={hot ? "#2563eb" : "#9ca3af"} strokeWidth={hot ? 2 : 1.5} markerEnd={`url(#rnn-${hot ? "blue" : "gray"})`} className="transition-[stroke] duration-300" />
                  {hot && (
                    <line key={step} x1={x1} y1={cy} x2={x2} y2={cy} pathLength="1" strokeDasharray="0.2 1" strokeWidth="3" strokeLinecap="round" stroke="#2563eb" className="animate-signal" />
                  )}
                  {x2 - x1 > 22 && (
                    <text x={(x1 + x2) / 2} y={cy - 7} textAnchor="middle" className="fill-gray-500 text-[10px]">
                      h{sub(t)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Rolled: the same state loops back into the cell */}
          <g style={{ opacity: rolled ? 1 : 0, transitionDelay: rolled ? "450ms" : "0ms" }} className="transition-opacity duration-300">
            <path d={loop} fill="none" stroke="#2563eb" strokeWidth="1.8" markerEnd="url(#rnn-blue)" />
            <text x={r + 44} y={cellTop - 30} className="fill-gray-600 text-[11px]">
              h{active > 0 ? sub(active) : "ₜ₋₁"}
            </text>
          </g>
        </svg>

        {WORDS.map((w, t) => {
          const done = t <= active;
          const visible = rolled ? t === shownCell : true;
          const state = rolled ? STATES[active] : STATES[t];
          const filled = rolled ? active >= 0 : done;
          return (
            <div
              key={t}
              style={{
                left: cellX(t) - CW / 2,
                top: cellTop,
                width: CW,
                height: CH,
                opacity: visible ? 1 : 0,
                transitionDelay: `${(rolled ? t : T - t) * 45}ms`,
                animationDelay: `${t * 90}ms`,
              }}
              className="absolute animate-fade-up transition-[left,opacity] duration-700 ease-ios"
            >
              <div
                className={`flex h-full flex-col items-center justify-center gap-1.5 rounded-lg border bg-white transition-[box-shadow,border-color] duration-300 ${
                  t === active || (rolled && active >= 0) ? "border-blue-500 shadow-md ring-2 ring-blue-500/20" : done ? "border-gray-300" : "border-dashed border-gray-300"
                }`}
              >
                <span className="text-[10px] text-gray-500">{rolled ? "RNN cell" : `t = ${t + 1}`}</span>
                <span className="flex gap-0.5">
                  {Array.from({ length: HID }, (_, k) => (
                    <span
                      key={k}
                      title={filled ? `h${k + 1} = ${fmt(state[k])}` : undefined}
                      style={{ background: filled ? diverging(state[k]) : "#f3f4f6", transitionDelay: `${300 + k * 50}ms` }}
                      className="h-3.5 w-3.5 rounded-xs transition-colors duration-300"
                    />
                  ))}
                </span>
              </div>
              {/* Input arrow from the word below */}
              <span className="absolute left-1/2 top-full h-[52px] w-px -translate-x-1/2 bg-gray-300" />
              <span className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-x-4 border-b-[6px] border-x-transparent border-b-gray-400" />
            </div>
          );
        })}

        {WORDS.map((w, t) => {
          const left = rolled ? mid + (t - active) * 74 : cx(t);
          const gone = rolled && t < active;
          const now = t === active;
          return (
            <span
              key={t}
              style={{ left, top: chipY, opacity: gone ? 0 : 1, animationDelay: `${t * 90}ms` }}
              className={`absolute -translate-x-1/2 animate-fade-in whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm transition-[left,opacity,background-color,border-color,color] duration-700 ease-ios ${
                now ? "border-blue-500 bg-blue-600 text-white" : t < active ? "border-blue-200 bg-blue-50 text-blue-800" : "border-gray-300 bg-white text-gray-700"
              }`}
            >
              {w}
              <span className="sr-only">{now ? " (reading)" : ""}</span>
            </span>
          );
        })}
      </div>

      {/* The hidden state over time: each column is one step */}
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4 border-t border-gray-100 pt-4">
        <div>
          <p className="mb-1.5 text-xs text-gray-500">Hidden state after each word</p>
          <div className="grid gap-0.5" style={{ gridTemplateColumns: `1.5rem repeat(${T}, 2.75rem)` }}>
            <span />
            {WORDS.map((w, t) => (
              <span key={t} className={`truncate text-center text-[10px] ${t <= active ? "text-gray-700" : "text-gray-400"}`}>
                {w}
              </span>
            ))}
            {Array.from({ length: HID }, (_, k) => (
              <Row key={k} k={k} active={active} />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button icon={playing ? "pause" : "play"} onClick={() => setPlaying((v) => !v)}>
            {playing ? "Pause" : "Play"}
          </Button>
          <Button
            icon="skip-next"
            onClick={() => {
              setPlaying(false);
              setStep((s) => (s >= T ? 0 : s + 1));
            }}
          >
            Step
          </Button>
        </div>
      </div>
      <p key={mode} className="mt-3 animate-fade-in text-xs text-gray-600">
        {rolled
          ? "Rolled up, an RNN is a single cell with a loop: its output state feeds back in as an input at the next step."
          : "Unrolled, the same cell is drawn once per word, so you can follow the hidden state as it carries context from left to right."}
      </p>
    </ChartCard>
  );
}

function Row({ k, active }) {
  return (
    <>
      <span className="self-center text-[10px] text-gray-500">h{sub(k + 1)}</span>
      {WORDS.map((_, t) => {
        const on = t <= active;
        const v = STATES[t][k];
        return (
          <span
            key={t}
            style={{ background: on ? diverging(v) : "#f9fafb", color: on && Math.abs(v) > 0.55 ? "#fff" : "#374151" }}
            className="flex h-5 items-center justify-center rounded-xs text-[10px] tabular-nums transition-colors duration-500"
          >
            {on && fmt(v, 1)}
          </span>
        );
      })}
    </>
  );
}

// --- Self-attention ----------------------------------------------------------
const TOKENS = ["The", "animal", "didn't", "cross", "the", "street", "because", "it", "was", "too", "tired"];
const NOUNS = new Set([1, 5]);
const CONTENT = new Set([1, 3, 5, 10]);
const IT = 7;

// Each head scores every (query, key) pair; softmax turns a row of scores into weights that sum to 1
const HEADS = [
  {
    name: "Coreference",
    note: "links a pronoun to the noun it stands for: “it” attends to “animal”, and “tired” does too.",
    score: (i, j) => {
      if (i === IT || i === 10) return j === 1 ? 5 : j === 5 ? 2.4 : j === i ? 1.5 : 0;
      return j === i ? 3 : NOUNS.has(j) ? 1 : 0;
    },
  },
  {
    name: "Previous word",
    note: "looks one word back, the kind of positional pattern early layers learn.",
    score: (i, j) => (j === i - 1 ? 4.5 : j === i ? (i === 0 ? 4.5 : 1) : 0),
  },
  {
    name: "Next word",
    note: "looks one word ahead.",
    score: (i, j) => (j === i + 1 ? 4.5 : j === i ? (i === TOKENS.length - 1 ? 4.5 : 1) : 0),
  },
  {
    name: "Broad context",
    note: "spreads its attention over nearby content words to gather the gist of the sentence.",
    score: (i, j) => -Math.abs(i - j) * 0.3 + (CONTENT.has(j) ? 1.4 : 0),
  },
];

function softmax(xs) {
  const m = Math.max(...xs);
  const e = xs.map((x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

const ATTENTION = Object.fromEntries(HEADS.map((h) => [h.name, TOKENS.map((_, i) => softmax(TOKENS.map((_, j) => h.score(i, j))))]));
const pct = (a) => `${Math.round(a * 100)}%`;

export function AttentionDemo() {
  const [ref, width] = useWidth();
  const [head, setHead] = useState(HEADS[0].name);
  const [view, setView] = useState("Lines");
  const [sel, setSel] = useState(IT);
  const [hover, setHover] = useState(null);
  const q = hover ?? sel;
  const A = ATTENTION[head];
  const info = HEADS.find((h) => h.name === head);

  return (
    <ChartCard
      title="Self-attention, one head at a time"
      subtitle="Every word (query) takes a weighted mix of every word (key). Pick a word to see where it looks."
      controls={<Pills label="Head" options={HEADS.map((h) => h.name)} value={head} onChange={setHead} />}
      legend={<Pills label="View" options={["Lines", "Matrix"]} value={view} onChange={setView} />}
      table={{ columns: ["Key", `Attention from “${TOKENS[q]}”`], rows: TOKENS.map((t, j) => [t, pct(A[q][j])]) }}
    >
      <div ref={ref} onMouseLeave={() => setHover(null)}>
        {view === "Lines" ? (
          <AttentionLines width={width} A={A} q={q} sel={sel} onSelect={setSel} onHover={setHover} />
        ) : (
          <AttentionMatrix A={A} q={q} onSelect={setSel} onHover={setHover} />
        )}
      </div>
      <p key={`${head}${q}`} className="mt-3 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        <span className="font-medium text-gray-900">{head}</span> {info.note} From “{TOKENS[q]}”, the strongest link is to “
        {TOKENS[A[q].indexOf(Math.max(...A[q]))]}” ({pct(Math.max(...A[q]))}).
      </p>
    </ChartCard>
  );
}

function AttentionLines({ width, A, q, sel, onSelect, onHover }) {
  const ROW = 26;
  const top = 34;
  const H = top + TOKENS.length * ROW;
  const x1 = Math.round(width * 0.3);
  const x2 = Math.round(width * 0.7);
  const y = (i) => top + i * ROW + ROW / 2;
  const midX = (x1 + x2) / 2;

  return (
    <svg width={width} height={H} className="block" role="img" aria-label={`Attention from “${TOKENS[q]}” to every word`}>
      <text x={x1} y={14} textAnchor="end" className="fill-gray-500 text-[11px]">Query</text>
      <text x={x2} y={14} className="fill-gray-500 text-[11px]">Key</text>

      {/* Every pair has a line; only the selected query's lines are visible, so switching words cross-fades */}
      {TOKENS.map((_, i) =>
        TOKENS.map((_, j) => {
          const a = A[i][j];
          const on = i === q;
          return (
            <path
              key={`${i}.${j}`}
              d={`M${x1 + 6},${y(i)} C${midX},${y(i)} ${midX},${y(j)} ${x2 - 6},${y(j)}`}
              fill="none"
              stroke={NEG}
              strokeLinecap="round"
              style={{ strokeWidth: on ? 0.5 + a * 10 : 1, opacity: on ? 0.08 + a * 0.92 : 0.03 }}
              className="transition-[stroke-width,opacity] duration-500"
            />
          );
        }),
      )}

      {TOKENS.map((t, i) => (
        <g
          key={`q${i}`}
          role="button"
          tabIndex={0}
          aria-pressed={i === sel}
          aria-label={`Query “${t}”`}
          onClick={() => onSelect(i)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(i)}
          onMouseEnter={() => onHover(i)}
          onFocus={() => onHover(i)}
          style={{ animationDelay: `${i * 40}ms` }}
          className="cursor-pointer animate-fade-in focus:outline-hidden"
        >
          <rect x={0} y={y(i) - ROW / 2 + 2} width={x1 + 4} height={ROW - 4} rx="4" fill={i === q ? "#eff6ff" : "transparent"} className="transition-colors" />
          <text x={x1} y={y(i)} dy="0.34em" textAnchor="end" className={`text-[13px] transition-colors ${i === q ? "fill-blue-700 font-medium" : "fill-gray-700"}`}>
            {t}
          </text>
          {i === sel && <circle cx={x1 + 4} cy={y(i)} r="2.5" fill="#2563eb" />}
        </g>
      ))}

      {TOKENS.map((t, j) => {
        const a = A[q][j];
        return (
          <g key={`k${j}`} style={{ animationDelay: `${j * 40}ms` }} className="animate-fade-in">
            <rect x={x2 - 2} y={y(j) - ROW / 2 + 2} width={Math.max(0, width - x2 - 6)} height={ROW - 4} rx="4" fill={NEG} style={{ opacity: a * 0.35 }} className="transition-opacity duration-500" />
            <text x={x2 + 4} y={y(j)} dy="0.34em" className="fill-gray-800 text-[13px]">
              {t}
            </text>
            <text x={width - 10} y={y(j)} dy="0.34em" textAnchor="end" style={{ opacity: a >= 0.03 ? 1 : 0 }} className="fill-gray-600 text-[11px] tabular-nums transition-opacity duration-300">
              {pct(a)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function AttentionMatrix({ A, q, onSelect, onHover }) {
  return (
    <div className="overflow-x-auto">
      <div className="mx-auto grid w-fit gap-0.5" style={{ gridTemplateColumns: `auto repeat(${TOKENS.length}, minmax(1.25rem, 2.25rem))` }}>
        <span className="self-end pb-1 pr-2 text-right text-[10px] text-gray-400">query ↓ key →</span>
        {TOKENS.map((t, j) => (
          <span key={j} className="flex h-16 items-end justify-center pb-1 text-[11px] text-gray-600 [writing-mode:vertical-rl] rotate-180">
            {t}
          </span>
        ))}
        {TOKENS.map((t, i) => (
          <MatrixRow key={i} t={t} i={i} row={A[i]} on={i === q} onSelect={onSelect} onHover={onHover} />
        ))}
      </div>
    </div>
  );
}

function MatrixRow({ t, i, row, on, onSelect, onHover }) {
  return (
    <>
      <button
        type="button"
        onClick={() => onSelect(i)}
        onMouseEnter={() => onHover(i)}
        className={`pr-2 text-right text-xs transition-colors ${on ? "font-medium text-blue-700" : "text-gray-700 hover:text-blue-700"}`}
      >
        {t}
      </button>
      {row.map((a, j) => (
        <span
          key={j}
          title={`${t} → ${TOKENS[j]}: ${pct(a)}`}
          onMouseEnter={() => onHover(i)}
          onClick={() => onSelect(i)}
          style={{ background: mix("#ffffff", NEG, Math.min(1, a * 1.15)), transitionDelay: `${(i + j) * 12}ms` }}
          className={`aspect-square cursor-pointer rounded-xs transition-colors duration-500 ${on ? "outline-2 outline-blue-700" : ""}`}
        />
      ))}
    </>
  );
}
