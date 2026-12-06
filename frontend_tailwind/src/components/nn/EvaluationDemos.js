"use client";

// Evaluation: ROC-AUC and average precision for a binary classifier; a confusion matrix and
// One-vs-Rest ROC and precision-recall curves for a multi-class digit classifier.
import { useEffect, useRef, useState } from "react";
import { ChartCard, Pills, useCountUp, useWidth } from "@/components/charts/chartKit";
import { GRAD, NEG, POS, Swatch, hash, mix } from "@/components/nn/nnKit";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;

// --- Confusion matrix --------------------------------------------------------
// The digit classifier from "CNN feature maps", evaluated on a held-out set after more and more training
const CLASSES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const CONFUSABLE = { 0: [6, 8], 1: [7], 2: [7, 3], 3: [5, 8], 4: [9], 5: [3, 6], 6: [0, 5], 7: [1, 9], 8: [3, 0], 9: [4, 7] };
const EPOCHS = [
  { name: "Epoch 1", q: 0.62 },
  { name: "Epoch 5", q: 0.86 },
  { name: "Epoch 20", q: 0.965 },
];

// Rows are actual classes, columns predicted. Each row splits its errors mostly across look-alike digits.
function confusion(q) {
  return CLASSES.map((c) => {
    const n = 90 + Math.floor(hash(c, 1) * 25);
    const diag = Math.round(n * Math.max(0.3, 1 - (1 - q) * (0.55 + hash(c, 2) * 0.9)));
    const weights = CLASSES.map((j) => (j === c ? 0 : (CONFUSABLE[c].includes(j) ? 7 : 1) * (0.3 + hash(c, j, 3))));
    const total = sum(weights);
    const raw = weights.map((w) => ((n - diag) * w) / total);
    const row = raw.map(Math.floor);
    // Largest remainder, so every row still adds up to n
    const order = CLASSES.filter((j) => j !== c).sort((a, b) => raw[b] - row[b] - (raw[a] - row[a]));
    for (let k = 0; k < n - diag - sum(row); k++) row[order[k]] += 1;
    row[c] = diag;
    return row;
  });
}

const MATRICES = Object.fromEntries(EPOCHS.map((e) => [e.name, confusion(e.q)]));
// Error colours use epoch 1's worst cell as full strength, so errors visibly fade as training goes on
const OFF_MAX = Math.max(...MATRICES[EPOCHS[0].name].flatMap((r, i) => r.filter((_, j) => j !== i)));

function classStats(M) {
  const colSums = CLASSES.map((j) => sum(M.map((r) => r[j])));
  return CLASSES.map((c) => {
    const recall = M[c][c] / sum(M[c]);
    const precision = colSums[c] ? M[c][c] / colSums[c] : 0;
    return { c, recall, precision, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
  });
}

export function ConfusionMatrixDemo() {
  const [ref, width] = useWidth();
  const [epoch, setEpoch] = useState(EPOCHS[1].name);
  const [mode, setMode] = useState("Counts");
  const [hover, setHover] = useState(null); // [actual, predicted]
  const M = MATRICES[epoch];
  const stats = classStats(M);
  const total = sum(M.flat());
  const correct = sum(CLASSES.map((c) => M[c][c]));
  const accuracy = useCountUp(correct / total, 900);
  const macroF1 = sum(stats.map((s) => s.f1)) / CLASSES.length;

  // The single largest error, shown when nothing is hovered
  let worst = [0, 1];
  CLASSES.forEach((i) => CLASSES.forEach((j) => i !== j && M[i][j] > M[worst[0]][worst[1]] && (worst = [i, j])));
  const [ai, pj] = hover ?? worst;

  const cell = Math.max(26, Math.min(42, Math.floor((Math.min(width, 520) - 40) / 10)));
  const value = (i, j) => (mode === "Counts" ? M[i][j] : M[i][j] / sum(M[i]));
  const label = (i, j) => (mode === "Counts" ? String(M[i][j]) : Math.round(value(i, j) * 100));
  const fill = (i, j) => (i === j ? mix("#ffffff", NEG, M[i][j] / sum(M[i])) : mix("#ffffff", GRAD, Math.min(1, M[i][j] / OFF_MAX)));
  const ink = (i, j) => (i === j && M[i][j] / sum(M[i]) > 0.55) || (i !== j && M[i][j] / OFF_MAX > 0.6) ? "#fff" : "#374151";
  const inFocus = (i, j) => !hover || i === hover[0] || j === hover[1];

  return (
    <ChartCard
      title="Digit classifier on 1,000 held-out images"
      subtitle="Rows are the true digit, columns the model's prediction. Hover a cell."
      controls={<Pills label="Training" options={EPOCHS.map((e) => e.name)} value={epoch} onChange={setEpoch} />}
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={NEG} label="Correct" />
          <Swatch color={GRAD} label="Error" />
          <Pills label="Values" options={["Counts", "Row %"]} value={mode} onChange={setMode} />
        </div>
      }
      table={{
        columns: ["Digit", "Support", "Precision", "Recall", "F1"],
        rows: stats.map((s) => [String(s.c), sum(M[s.c]), pct(s.precision, 1), pct(s.recall, 1), pct(s.f1, 1)]),
      }}
    >
      <div ref={ref} className="flex flex-wrap items-start justify-center gap-x-10 gap-y-6">
        <div onMouseLeave={() => setHover(null)}>
          <p className="mb-1 text-center text-xs text-gray-500" style={{ paddingLeft: 40 }}>
            Predicted
          </p>
          <div className="flex">
            <span className="flex w-5 items-center justify-center text-xs text-gray-500 [writing-mode:vertical-rl] rotate-180">Actual</span>
            <div className="grid gap-0.5" style={{ gridTemplateColumns: `1.25rem repeat(10, ${cell}px)` }}>
              <span />
              {CLASSES.map((j) => (
                <span key={j} className={`text-center text-xs tabular-nums ${hover?.[1] === j ? "font-medium text-gray-900" : "text-gray-500"}`}>
                  {j}
                </span>
              ))}
              {CLASSES.map((i) => (
                <Row key={i} i={i}>
                  <span className={`self-center pr-1 text-right text-xs tabular-nums ${hover?.[0] === i ? "font-medium text-gray-900" : "text-gray-500"}`}>{i}</span>
                  {CLASSES.map((j) => (
                    <button
                      key={j}
                      type="button"
                      aria-label={`Actual ${i}, predicted ${j}: ${M[i][j]} images`}
                      onMouseEnter={() => setHover([i, j])}
                      onFocus={() => setHover([i, j])}
                      style={{
                        height: cell,
                        background: fill(i, j),
                        color: ink(i, j),
                        opacity: inFocus(i, j) ? 1 : 0.35,
                        animationDelay: `${(i + j) * 18}ms`,
                        transitionDelay: `${(i + j) * 10}ms, ${(i + j) * 10}ms, 0ms`,
                      }}
                      className={`flex animate-pop-in items-center justify-center rounded-xs text-[10px] font-medium tabular-nums transition-[background-color,color,opacity] duration-500 focus:outline-hidden ${
                        hover?.[0] === i && hover?.[1] === j ? "ring-2 ring-gray-900" : ""
                      }`}
                    >
                      {M[i][j] > 0 && label(i, j)}
                    </button>
                  ))}
                </Row>
              ))}
            </div>
          </div>
        </div>

        <div className="w-full max-w-xs">
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Kpi label="Accuracy" value={pct(accuracy, 1)} />
            <Kpi label="Macro F1" value={pct(macroF1, 1)} />
          </div>
          <div className="mb-1 grid grid-cols-[1.25rem_1fr_1fr] gap-x-3 text-[10px] uppercase tracking-wide text-gray-500">
            <span />
            <span>Precision</span>
            <span>Recall</span>
          </div>
          <ul className="space-y-1">
            {stats.map((s) => {
              const on = !hover || hover[0] === s.c || hover[1] === s.c;
              return (
                <li key={s.c} style={{ opacity: on ? 1 : 0.35 }} className="grid grid-cols-[1.25rem_1fr_1fr] items-center gap-x-3 text-xs transition-opacity">
                  <span className="tabular-nums text-gray-700">{s.c}</span>
                  <MiniBar value={s.precision} color={POS} />
                  <MiniBar value={s.recall} color={NEG} />
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p key={`${ai}.${pj}.${epoch}`} className="mt-4 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        {ai === pj ? (
          <>
            <span className="font-medium text-gray-900">{M[ai][ai]}</span> of {sum(M[ai])} images of a {ai} were classified correctly ({pct(M[ai][ai] / sum(M[ai]), 1)} recall).
          </>
        ) : (
          <>
            {hover ? "" : "Most common mistake: "}
            <span className="font-medium text-gray-900">{M[ai][pj]}</span> images of a {ai} were predicted as {pj} ({pct(M[ai][pj] / sum(M[ai]), 1)} of all {ai}s).
          </>
        )}
      </p>
    </ChartCard>
  );
}

// Grid rows are flat in CSS grid; this only groups a row's cells in the JSX
function Row({ children }) {
  return <>{children}</>;
}

function Kpi({ label, value }) {
  return (
    <div className="rounded-md bg-gray-50 px-3 py-2">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

function MiniBar({ value, color }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2 flex-1 rounded-xs bg-gray-100">
        <span className="block h-full rounded-xs transition-[width] duration-700 ease-ios" style={{ width: pct(value, 1), background: color }} />
      </span>
      <span className="w-9 text-right tabular-nums text-gray-700">{pct(value, 0)}</span>
    </span>
  );
}

// --- Binary classifier scores, shared by the ROC and precision-recall demos ---
// A screening model: 60 positives among 400 cases (15%). Imbalanced on purpose: it is where AP and AUC disagree.
const N_POS = 60;
const N_NEG = 340;
const PREVALENCE = N_POS / (N_POS + N_NEG);
const MODELS = [
  { name: "Weak model", sep: 1.0 },
  { name: "Baseline CNN", sep: 2.0 },
  { name: "Tuned CNN", sep: 3.2 },
];

// Every model sees the same noise, so switching models moves the same cases: only the separation changes
function scores(sep, label, n) {
  return Array.from({ length: n }, (_, i) => {
    const u1 = hash(i, label, 1) + 1e-9;
    const u2 = hash(i, label, 2);
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return 1 / (1 + Math.exp(-(z + (label ? sep / 2 : -sep / 2))));
  });
}

function evaluate({ name, sep }) {
  const pos = scores(sep, 1, N_POS);
  const neg = scores(sep, 0, N_NEG);
  const ranked = [...pos.map((s) => [s, 1]), ...neg.map((s) => [s, 0])].sort((a, b) => b[0] - a[0]);
  // One operating point per distinct threshold: predict positive when score ≥ threshold
  const ops = [{ t: 1, tp: 0, fp: 0 }];
  // ROC as a step function on every false-positive level (roc[k]: TPR once k negatives are flagged),
  // PR on every recall level (pr[i]: precision at the i-th positive). The area under each step
  // curve is then exactly AUC (the Mann-Whitney statistic) and AP (as scikit-learn computes it).
  const roc = Array(N_NEG + 1).fill(0);
  const pr = Array(N_POS + 1).fill(1);
  let tp = 0;
  let fp = 0;
  for (const [s, y] of ranked) {
    if (y) {
      tp++;
      pr[tp] = tp / (tp + fp);
    } else fp++;
    roc[fp] = tp / N_POS;
    ops.push({ t: s, tp, fp });
  }
  const auc = sum(roc.slice(0, N_NEG)) / N_NEG;
  const ap = sum(pr.slice(1)) / N_POS;
  return { name, pos, neg, ops, roc, pr, auc, ap };
}

const EVALS = Object.fromEntries(MODELS.map((m) => [m.name, evaluate(m)]));

function confusionAt(ev, t) {
  const tp = ev.pos.filter((s) => s >= t).length;
  const fp = ev.neg.filter((s) => s >= t).length;
  const fn = N_POS - tp;
  const tn = N_NEG - fp;
  const precision = tp + fp ? tp / (tp + fp) : 1;
  const recall = tp / N_POS;
  return { tp, fp, fn, tn, precision, recall, fpr: fp / N_NEG, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
}

// Tweens an array of numbers towards `target` (same length), so curves morph between models in every browser
function useTween(target, duration = 700) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    const start = performance.now();
    let raf;
    const tick = (now) => {
      const k = Math.min(1, (now - start) / duration);
      const e = 1 - (1 - k) ** 3;
      const next = target.map((v, i) => from[i] + (v - from[i]) * e);
      current.current = next;
      setValue(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

const BINS = 20;
const histogram = (xs) => {
  const h = Array(BINS).fill(0);
  xs.forEach((s) => h[Math.min(BINS - 1, Math.floor(s * BINS))]++);
  return h.map((c) => c / xs.length);
};

function CurveDemo({ kind }) {
  const roc = kind === "roc";
  const [ref, width] = useWidth();
  const [model, setModel] = useState(MODELS[1].name);
  const [t, setT] = useState(0.5);
  const ev = EVALS[model];
  const steps = useTween(roc ? ev.roc : ev.pr);
  const score = useCountUp(roc ? ev.auc : ev.ap, 900);
  const at = confusionAt(ev, t);

  const S = Math.min(380, width >= 720 ? Math.floor(width * 0.48) : width);
  const m = { l: 44, r: 14, t: 14, b: 38 };
  const pw = S - m.l - m.r;
  const ph = S - m.t - m.b;
  const x = (v) => m.l + v * pw;
  const y = (v) => m.t + (1 - v) * ph;

  // Step path: ROC rises at each false-positive level, PR steps down at each recall level
  let d;
  if (roc) {
    d = `M${x(0)},${y(steps[0])}` + steps.slice(1).map((v, j) => ` L${x((j + 1) / N_NEG)},${y(steps[j])} L${x((j + 1) / N_NEG)},${y(v)}`).join("");
  } else {
    d = `M${x(0)},${y(steps[1])}` + steps.slice(1).map((v, i) => ` L${x((i + 1) / N_POS)},${y(v)}` + (i + 2 <= N_POS ? ` L${x((i + 1) / N_POS)},${y(steps[i + 2])}` : "")).join("");
  }
  const area = `${d} L${x(1)},${y(0)} L${x(0)},${y(0)} Z`;
  const point = roc ? [at.fpr, at.recall] : [at.recall, at.precision];

  // Drag along the curve to pick the nearest operating point's threshold
  function pick(e) {
    if (e.type === "pointermove" && !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best = null;
    let bestD = Infinity;
    for (const o of ev.ops) {
      const prec = o.tp + o.fp ? o.tp / (o.tp + o.fp) : 1;
      const [vx, vy] = roc ? [o.fp / N_NEG, o.tp / N_POS] : [o.tp / N_POS, prec];
      const dd = (x(vx) - px) ** 2 + (y(vy) - py) ** 2;
      if (dd < bestD) [bestD, best] = [dd, o];
    }
    if (best) setT(Math.min(1, Math.round(best.t * 1000) / 1000));
  }

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const metricName = roc ? "AUC" : "AP";
  const hPos = histogram(ev.pos);
  const hNeg = histogram(ev.neg);
  const hMax = Math.max(...hPos, ...hNeg);
  const sample = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

  return (
    <ChartCard
      title={roc ? "ROC curve: who gets caught, and at what cost" : "Precision-recall curve"}
      subtitle={`${N_POS} positives and ${N_NEG} negatives (${pct(PREVALENCE)} positive). Drag the threshold or along the curve.`}
      controls={<Pills label="Model" options={MODELS.map((mm) => mm.name)} value={model} onChange={setModel} />}
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={POS} label="Positive cases" />
          <Swatch color={NEG} label="Negative cases" />
        </div>
      }
      table={{
        columns: roc ? ["Threshold", "TPR (recall)", "FPR", "Precision"] : ["Threshold", "Recall", "Precision", "F1"],
        rows: sample.map((th) => {
          const c = confusionAt(ev, th);
          return roc ? [th.toFixed(1), pct(c.recall, 1), pct(c.fpr, 1), pct(c.precision, 1)] : [th.toFixed(1), pct(c.recall, 1), pct(c.precision, 1), pct(c.f1, 1)];
        }),
      }}
    >
      <div ref={ref} className="flex flex-wrap items-start justify-center gap-x-8 gap-y-6">
        <div className="relative">
          <svg width={S} height={S} className="block touch-none select-none" onPointerDown={pick} onPointerMove={pick} role="img" aria-label={`${roc ? "ROC" : "Precision-recall"} curve, ${metricName} ${(roc ? ev.auc : ev.ap).toFixed(3)}`}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
                <line x1={x(v)} x2={x(v)} y1={y(0)} y2={y(1)} stroke="#f3f4f6" />
                <text x={x(0) - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-gray-500 text-[10px] tabular-nums">{v}</text>
                <text x={x(v)} y={y(0) + 14} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">{v}</text>
              </g>
            ))}
            <text x={x(0.5)} y={S - 4} textAnchor="middle" className="fill-gray-600 text-[11px]">{roc ? "False positive rate" : "Recall"}</text>
            <text transform={`translate(11 ${y(0.5)}) rotate(-90)`} textAnchor="middle" className="fill-gray-600 text-[11px]">{roc ? "True positive rate (recall)" : "Precision"}</text>

            {/* What a random classifier scores */}
            {roc ? (
              <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#9ca3af" strokeDasharray="4 4" />
            ) : (
              <line x1={x(0)} y1={y(PREVALENCE)} x2={x(1)} y2={y(PREVALENCE)} stroke="#9ca3af" strokeDasharray="4 4" />
            )}
            {roc ? (
              <text transform={`translate(${x(0.6) + 6} ${y(0.6) + 6}) rotate(${(-Math.atan2(ph, pw) * 180) / Math.PI})`} className="fill-gray-500 text-[10px]">
                Random (0.5)
              </text>
            ) : (
              <text x={x(1) - 4} y={y(PREVALENCE) - 6} textAnchor="end" className="fill-gray-500 text-[10px]">
                Random ({PREVALENCE.toFixed(2)})
              </text>
            )}

            <path d={area} fill={NEG} fillOpacity="0.12" style={{ animationDelay: "700ms" }} className="animate-fade-in" />
            <path d={d} pathLength="1" fill="none" stroke={NEG} strokeWidth="2.5" strokeLinejoin="round" className="animate-draw [stroke-dasharray:1]" />

            {/* The operating point for the current threshold */}
            <g className="pointer-events-none">
              <line x1={x(point[0])} x2={x(point[0])} y1={y(point[1])} y2={y(0)} stroke="#111827" strokeOpacity="0.4" strokeDasharray="3 3" />
              <line x1={x(0)} x2={x(point[0])} y1={y(point[1])} y2={y(point[1])} stroke="#111827" strokeOpacity="0.4" strokeDasharray="3 3" />
              <circle cx={x(point[0])} cy={y(point[1])} r="6" fill="#111827" stroke="#fff" strokeWidth="2" />
            </g>
          </svg>
          <div className="pointer-events-none absolute rounded-md bg-white/90 px-3 py-1.5 text-right shadow-xs ring-1 ring-black/5" style={{ right: m.r + 8, top: roc ? y(0.35) : y(0.98) }}>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">{metricName}</p>
            <p className="text-2xl tabular-nums text-gray-900">{score.toFixed(3)}</p>
          </div>
        </div>

        <div className="w-full max-w-sm">
          <p className="mb-2 text-xs text-gray-500">Score distribution (share of each class)</p>
          <div className="relative flex h-28 items-end gap-px border-b border-gray-300">
            <div className="absolute inset-y-0 right-0 bg-gray-900/5 transition-[left] duration-150" style={{ left: pct(t, 1) }} />
            {hPos.map((p, b) => (
              <div key={b} className="relative flex h-full flex-1 items-end gap-px">
                <span className="flex-1 rounded-t-xs transition-[height] duration-700 ease-ios" style={{ height: pct(hNeg[b] / hMax, 1), background: NEG }} />
                <span className="flex-1 rounded-t-xs transition-[height] duration-700 ease-ios" style={{ height: pct(p / hMax, 1), background: POS }} />
              </div>
            ))}
            <div className="absolute inset-y-0 border-l-2 border-gray-900 transition-[left] duration-150" style={{ left: pct(t, 1) }}>
              <span className="absolute -top-1 left-1 whitespace-nowrap rounded-xs bg-gray-900 px-1 text-[10px] tabular-nums text-white">≥ {t.toFixed(2)}</span>
            </div>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-gray-500">
            <span>score 0</span>
            <span>predicted positive →</span>
            <span>1</span>
          </div>
          <label className="mt-3 flex items-center gap-3 text-xs text-gray-600">
            Threshold
            <input type="range" min="0" max="1" step="0.01" value={t} onChange={(e) => setT(+e.target.value)} className="flex-1 accent-blue-600" aria-label="Decision threshold" />
          </label>

          <div className="mt-4 grid grid-cols-[auto_1fr_1fr] gap-1 text-xs">
            <span />
            <span className="text-center text-gray-500">Predicted +</span>
            <span className="text-center text-gray-500">Predicted −</span>
            <span className="self-center pr-1 text-gray-500">Actual +</span>
            <Cell label="TP" value={at.tp} share={at.tp / N_POS} color={NEG} />
            <Cell label="FN" value={at.fn} share={at.fn / N_POS} color={GRAD} />
            <span className="self-center pr-1 text-gray-500">Actual −</span>
            <Cell label="FP" value={at.fp} share={at.fp / N_NEG} color={GRAD} />
            <Cell label="TN" value={at.tn} share={at.tn / N_NEG} color={NEG} />
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {(roc
              ? [["True positive rate", at.recall, "TP / (TP + FN)"], ["False positive rate", at.fpr, "FP / (FP + TN)"], ["Precision", at.precision, "TP / (TP + FP)"], ["F1", at.f1, "of precision and recall"]]
              : [["Precision", at.precision, "TP / (TP + FP)"], ["Recall", at.recall, "TP / (TP + FN)"], ["F1", at.f1, "of precision and recall"], ["False positive rate", at.fpr, "FP / (FP + TN)"]]
            ).map(([k, v, f], i) => (
              <div key={k}>
                <dt className="text-gray-500">{k}</dt>
                <dd className={`tabular-nums ${i < 2 ? "text-base text-gray-900" : "text-sm text-gray-700"}`}>
                  {pct(v, 1)} <span className="text-[10px] text-gray-400">{f}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <p key={`${model}${kind}`} className="mt-4 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        {roc
          ? `AUC is the area under the ROC curve: the chance that a random positive case scores higher than a random negative one. ${model} ranks them correctly ${pct(ev.auc, 1)} of the time. AUC ignores class balance, so it can look strong even when most flagged cases are false alarms (here AP is ${ev.ap.toFixed(3)}).`
          : `AP (average precision) is the precision at each recall step, averaged over all ${N_POS} positives: the area under this step curve. A random model scores the positive rate, ${PREVALENCE.toFixed(2)}, so AP shows how well the model finds rare positives; ${model} has an AUC of ${ev.auc.toFixed(3)} but an AP of ${ev.ap.toFixed(3)}.`}
      </p>
    </ChartCard>
  );
}

function Cell({ label, value, share, color }) {
  return (
    <div className="rounded-xs px-2 py-1.5 text-center transition-colors duration-300" style={{ background: mix("#ffffff", color, 0.12 + share * 0.5) }}>
      <p className="text-[10px] text-gray-600">{label}</p>
      <p className="text-sm font-medium tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

export function RocDemo() {
  return <CurveDemo kind="roc" />;
}

export function PrecisionRecallDemo() {
  return <CurveDemo kind="pr" />;
}

// --- Multi-class ROC and precision-recall (One-vs-Rest) ----------------------
// The digit classifier again, now with its softmax probabilities. Each digit gets its own
// binary problem: that digit is positive, the other nine are negative, scored by p(digit).
// Class sizes and look-alike pairs match the confusion matrix, so the weak curves here are
// the same digits whose errors show up there.
const MC_EPOCHS = [
  { name: "Epoch 1", sep: 1.4 },
  { name: "Epoch 5", sep: 2.6 },
  { name: "Epoch 20", sep: 4.2 },
];
const MC_COUNTS = CLASSES.map((c) => 90 + Math.floor(hash(c, 1) * 25));
const MC_TOTAL = sum(MC_COUNTS);
const GRID_N = 60; // curves are resampled to a shared grid so they can morph between epochs

function gauss(...keys) {
  const u1 = hash(...keys, 1) + 1e-9;
  const u2 = hash(...keys, 2);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Softmax outputs: the true digit's logit is pushed up by `sep`, its look-alikes by about half
// as much, and some digits are harder than others
function mcSamples(sep) {
  return CLASSES.flatMap((c) => {
    const s = sep * (0.7 + 0.6 * hash(c, 9));
    return Array.from({ length: MC_COUNTS[c] }, (_, i) => {
      const z = CLASSES.map((j) => gauss(c, i, j, 7) + (j === c ? s : CONFUSABLE[c].includes(j) ? s * 0.55 : 0));
      const mx = Math.max(...z);
      const e = z.map((v) => Math.exp(v - mx));
      const total = sum(e);
      return { y: c, p: e.map((v) => v / total) };
    });
  });
}

// Exact AUC (Mann-Whitney) and AP from (score, isPositive) pairs, plus both curves on GRID_N + 1 points:
// ROC as the best TPR at each FPR, PR as interpolated precision (the best precision at that recall or above)
function binaryEval(pairs) {
  const ranked = [...pairs].sort((a, b) => b[0] - a[0]);
  const P = ranked.filter((r) => r[1]).length;
  const N = ranked.length - P;
  let tp = 0;
  let fp = 0;
  let aucSum = 0;
  let apSum = 0;
  const pts = [[0, 0, 1]]; // [fpr, tpr, precision]
  for (const [, pos] of ranked) {
    if (pos) {
      tp++;
      apSum += tp / (tp + fp);
    } else {
      fp++;
      aucSum += tp;
    }
    pts.push([fp / N, tp / P, tp / (tp + fp)]);
  }
  const roc = Array.from({ length: GRID_N + 1 }, (_, g) => Math.max(...pts.filter((q) => q[0] <= g / GRID_N + 1e-12).map((q) => q[1])));
  const best = pts.map((q) => q[2]);
  for (let i = best.length - 2; i >= 0; i--) best[i] = Math.max(best[i], best[i + 1]);
  const pr = Array.from({ length: GRID_N + 1 }, (_, g) => best[pts.findIndex((q) => q[1] >= g / GRID_N - 1e-12)]);
  return { auc: aucSum / (P * N), ap: apSum / P, roc, pr };
}

function mcEvaluate(sep) {
  const data = mcSamples(sep);
  const classes = CLASSES.map((k) => {
    const ev = binaryEval(data.map((d) => [d.p[k], d.y === k]));
    // The look-alike: the other digit whose samples score highest for k on average
    const meanFor = CLASSES.map((j) => (j === k ? -1 : sum(data.filter((d) => d.y === j).map((d) => d.p[k])) / MC_COUNTS[j]));
    return { c: k, ...ev, rival: meanFor.indexOf(Math.max(...meanFor)), prevalence: MC_COUNTS[k] / MC_TOTAL };
  });
  const macro = {
    auc: sum(classes.map((e) => e.auc)) / CLASSES.length,
    ap: sum(classes.map((e) => e.ap)) / CLASSES.length,
    roc: classes[0].roc.map((_, g) => sum(classes.map((e) => e.roc[g])) / CLASSES.length),
    pr: classes[0].pr.map((_, g) => sum(classes.map((e) => e.pr[g])) / CLASSES.length),
  };
  const micro = binaryEval(data.flatMap((d) => CLASSES.map((k) => [d.p[k], d.y === k])));
  // One-vs-One (Hand & Till): each pair scored both ways on its own samples, then averaged
  let ovo = 0;
  let pairs = 0;
  for (const j of CLASSES) {
    for (const k of CLASSES) {
      if (k <= j) continue;
      const both = data.filter((d) => d.y === j || d.y === k);
      ovo += (binaryEval(both.map((d) => [d.p[j], d.y === j])).auc + binaryEval(both.map((d) => [d.p[k], d.y === k])).auc) / 2;
      pairs++;
    }
  }
  const flat = (key) => [...classes.flatMap((e) => e[key]), ...macro[key], ...micro[key]];
  return { classes, macro, micro, ovo: ovo / pairs, flat: { roc: flat("roc"), pr: flat("pr") } };
}

const MC = Object.fromEntries(MC_EPOCHS.map((e) => [e.name, mcEvaluate(e.sep)]));

function MultiCurveDemo({ kind }) {
  const roc = kind === "roc";
  const key = roc ? "auc" : "ap";
  const metricName = roc ? "AUC" : "AP";
  const [ref, width] = useWidth();
  const [epoch, setEpoch] = useState(MC_EPOCHS[1].name);
  const [avg, setAvg] = useState("Macro");
  const ev = MC[epoch];
  // Start on the weakest digit, where the story is
  const [sel, setSel] = useState(() => [...MC[MC_EPOCHS[1].name].classes].sort((a, b) => a[key] - b[key])[0].c);
  const [hover, setHover] = useState(null);
  const active = hover ?? sel;
  const flat = useTween(ev.flat[kind]);
  const curve = (i) => flat.slice(i * (GRID_N + 1), (i + 1) * (GRID_N + 1));
  const avgCurve = curve(avg === "Macro" ? 10 : 11);
  const cls = ev.classes[active];
  const shown = useCountUp(cls[key], 700);
  const headline = roc
    ? [["Macro AUC", ev.macro.auc], ["Micro AUC", ev.micro.auc], ["One-vs-One AUC", ev.ovo]]
    : [["mAP (macro)", ev.macro.ap], ["Micro AP", ev.micro.ap], ["Worst-class AP", Math.min(...ev.classes.map((e) => e.ap))]];
  const ranking = [...ev.classes].sort((a, b) => b[key] - a[key]).map((e) => e.c);
  const ROW = 26;

  const S = Math.min(380, width >= 720 ? Math.floor(width * 0.48) : width);
  const m = { l: 44, r: 14, t: 14, b: 38 };
  const pw = S - m.l - m.r;
  const ph = S - m.t - m.b;
  const x = (v) => m.l + v * pw;
  const y = (v) => m.t + (1 - v) * ph;
  const path = (vals) => vals.map((v, g) => `${g ? "L" : "M"}${x(g / GRID_N).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <ChartCard
      title={roc ? "One-vs-Rest ROC: one curve per digit" : "Per-class precision-recall and mAP"}
      subtitle={`${MC_TOTAL.toLocaleString()} test digits. Each curve treats one digit as positive and the other nine as negative. Hover a curve or pick a digit.`}
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills label="Training" options={MC_EPOCHS.map((e) => e.name)} value={epoch} onChange={setEpoch} />
          <Pills label="Average" options={["Macro", "Micro"]} value={avg} onChange={setAvg} />
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          <Swatch color={NEG} label={`Digit ${active} vs. rest`} />
          <Swatch color="#d1d5db" label="Other digits" />
          <span className="flex items-center gap-1.5 text-xs text-gray-600">
            <svg width="16" height="4" aria-hidden="true"><line x1="0" x2="16" y1="2" y2="2" stroke="#111827" strokeWidth="2" strokeDasharray="4 2" /></svg>
            {avg} average
          </span>
        </div>
      }
      table={{
        columns: ["Digit", "AUC", "AP", "Test samples", "Strongest look-alike"],
        rows: [
          ...ev.classes.map((e) => [`${e.c}`, e.auc.toFixed(3), e.ap.toFixed(3), MC_COUNTS[e.c], `${e.rival}`]),
          ["Macro average", ev.macro.auc.toFixed(3), ev.macro.ap.toFixed(3), MC_TOTAL, "—"],
          ["Micro average", ev.micro.auc.toFixed(3), ev.micro.ap.toFixed(3), MC_TOTAL, "—"],
        ],
      }}
    >
      <div ref={ref} className="flex flex-wrap items-start justify-center gap-x-8 gap-y-6">
        <div className="relative">
          <svg width={S} height={S} className="block select-none" role="img" aria-label={`${roc ? "ROC" : "Precision-recall"} curves for 10 digits, ${avg.toLowerCase()} ${metricName} ${(avg === "Macro" ? ev.macro[key] : ev.micro[key]).toFixed(3)}`}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
                <line x1={x(v)} x2={x(v)} y1={y(0)} y2={y(1)} stroke="#f3f4f6" />
                <text x={x(0) - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-gray-500 text-[10px] tabular-nums">{v}</text>
                <text x={x(v)} y={y(0) + 14} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">{v}</text>
              </g>
            ))}
            <text x={x(0.5)} y={S - 4} textAnchor="middle" className="fill-gray-600 text-[11px]">{roc ? "False positive rate" : "Recall"}</text>
            <text transform={`translate(11 ${y(0.5)}) rotate(-90)`} textAnchor="middle" className="fill-gray-600 text-[11px]">{roc ? "True positive rate (recall)" : "Precision"}</text>

            {/* What a random classifier scores for the selected digit */}
            {roc ? (
              <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="#9ca3af" strokeDasharray="4 4" />
            ) : (
              <>
                <line x1={x(0)} y1={y(cls.prevalence)} x2={x(1)} y2={y(cls.prevalence)} stroke="#9ca3af" strokeDasharray="4 4" className="transition-all duration-300" />
                <text x={x(1) - 4} y={y(cls.prevalence) - 6} textAnchor="end" className="fill-gray-500 text-[10px]">Random ({cls.prevalence.toFixed(2)})</text>
              </>
            )}

            {/* Every digit's curve, faint, with a wide invisible stroke as the hover target */}
            {CLASSES.map((c) => (
              <g key={c} onPointerEnter={() => setHover(c)} onPointerLeave={() => setHover(null)} onClick={() => setSel(c)} className="cursor-pointer">
                <path d={path(curve(c))} fill="none" stroke="transparent" strokeWidth="10" />
                <path
                  d={path(curve(c))}
                  pathLength="1"
                  fill="none"
                  stroke="#d1d5db"
                  strokeWidth="1.25"
                  strokeLinejoin="round"
                  style={{ animationDelay: `${c * 60}ms` }}
                  className="animate-draw [stroke-dasharray:1]"
                />
              </g>
            ))}

            <path key={`avg-${kind}`} d={path(avgCurve)} fill="none" stroke="#111827" strokeWidth="2" strokeDasharray="5 3" strokeLinejoin="round" style={{ animationDelay: "800ms" }} className="pointer-events-none animate-fade-in" />

            {/* The selected digit, drawn last so it sits on top */}
            <path d={`${path(curve(active))} L${x(1)},${y(0)} L${x(0)},${y(0)} Z`} fill={NEG} fillOpacity="0.1" className="pointer-events-none" />
            <path key={`sel-${active}`} d={path(curve(active))} pathLength="1" fill="none" stroke={NEG} strokeWidth="2.5" strokeLinejoin="round" className="pointer-events-none animate-draw [stroke-dasharray:1] [animation-duration:600ms]" />
          </svg>
          <div className="pointer-events-none absolute rounded-md bg-white/90 px-3 py-1.5 text-right shadow-xs ring-1 ring-black/5" style={roc ? { right: m.r + 8, top: y(0.35) } : { left: m.l + 8, top: y(0.36) }}>
            <p className="text-[10px] uppercase tracking-wide text-gray-500">Digit {active} {metricName}</p>
            <p className="text-2xl tabular-nums text-gray-900">{shown.toFixed(3)}</p>
          </div>
        </div>

        <div className="w-full max-w-sm">
          <div className="grid grid-cols-3 gap-2">
            {headline.map(([label, v]) => (
              <McKpi key={label} label={label} value={v} />
            ))}
          </div>

          <p className="mb-1 mt-4 text-xs text-gray-500">{metricName} by digit, best first (bar starts at random: {roc ? "0.5" : "the digit's share of the data"})</p>
          <div className="relative" style={{ height: ROW * CLASSES.length }}>
            {ev.classes.map((e) => {
              const rank = ranking.indexOf(e.c);
              const on = e.c === active;
              const base = roc ? 0.5 : e.prevalence;
              return (
                <button
                  key={e.c}
                  type="button"
                  onClick={() => setSel(e.c)}
                  onPointerEnter={() => setHover(e.c)}
                  onPointerLeave={() => setHover(null)}
                  aria-pressed={e.c === sel}
                  className={`absolute inset-x-0 flex items-center gap-2 rounded-md px-2 text-xs transition-[top,background-color] duration-700 ease-ios ${on ? "bg-gray-100" : "hover:bg-gray-50"}`}
                  style={{ top: rank * ROW, height: ROW - 2 }}
                >
                  <span className={`w-12 text-left ${on ? "font-medium text-gray-900" : "text-gray-600"}`}>Digit {e.c}</span>
                  <span className="h-2 flex-1 rounded-xs bg-gray-100">
                    <span className="block h-full rounded-xs transition-[width] duration-700 ease-ios" style={{ width: pct(Math.max(0, (e[key] - base) / (1 - base)), 1), background: on ? NEG : "#9ca3af" }} />
                  </span>
                  <span className="w-11 text-right tabular-nums text-gray-900">{e[key].toFixed(3)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p key={`${epoch}${kind}${active}`} className="mt-4 animate-fade-in border-t border-gray-100 pt-3 text-xs text-gray-600">
        {`Most of digit ${active}'s false positives are ${cls.rival}s: of the other nine digits, ${cls.rival}s get the highest p(${active}) on average. `}
        {roc
          ? `Macro AUC weights every digit equally; micro AUC pools all ${(MC_TOTAL * 10).toLocaleString()} digit-vs-rest decisions into one curve; One-vs-One AUC compares each pair of digits on their own samples only, so it is not skewed by the other eight classes.`
          : `Each one-vs-rest problem is imbalanced (about 1 positive in 10), which is why AP drops faster than AUC for hard digits. mAP is the mean of the 10 per-digit APs; micro AP pools every decision, so large classes count for more.`}
      </p>
    </ChartCard>
  );
}

function McKpi({ label, value }) {
  const v = useCountUp(value, 900);
  return (
    <div className="rounded-md bg-gray-50 px-2.5 py-2">
      <p className="text-[11px] leading-tight text-gray-500">{label}</p>
      <p className="text-lg tabular-nums text-gray-900">{v.toFixed(3)}</p>
    </div>
  );
}

export function MultiRocDemo() {
  return <MultiCurveDemo kind="roc" />;
}

export function MultiPrDemo() {
  return <MultiCurveDemo kind="pr" />;
}
