"use client";

// Shared pieces for the Neural Networks demos: colours, deterministic weights, and buttons.
import { SERIES, STATUS } from "@/components/charts/chartKit";
import Icon from "@/components/Icon";

// Diverging scale for signed values (weights, activations): blue below zero, orange above.
export const NEG = SERIES[0];
export const POS = SERIES[1];
export const NEUTRAL = "#f3f4f6";
export const GRAD = STATUS.critical;

// One colour per layer type, so the same kind of layer looks the same in every demo
export const LAYER_COLORS = {
  input: "#6b7280",
  conv: SERIES[0],
  pool: SERIES[2],
  flatten: "#9ca3af",
  dense: SERIES[1],
  bottleneck: SERIES[3],
  output: SERIES[4],
};

// Deterministic value in [0, 1) from integer keys, so weights survive re-renders and layer edits
export function hash(...keys) {
  let h = 2166136261;
  for (const k of keys) {
    h = Math.imul(h ^ (k | 0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
  }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Same, from a string (a word's embedding, for example)
export function hashString(s, ...keys) {
  let n = 0;
  for (const ch of s) n = (Math.imul(n, 31) + ch.charCodeAt(0)) | 0;
  return hash(n, ...keys);
}

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

export function mix(a, b, t) {
  const [x, y] = [rgb(a), rgb(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(" ")})`;
}

// Fill for a signed value: light grey at zero, full blue or orange at ±max
export function diverging(v, max = 1) {
  return mix(NEUTRAL, v < 0 ? NEG : POS, Math.min(1, Math.abs(v) / max));
}

// Readable text on a diverging() fill
export const inkOn = (v, max = 1) => (Math.abs(v) / max > 0.55 ? "#fff" : "#1f2937");

export const fmt = (v, digits = 2) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(digits);

export function Button({ icon, children, primary = false, className = "", ...props }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition active:scale-95 disabled:pointer-events-none disabled:opacity-50 ${
        primary ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
      } ${className}`}
    >
      {icon && <Icon name={icon} className="h-4 w-4" />}
      {children}
    </button>
  );
}

// Small −/+ stepper, used for layer counts and widths
export function Stepper({ label, value, min, max, onChange, disabled }) {
  const btn =
    "flex h-6 w-6 items-center justify-center rounded-sm text-gray-600 transition hover:bg-gray-200 active:scale-90 disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex items-center gap-0.5 rounded-md bg-gray-100 p-0.5 text-xs" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={disabled || value <= min} aria-label={`Fewer: ${label}`}>
        <Icon name="minus" className="h-3.5 w-3.5" />
      </button>
      <span key={value} className="min-w-5 animate-pop-in text-center font-medium tabular-nums text-gray-900">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={disabled || value >= max} aria-label={`More: ${label}`}>
        <Icon name="plus" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function Swatch({ color, label, ring = false }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-gray-600">
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={ring ? { boxShadow: `inset 0 0 0 2px ${color}` } : { background: color }}
      />
      {label}
    </span>
  );
}
