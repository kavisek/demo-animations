"use client";

// Architectures: System 1 decision models. Each answers a multiple-choice question about an input
// in a single forward pass, with no generation loop, and escalates ambiguous cases. Two designs:
// a bidirectional encoder with a decision head over [MASK] option slots, and a decoder-only LLM
// with a readout head. Logits, calibration temperatures, and escalation scores are illustrative.
import { useState } from "react";
import { ChartCard, Pills } from "@/components/charts/chartKit";
import { Button, LAYER_COLORS, Swatch, mix } from "@/components/nn/nnKit";
import { Arrow } from "@/components/nn/TransformerDemos";
import { useSweep } from "@/components/nn/ModernArchDemos";
import { ShapeStrip } from "@/components/nn/ShapeStrip";
import { system1Shapes } from "@/components/nn/shapeSpecs";

const OPTIONS = ["Billing", "Bug", "Feature request", "Account"];
const LETTERS = ["A", "B", "C", "D"];
const OPT_COLORS = [LAYER_COLORS.dense, LAYER_COLORS.output, LAYER_COLORS.pool, LAYER_COLORS.conv];
const SYSTEM2 = "#7c3aed";
const ENC = LAYER_COLORS.conv;
const HEADC = LAYER_COLORS.bottleneck;

// Support tickets: raw logits from each design, and the act/escalate head's p(escalate)
const TICKETS = [
  { short: "Charged twice", text: "I was charged twice for my subscription this month", enc: [4.2, 0.6, -0.8, 1.1], dec: [3.6, 0.4, -0.5, 1.0], esc: 0.06 },
  { short: "App crashes", text: "The app crashes every time I upload a photo", enc: [-0.6, 4.0, 1.0, 0.2], dec: [-0.3, 3.4, 1.0, 0.3], esc: 0.08 },
  { short: "Dark mode", text: "Could you add a dark mode to the dashboard?", enc: [-1.0, 0.4, 4.3, 0.1], dec: [-0.6, 0.5, 3.7, 0.2], esc: 0.05 },
  { short: "Can't log in", text: "I can't log in after resetting my password", enc: [-0.5, 1.9, -0.8, 2.4], dec: [-0.2, 1.7, -0.5, 2.0], esc: 0.71 },
  { short: "No crashes, but…", text: "No crashes since the update, but please add an export button", enc: [-0.8, 1.2, 3.8, 0.0], dec: [-0.5, 1.6, 3.0, 0.1], esc: 0.18 },
];
const QUESTION = "Which team should handle this ticket?";
const TEMPERATURE = 1.5; // tuned per question type and number of options (k); illustrative value

const softmax = (xs, t = 1) => {
  const m = Math.max(...xs);
  const e = xs.map((v) => Math.exp((v - m) / t));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
};

const READOUTS = {
  "Logit reading": {
    stage: ["Read option-letter logits", "Next-token logits for A, B, C, D at the last position; the LM head is untouched"],
    note: "The cheapest readout: no new weights. The model is asked to answer with a letter, and the logits for those letter tokens become the option scores.",
    scale: 1,
  },
  "Endpoint head": {
    stage: ["Endpoint head", "Replaces the LM head: final hidden state → one score per option"],
    note: "The vocabulary-sized LM head is swapped for a small scoring head trained on decisions, so the output can only ever be one of the options.",
    scale: 1.1,
  },
  "Pointer head": {
    stage: ["Pointer head + LoRA", "LoRA-tuned decoder; the final state scores each option's span and points at one"],
    note: "LoRA adapters fine-tune the decoder cheaply, and a pointer compares the final state with each option's own tokens, so it can choose among options it has never seen.",
    scale: 1.05,
  },
};

const ARCHS = {
  "Encoder + decision head": {
    stages: [
      ["Packed input", "[CLS] question + type [SEP] [MASK] option … [SEP] input [SEP], up to 512 tokens"],
      ["Bidirectional encoder", "ModernBERT-large class (395M): every token sees every other token"],
      ["Gather [MASK] states", "One hidden vector per option slot, k = 4"],
      ["Decision head", "2-layer transformer across the option vectors + MLP scorer (≈26M)"],
      ["Temperature softmax", "Logits ÷ T, with T tuned per question type and k"],
      ["Act / escalate head", "A second, binary head: act now or flag for review"],
    ],
  },
  "Decoder + readout head": {
    stages: [
      ["Prompt", "Input, question, and lettered options as plain text"],
      ["Causal decoder", "Small decoder-only LLM: one forward pass, no generation loop"],
      null, // the readout stage, chosen below
      ["Softmax over options", "Temperature-scaled into probabilities"],
    ],
  },
};

function Chip({ children, color, mono }) {
  return (
    <span className={`rounded-sm px-1.5 py-0.5 text-[11px] ${mono ? "font-mono" : ""} ${color ? "text-gray-900" : "text-gray-700"}`} style={{ background: color ? mix("#ffffff", color, 0.35) : "#f3f4f6", boxShadow: color ? `inset 0 -2px 0 ${color}` : "none" }}>
      {children}
    </span>
  );
}

// What the model actually reads, with the positions the decision is read from marked
function InputView({ arch, readout, ticket }) {
  if (arch === "Encoder + decision head")
    return (
      <div className="flex flex-wrap gap-1">
        <Chip mono>[CLS]</Chip>
        <Chip>{QUESTION}</Chip>
        <Chip>type: routing</Chip>
        <Chip mono>[SEP]</Chip>
        {OPTIONS.map((o, k) => (
          <span key={o} className="contents">
            <Chip mono color={OPT_COLORS[k]}>
              [MASK]
            </Chip>
            <Chip>{o}</Chip>
          </span>
        ))}
        <Chip mono>[SEP]</Chip>
        <Chip>{ticket.text}</Chip>
        <Chip mono>[SEP]</Chip>
      </div>
    );
  return (
    <div className="flex flex-wrap gap-1">
      <Chip>Ticket: {ticket.text}</Chip>
      <Chip>{QUESTION}</Chip>
      {OPTIONS.map((o, k) => (
        <Chip key={o} color={readout === "Pointer head" ? OPT_COLORS[k] : undefined}>
          {readout === "Logit reading" ? <b style={{ color: OPT_COLORS[k] }}>{LETTERS[k]}</b> : LETTERS[k]}) {o}
        </Chip>
      ))}
      <Chip color={readout === "Pointer head" ? undefined : "#111827"}>Answer:</Chip>
    </div>
  );
}

export function System1Demo() {
  const [ti, setTi] = useState(3);
  const [arch, setArch] = useState("Encoder + decision head");
  const [readout, setReadout] = useState("Logit reading");
  const [calibrated, setCalibrated] = useState("Calibrated");
  const [threshold, setThreshold] = useState(0.6);
  const sweep = useSweep();
  const ticket = TICKETS[ti];
  const enc = arch === "Encoder + decision head";
  const stages = enc ? ARCHS[arch].stages : ARCHS[arch].stages.map((s) => s ?? READOUTS[readout].stage);
  const logits = enc ? ticket.enc : ticket.dec.map((v) => v * READOUTS[readout].scale);
  const probs = softmax(logits, calibrated === "Calibrated" ? TEMPERATURE : 1);
  const top = probs.indexOf(Math.max(...probs));
  const flagged = enc && ticket.esc >= 0.5;
  const unsure = probs[top] < threshold;
  const act = !flagged && !unsure;
  const deciding = sweep.running;
  const run = (n) => sweep.run(n + 1, 280);

  return (
    <ChartCard
      title="System 1 decision models"
      subtitle="One forward pass from input to a choice among options, then act or escalate. No reasoning loop, the same small cost every time."
      controls={
        <div className="flex flex-wrap items-center gap-2">
          <Pills
            label="Architecture"
            options={Object.keys(ARCHS)}
            value={arch}
            onChange={(a) => {
              setArch(a);
              run(ARCHS[a].stages.length);
            }}
          />
          <Button primary icon="play" onClick={() => run(stages.length)} disabled={deciding}>
            Decide
          </Button>
        </div>
      }
      legend={
        <div className="flex flex-wrap items-center gap-3">
          {OPTIONS.map((o, k) => (
            <Swatch key={o} color={OPT_COLORS[k]} label={o} />
          ))}
          <Swatch color={SYSTEM2} label="Escalate (System 2)" />
        </div>
      }
      table={{
        columns: ["", "Encoder + decision head", "Decoder + readout head"],
        rows: [
          ["Backbone", "Encoder-only transformer (e.g. ModernBERT-large, 395M)", "Small decoder-only LLM"],
          ["Attention", "Bidirectional: every token sees every token", "Causal: each token sees only earlier tokens"],
          ["Input", "Packed: [MASK] slot before each option, ≤ 512 tokens", "Plain prompt with lettered options"],
          ["Decision read from", "Hidden states at the [MASK] slots", "Last position: letter logits, an endpoint head, or a pointer over option spans"],
          ["Head", "2-layer transformer + MLP scorer (≈26M)", "None, a replacement LM head, or LoRA + pointer"],
          ["Calibration", "Temperature per question type and k", "Temperature-scaled softmax over options"],
          ["Escalation", "Separate act/escalate head on many checkpoints", "Confidence threshold"],
          ["Passes per decision", "1", "1"],
        ],
      }}
    >
      <div className="mb-4 flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Example ticket">
        <span className="mr-1 text-xs text-gray-500">Ticket</span>
        {TICKETS.map((t, i) => (
          <button
            key={t.short}
            type="button"
            role="radio"
            aria-checked={ti === i}
            onClick={() => {
              setTi(i);
              run(stages.length);
            }}
            className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs transition ${ti === i ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-600 hover:border-gray-400 hover:text-gray-900"}`}
          >
            {t.short}
          </button>
        ))}
      </div>

      <ShapeStrip layers={system1Shapes(enc, readout)} caption={enc ? "One pass: 44 packed tokens in, 4 option probabilities and an act/escalate call out." : "One pass: the prompt in, 4 option probabilities out. No tokens are generated."} initial={2} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* The pipeline, bottom to top, lit stage by stage during the single pass */}
        <div>
          {!enc && (
            <div className="mb-3">
              <Pills
                label="Readout"
                options={Object.keys(READOUTS)}
                value={readout}
                onChange={(r) => {
                  setReadout(r);
                  run(stages.length);
                }}
              />
            </div>
          )}
          <div key={arch + readout} className="flex flex-col-reverse gap-1">
            {stages.map(([name, sub], i) => {
              const isHead = enc ? i >= 3 : i >= 2;
              return (
                <div key={name} className="animate-fade-up" style={{ animationDelay: `${i * 60}ms` }}>
                  {i > 0 && <Arrow />}
                  <div
                    className="rounded-md border border-gray-200 border-l-4 bg-white px-3 py-1.5 transition-shadow duration-150"
                    style={{ borderLeftColor: i === 0 ? "#9ca3af" : isHead ? HEADC : ENC, boxShadow: sweep.step === i ? "0 0 0 2px rgba(17,24,39,0.8)" : "none" }}
                  >
                    <p className="text-sm text-gray-900">{name}</p>
                    <p className="text-xs text-gray-500">{sub}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-3">
            <Swatch color={ENC} label="Backbone" />
            <Swatch color={HEADC} label="Decision head / readout" />
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">What the model reads</h3>
            <InputView arch={arch} readout={readout} ticket={ticket} />
            <p key={arch + readout} className="mt-1.5 animate-fade-in text-[11px] text-gray-500">
              {enc
                ? "Each coloured [MASK] is a slot whose hidden state becomes that option's representation. Bidirectional attention lets every slot read the ticket and every other option."
                : READOUTS[readout].note}
            </p>
          </div>

          <div className="rounded-md bg-gray-50 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span>Option probabilities</span>
              <Pills label="Softmax" options={["Calibrated", "Raw logits"]} value={calibrated} onChange={setCalibrated} />
            </div>
            <ul className="space-y-1.5">
              {OPTIONS.map((o, k) => (
                <li key={o} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-xs">
                  <span className={k === top ? "font-medium text-gray-900" : "text-gray-600"}>{o}</span>
                  <span className="relative h-2.5 rounded-xs bg-gray-200">
                    <span className="block h-full rounded-xs transition-[width] duration-700 ease-ios" style={{ width: `${deciding ? 0 : probs[k] * 100}%`, background: OPT_COLORS[k], opacity: k === top ? 1 : 0.5 }} />
                    <span className="absolute -inset-y-1 w-px bg-gray-900 transition-[left] duration-200" style={{ left: `${threshold * 100}%` }} aria-hidden="true" />
                  </span>
                  <span className="text-right tabular-nums text-gray-700">{deciding ? "…" : `${Math.round(probs[k] * 100)}%`}</span>
                </li>
              ))}
            </ul>
            {enc && (
              <div className="mt-2 grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 border-t border-gray-200 pt-2 text-xs">
                <span className="text-gray-600">p(escalate)</span>
                <span className="relative h-2.5 rounded-xs bg-gray-200">
                  <span className="block h-full rounded-xs transition-[width] duration-700 ease-ios" style={{ width: `${deciding ? 0 : ticket.esc * 100}%`, background: SYSTEM2 }} />
                  <span className="absolute -inset-y-1 left-1/2 w-px bg-gray-900" aria-hidden="true" />
                </span>
                <span className="text-right tabular-nums text-gray-700">{deciding ? "…" : `${Math.round(ticket.esc * 100)}%`}</span>
              </div>
            )}
            <label className="mt-3 flex items-center gap-3 text-xs text-gray-600">
              Act if top option ≥ {Math.round(threshold * 100)}%
              <input type="range" min="0.4" max="0.95" step="0.05" value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="flex-1 accent-gray-900" aria-label="Confidence threshold" />
            </label>
            <p className="mt-1 text-[11px] text-gray-400">
              {calibrated === "Calibrated"
                ? `Logits ÷ T = ${TEMPERATURE} before softmax, so a 70% means right about 70% of the time.`
                : "Raw softmax is overconfident: compare the top score with the calibrated one."}
            </p>
          </div>

          <div
            key={`${ti}-${arch}-${readout}-${act}-${deciding}`}
            className="animate-fade-up rounded-md border-l-4 px-3 py-2.5"
            style={{ borderLeftColor: deciding ? "#d1d5db" : act ? OPT_COLORS[top] : SYSTEM2, background: deciding ? "#f9fafb" : mix("#ffffff", act ? OPT_COLORS[top] : SYSTEM2, 0.1) }}
          >
            {deciding ? (
              <p className="text-sm text-gray-500">One forward pass…</p>
            ) : act ? (
              <>
                <p className="text-sm font-medium text-gray-900">Act: route to {OPTIONS[top]}</p>
                <p className="text-xs text-gray-600">
                  {Math.round(probs[top] * 100)}% confident{enc ? ` and the escalate head says act (${Math.round(ticket.esc * 100)}%)` : ""}. System 1 answers at once: one pass, no reasoning step.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-gray-900">Escalate to System 2</p>
                <p className="text-xs text-gray-600">
                  {flagged
                    ? `The act/escalate head flags this ticket as ambiguous (${Math.round(ticket.esc * 100)}%), even though ${OPTIONS[top]} leads at ${Math.round(probs[top] * 100)}%.`
                    : `The top option, ${OPTIONS[top]} at ${Math.round(probs[top] * 100)}%, is under the ${Math.round(threshold * 100)}% bar.`}{" "}
                  It goes to a slower reasoning model or a person instead of a guess.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="mt-5 border-t border-gray-100 pt-3 text-xs text-gray-600">
        In Kahneman&rsquo;s terms, System 1 is fast and intuitive and System 2 is slow and deliberate. These models are System 1 by design: they read the whole input once and score the options, with no chain of thought and no token-by-token generation, so every decision costs one forward pass. Calibration makes their confidence honest, which is what lets an escalation rule send only the genuinely hard cases to System 2. Logits, temperatures, and escalation scores here are illustrative.
      </p>
    </ChartCard>
  );
}
