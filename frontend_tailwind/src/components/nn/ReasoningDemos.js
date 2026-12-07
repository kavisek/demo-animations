"use client";

// Architectures: System 2 reasoning models. The same decoder-only transformer as GPT, run in a
// loop that writes thinking tokens before the answer, so harder questions get more compute.
// The chain of thought, token counts, votes, and accuracy curve are illustrative.
import { useState } from "react";
import { ChartCard, Pills, useCountUp, useWidth } from "@/components/charts/chartKit";
import { Button, LAYER_COLORS, Swatch, mix } from "@/components/nn/nnKit";
import { useSweep } from "@/components/nn/ModernArchDemos";
import { ShapeStrip } from "@/components/nn/ShapeStrip";
import { system2Shapes } from "@/components/nn/shapeSpecs";

const THINK = "#7c3aed";
const ANSWER = LAYER_COLORS.output;
const ATTN = LAYER_COLORS.conv;
const OPTION_COLORS = { Account: LAYER_COLORS.conv, Bug: LAYER_COLORS.output };

const TICKET = "I can't log in after resetting my password";

// One chain of thought for the escalated ticket. `kind` marks checks and backtracking.
const THOUGHTS = [
  { kind: "think", tokens: 70, text: "They reset their password, and now they can't log in. Two teams could own this: Account or Bug." },
  { kind: "think", tokens: 110, text: "If the reset worked and they're typing the new password wrong, that's an Account problem: support can verify identity and reset again." },
  { kind: "check", tokens: 140, text: "Wait. “After resetting” could also mean the reset never saved. Then every login would fail, which is a Bug in the reset flow." },
  { kind: "think", tokens: 160, text: "Nothing in the ticket says the reset email failed or that others are affected. One user, one account so far." },
  { kind: "backtrack", tokens: 190, text: "So a Bug is possible but unproven. Routing to Bug first would leave the user locked out while engineers investigate." },
  { kind: "think", tokens: 230, text: "Account can unlock the user today, and if the reset really didn't save, they'll see it immediately and file the bug with evidence." },
];

const BUDGETS = {
  Low: { steps: 1, answer: "Bug", confidence: 0.55, votes: ["Bug", "Account", "Bug", "Bug", "Account"], summary: "Can't log in sounds broken, so: Bug." },
  Medium: { steps: 3, answer: "Account", confidence: 0.7, votes: ["Account", "Bug", "Account", "Account", "Bug"], summary: "Most likely a credentials issue: Account." },
  High: { steps: 6, answer: "Account", confidence: 0.86, votes: ["Account", "Account", "Bug", "Account", "Account"], summary: "Account: it unblocks the user now, and confirms or rules out a reset bug with evidence." },
};
const ANSWER_TOKENS = 40;
const tokensFor = (steps) => THOUGHTS.slice(0, steps).reduce((s, t) => s + t.tokens, 0);

// Illustrative test-time scaling: accuracy rises roughly with the log of thinking tokens
const accuracyAt = (tokens) => Math.min(0.92, 0.5 + 0.105 * Math.log10(Math.max(1, tokens)));

const KIND = {
  think: { label: "Think", color: THINK },
  check: { label: "Check", color: LAYER_COLORS.bottleneck },
  backtrack: { label: "Backtrack", color: LAYER_COLORS.dense },
};

function LoopDiagram({ phase, passes }) {
  const on = (p) => (phase === p ? "shadow-[0_0_0_2px_rgba(17,24,39,0.8)]" : "");
  return (
    <div className="relative rounded-lg border border-dashed border-gray-300 p-3">
      <div className="flex flex-col gap-2">
        <div className={`rounded-md border border-gray-200 border-l-4 bg-white px-3 py-1.5 transition-shadow ${on("answer")}`} style={{ borderLeftColor: ANSWER }}>
          <p className="text-sm text-gray-900">Answer tokens</p>
          <p className="text-xs text-gray-500">Written only after thinking ends; this is what the user sees</p>
        </div>
        <div className={`rounded-md border border-gray-200 border-l-4 bg-white px-3 py-1.5 transition-shadow ${on("think")}`} style={{ borderLeftColor: THINK }}>
          <p className="text-sm text-gray-900">Thinking tokens</p>
          <p className="text-xs text-gray-500">Hidden or summarised scratch work: plans, checks, backtracking</p>
        </div>
        <div className={`rounded-md border border-gray-200 border-l-4 bg-white px-3 py-1.5 transition-shadow ${phase ? "shadow-[0_0_0_2px_rgba(17,24,39,0.5)]" : ""}`} style={{ borderLeftColor: ATTN }}>
          <p className="text-sm text-gray-900">Decoder-only transformer</p>
          <p className="text-xs text-gray-500">The same kind of stack as GPT; one forward pass per new token</p>
        </div>
        <div className="rounded-md border border-gray-200 border-l-4 bg-white px-3 py-1.5" style={{ borderLeftColor: "#9ca3af" }}>
          <p className="text-sm text-gray-900">Prompt</p>
          <p className="text-xs text-gray-500">The escalated ticket and question</p>
        </div>
      </div>
      <p className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
        <span className="flex items-center gap-1">
          <span className={phase ? "animate-spin-slow inline-block" : "inline-block"} aria-hidden="true">
            ↻
          </span>
          Each new token is appended, then the stack runs again
        </span>
        <span className="tabular-nums text-gray-900">{Math.round(passes).toLocaleString()} passes</span>
      </p>
    </div>
  );
}

function ScalingChart({ budget, tokens }) {
  const [ref, width] = useWidth(360);
  const H = 150;
  const m = { l: 34, r: 10, t: 10, b: 28 };
  const lx = (v) => m.l + ((Math.log10(Math.max(1, v)) - 0) / 4) * (width - m.l - m.r); // 1 to 10,000 tokens
  const y = (v) => m.t + (1 - (v - 0.4) / 0.55) * (H - m.t - m.b);
  const pts = Array.from({ length: 41 }, (_, i) => 10 ** (i / 10));
  const d = pts.map((v, i) => `${i ? "L" : "M"}${lx(v).toFixed(1)},${y(accuracyAt(v)).toFixed(1)}`).join(" ");
  return (
    <div ref={ref}>
      <svg width={width} height={H} className="block" role="img" aria-label="Accuracy rises with the log of thinking tokens">
        {[0.5, 0.7, 0.9].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={width - m.r} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
            <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-gray-500 text-[10px] tabular-nums">{Math.round(v * 100)}%</text>
          </g>
        ))}
        {[1, 10, 100, 1000, 10000].map((v) => (
          <text key={v} x={lx(v)} y={H - 12} textAnchor="middle" className="fill-gray-500 text-[10px] tabular-nums">{v >= 1000 ? `${v / 1000}K` : v}</text>
        ))}
        <text x={(width + m.l) / 2} y={H - 1} textAnchor="middle" className="fill-gray-600 text-[10px]">Thinking tokens (log scale)</text>
        <path d={d} pathLength="1" fill="none" stroke={THINK} strokeWidth="2" className="animate-draw [stroke-dasharray:1]" />
        <circle cx={lx(1)} cy={y(accuracyAt(1))} r="4" fill={LAYER_COLORS.pool} />
        <text x={lx(1) + 7} y={y(accuracyAt(1)) + 4} className="fill-gray-600 text-[10px]">System 1</text>
        {Object.entries(BUDGETS).map(([name, b]) => {
          const tk = tokensFor(b.steps);
          const on = name === budget;
          return <circle key={name} cx={lx(tk)} cy={y(accuracyAt(tk))} r={on ? 5.5 : 3.5} fill={on ? THINK : "#fff"} stroke={THINK} strokeWidth="1.5" className="transition-all duration-300" />;
        })}
        <line x1={lx(tokens)} x2={lx(tokens)} y1={m.t} y2={H - m.b} stroke="#111827" strokeOpacity="0.35" strokeDasharray="3 3" className="transition-all duration-200" />
      </svg>
    </div>
  );
}

export function System2Demo() {
  const [budget, setBudget] = useState("High");
  const [chains, setChains] = useState("1 chain");
  const [shown, setShown] = useState(BUDGETS.High.steps); // thoughts revealed so far
  const [answered, setAnswered] = useState(true);
  const sweep = useSweep();
  const b = BUDGETS[budget];
  const nChains = chains === "1 chain" ? 1 : 5;
  const visible = Math.min(shown, b.steps);
  const thinkTokens = tokensFor(visible);
  const total = (thinkTokens + (answered ? ANSWER_TOKENS : 0)) * nChains;
  const passes = useCountUp(total, 500);
  const phase = sweep.running ? (shown < b.steps ? "think" : "answer") : null;
  const votes = b.votes.reduce((acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }), {});
  const winner = nChains === 1 ? b.answer : Object.entries(votes).sort((x, y) => y[1] - x[1])[0][0];

  function think(nextBudget = budget) {
    const steps = BUDGETS[nextBudget].steps;
    setShown(0);
    setAnswered(false);
    sweep.run(
      steps + 1,
      750,
      (s) => setShown(Math.min(s + 1, steps)),
      () => setAnswered(true),
    );
  }

  return (
    <ChartCard
      title="System 2 reasoning model"
      subtitle="Slow and deliberate: the model thinks in tokens before it answers, spending more compute on harder questions."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills
            label="Thinking budget"
            options={Object.keys(BUDGETS)}
            value={budget}
            onChange={(v) => {
              setBudget(v);
              think(v);
            }}
          />
          <Pills label="Self-consistency" options={["1 chain", "5 chains"]} value={chains} onChange={setChains} />
          <Button primary icon="play" onClick={() => think()} disabled={sweep.running}>
            Think
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          {Object.values(KIND).map((k) => (
            <Swatch key={k.label} color={k.color} label={k.label} />
          ))}
          <Swatch color={ANSWER} label="Answer" />
        </div>
      }
      table={{
        columns: ["", "System 1 decision model", "System 2 reasoning model"],
        rows: [
          ["Backbone", "Encoder or decoder transformer", "Decoder-only transformer"],
          ["Forward passes per decision", "1", "One per generated token: hundreds to thousands"],
          ["Compute per input", "Fixed", "Grows with the thinking budget and question difficulty"],
          ["Output", "A score per option", "Thinking tokens, then an answer"],
          ["Extra training", "Supervised labels, calibration", "Reinforcement learning on checkable answers"],
          ["Best for", "High-volume, clear-cut decisions", "Ambiguous or multi-step problems, and escalations"],
        ],
      }}
    >
      <div className="mb-4 rounded-md border-l-4 bg-gray-50 px-3 py-2 text-sm text-gray-800" style={{ borderLeftColor: THINK }}>
        <span className="text-xs text-gray-500">Escalated from System 1 · </span>“{TICKET}” <span className="text-xs text-gray-500">Which team should handle it?</span>
      </div>

      <ShapeStrip layers={system2Shapes(thinkTokens, ANSWER_TOKENS)} caption="One loop iteration, run once per token. The KV cache is the only tensor that keeps growing." initial={1} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <LoopDiagram phase={phase} passes={passes} />
          <div>
            <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">More thinking, better answers</h3>
            <ScalingChart budget={budget} tokens={thinkTokens} />
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-md border border-gray-200 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium uppercase tracking-wide text-gray-500">Chain of thought</span>
              <span className="tabular-nums text-gray-500">
                {thinkTokens.toLocaleString()} thinking tokens{nChains > 1 ? " per chain" : ""}
              </span>
            </div>
            <ol className="space-y-1.5">
              {THOUGHTS.slice(0, visible).map((t, i) => (
                <li key={`${budget}-${i}`} className="flex animate-fade-up gap-2 text-xs">
                  <span className="mt-0.5 h-fit shrink-0 rounded-xs px-1 py-px text-[10px] font-medium text-white" style={{ background: KIND[t.kind].color }}>
                    {KIND[t.kind].label}
                  </span>
                  <span className="text-gray-700">{t.text}</span>
                </li>
              ))}
              {sweep.running && shown < b.steps && <li className="animate-pulse text-xs text-gray-400">thinking…</li>}
              {visible === 0 && !sweep.running && <li className="text-xs text-gray-400">Press Think to start.</li>}
            </ol>
          </div>

          {nChains > 1 && (
            <div className="rounded-md border border-gray-200 p-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">5 independent chains, majority vote</p>
              <div className="flex flex-wrap gap-1.5">
                {b.votes.map((v, i) => (
                  <span
                    key={`${budget}-${i}`}
                    className="animate-pop-in rounded-sm px-2 py-1 text-xs text-white transition-opacity"
                    style={{ background: OPTION_COLORS[v], opacity: answered ? 1 : 0.25, animationDelay: `${i * 90}ms` }}
                  >
                    Chain {i + 1}: {v}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-gray-600">
                {Object.entries(votes)
                  .map(([k, n]) => `${k} ${n}/5`)
                  .join(" · ")}
                . Sampling several chains and voting smooths out one chain&rsquo;s wrong turn, at {nChains}× the cost.
              </p>
            </div>
          )}

          <div
            key={`${budget}-${chains}-${answered}`}
            className="animate-fade-up rounded-md border-l-4 px-3 py-2.5"
            style={{ borderLeftColor: answered ? OPTION_COLORS[winner] : "#d1d5db", background: answered ? mix("#ffffff", OPTION_COLORS[winner], 0.1) : "#f9fafb" }}
          >
            {answered ? (
              <>
                <p className="text-sm font-medium text-gray-900">Route to {winner}</p>
                <p className="text-xs text-gray-600">
                  {b.summary} {nChains === 1 ? `Confidence ${Math.round(b.confidence * 100)}%.` : `${votes[winner]} of 5 chains agree.`}
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-500">{phase === "answer" ? "Writing the answer…" : "No answer until thinking ends."}</p>
            )}
          </div>

          <div className="grid grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-2 text-xs">
            <span className="text-gray-600">System 1 cost</span>
            <span className="h-2.5 rounded-xs bg-gray-100">
              <span className="block h-full w-[0.6%] rounded-xs" style={{ background: LAYER_COLORS.pool }} />
            </span>
            <span className="text-right tabular-nums text-gray-900">1 pass</span>
            <span className="text-gray-600">System 2 cost</span>
            <span className="h-2.5 rounded-xs bg-gray-100">
              <span className="block h-full rounded-xs transition-[width] duration-500" style={{ width: `${Math.max(0.6, (passes / ((tokensFor(6) + ANSWER_TOKENS) * 5)) * 100)}%`, background: THINK }} />
            </span>
            <span className="text-right tabular-nums text-gray-900">{Math.round(passes).toLocaleString()} passes</span>
          </div>
        </div>
      </div>

      <div className="mt-5 border-t border-gray-100 pt-4">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">How it learns to think</h3>
        <div className="flex flex-wrap items-stretch gap-2 text-xs">
          {[
            ["Sample", "Generate several chains of thought for a problem with a checkable answer"],
            ["Check", "Grade only the final answer: a math result, passing tests, a known label"],
            ["Reward", "Chains that reached a correct answer score higher than the rest of the group"],
            ["Update", "Reinforcement learning nudges the model toward the rewarded reasoning (e.g. GRPO)"],
          ].map(([title, sub], i, arr) => (
            <div key={title} className="flex min-w-40 flex-1 items-center gap-2">
              <div className="flex-1 rounded-md border border-gray-200 bg-white px-2.5 py-2">
                <p className="text-gray-900">{title}</p>
                <p className="text-[11px] leading-snug text-gray-500">{sub}</p>
              </div>
              {i < arr.length - 1 && <span className="text-gray-400" aria-hidden="true">→</span>}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-gray-500">Nobody writes the reasoning steps: checking, backtracking, and trying another approach emerge because they lead to more correct answers.</p>
      </div>

      <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
        A System 2 model is a System 1 model given time to think. The architecture is an ordinary decoder-only transformer; what changes is training (reinforcement learning on reasoning) and inference (a long run of thinking tokens before the answer). Examples include OpenAI&rsquo;s o-series, DeepSeek-R1, and Claude with extended thinking. Pairing the two is common: System 1 handles the easy bulk, and System 2 takes the escalations. The chain of thought, token counts, votes, and accuracy curve here are illustrative.
      </p>
    </ChartCard>
  );
}
