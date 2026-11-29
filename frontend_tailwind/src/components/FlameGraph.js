"use client";

// Flame graph of a sampled CPU profile. Frames grow in row by row on load,
// clicking a frame zooms into it (every frame's left/width transitions to the
// new range), and search dims everything that doesn't match.
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";

// [name, self samples, children]: a Node.js API server under load
const profile = [
  "all", 0, [
    ["node:main", 4, [
      ["http.Server.emit", 6, [
        ["app.handle", 8, [
          ["middleware.auth", 4, [
            ["jwt.verify", 6, [["crypto.createVerify", 38, []], ["base64url.decode", 9, []]]],
            ["sessionStore.get", 5, [["redis.get", 21, []]]],
          ]],
          ["middleware.logger", 3, [["pino.write", 14, []]]],
          ["router.dispatch", 7, [
            ["GET /api/orders", 4, [
              ["OrdersController.list", 6, [
                ["db.query", 5, [["pg.Client.query", 12, [["socket.read", 41, []], ["parseRows", 27, []]]]]],
                ["applyDiscounts", 4, [["priceRules.evaluate", 33, []]]],
                ["serializeOrders", 5, [["JSON.stringify", 46, []]]],
              ]],
            ]],
            ["GET /api/search", 3, [
              ["SearchController.find", 5, [
                ["tokenize", 18, [["String.normalize", 11, []]]],
                ["rankResults", 6, [["scoreDocument", 9, [["tfidf", 52, []], ["levenshtein", 24, []]]], ["Array.sort", 19, []]]],
              ]],
            ]],
            ["POST /api/checkout", 4, [
              ["CheckoutController.create", 5, [
                ["stripe.charges.create", 4, [["https.request", 31, []]]],
                ["db.transaction", 6, [["pg.Client.query", 22, [["socket.read", 17, []]]]]],
                ["renderReceipt", 7, [["handlebars.compile", 26, []]]],
              ]],
            ]],
          ]],
        ]],
      ]],
      ["timers.processTimers", 3, [["metrics.flush", 6, [["zlib.gzip", 23, []]]]]],
    ]],
    ["gc", 34, []],
  ],
];

// Flatten into frames with each one's start and width as fractions of the root
function layout() {
  const frames = [];
  const walk = ([name, self, children], depth, start, parent) => {
    const frame = { id: frames.length, name, self, depth, start, parent, children: [] };
    frames.push(frame);
    let x = start;
    for (const child of children) {
      const c = walk(child, depth + 1, x, frame);
      frame.children.push(c);
      x += c.value;
    }
    frame.value = x - start + self;
    return frame;
  };
  walk(profile, 0, 0, null);
  const total = frames[0].value;
  frames.forEach((f) => {
    f.x = f.start / total;
    f.w = f.value / total;
  });
  return { frames, total, maxDepth: Math.max(...frames.map((f) => f.depth)) };
}

const { frames, total, maxDepth } = layout();

// Warm, stable colour per function name, so the same function looks the same everywhere
function color(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${(h % 46) + 2} ${82 + (h % 13)}% ${56 + ((h >> 4) % 10)}%)`;
}

const ROW = 22;
const pct = (n) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`;

const isAncestor = (a, f) => {
  for (let p = f; p; p = p.parent) if (p === a) return true;
  return false;
};

export default function FlameGraphDemo() {
  const [focus, setFocus] = useState(frames[0]);
  const [hover, setHover] = useState(null);
  const [query, setQuery] = useState("");
  const [icicle, setIcicle] = useState(false);
  const [width, setWidth] = useState(0);
  const boxRef = useRef(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setFocus(frames[0]);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = query.trim().toLowerCase();
  const matches = (f) => q && f.name.toLowerCase().includes(q);
  // Matched share of all samples, counting nested matches (recursion) once
  const matched = q ? frames.filter((f) => matches(f) && ![...ancestors(f)].some(matches)).reduce((s, f) => s + f.value, 0) : 0;

  const trail = [...ancestors(focus)].reverse().concat(focus);
  const shown = hover ?? focus;

  return (
    <section className="overflow-hidden rounded-lg border border-gray-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <div>
          <h2 className="text-sm font-medium text-gray-900">CPU profile · api-server</h2>
          <p className="text-xs text-gray-500">
            {total.toLocaleString()} samples at 1 ms{q && ` · “${query.trim()}” matches ${pct(matched / total)}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex h-9 items-center gap-2 rounded-md border border-gray-300 px-2.5 transition focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100">
            <Icon name="search" className="h-4 w-4 text-gray-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search, e.g. query"
              aria-label="Search functions"
              className="w-36 bg-transparent text-sm focus:outline-hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => setIcicle((v) => !v)}
            aria-pressed={icicle}
            className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 active:scale-95"
          >
            <Icon name="flip" className={`h-4 w-4 transition-transform duration-500 ${icicle ? "rotate-180" : ""}`} />
            {icicle ? "Icicle" : "Flame"}
          </button>
        </div>
      </header>

      {/* Breadcrumb of the zoomed-in path */}
      <nav aria-label="Zoom path" className="flex min-h-10 flex-wrap items-center gap-1 border-b border-gray-100 px-5 py-2 text-xs">
        {trail.map((f, i) => (
          <span key={f.id} className="flex animate-fade-in items-center gap-1">
            {i > 0 && <Icon name="chevron" className="h-3 w-3 text-gray-400" />}
            <button
              type="button"
              onClick={() => setFocus(f)}
              disabled={f === focus}
              className="rounded-sm px-1 py-0.5 font-mono text-blue-700 transition hover:bg-blue-50 disabled:text-gray-900 disabled:hover:bg-transparent"
            >
              {f.name}
            </button>
          </span>
        ))}
        {focus !== frames[0] && <span className="ml-auto text-gray-400">Esc to reset</span>}
      </nav>

      <div className="px-5 py-4">
        <div ref={boxRef} className="relative overflow-hidden" style={{ height: (maxDepth + 1) * ROW }} onMouseLeave={() => setHover(null)}>
          {frames.map((f) => {
            const above = isAncestor(f, focus) && f !== focus; // ancestors of the zoomed frame span the full width
            const inside = isAncestor(focus, f);
            const x = above ? 0 : (f.x - focus.x) / focus.w;
            const w = above ? 1 : f.w / focus.w;
            const visible = above || inside;
            const dim = (q && !matches(f)) || above;
            const row = icicle ? f.depth : maxDepth - f.depth;
            return (
              <button
                key={f.id}
                type="button"
                tabIndex={visible ? 0 : -1}
                aria-hidden={!visible}
                aria-label={`${f.name}, ${pct(f.value / total)} of samples`}
                onClick={() => setFocus(f === focus ? f.parent ?? f : f)}
                onMouseEnter={() => setHover(f)}
                onFocus={() => setHover(f)}
                className={`absolute origin-left animate-grow-x overflow-hidden border-r border-b-2 border-white px-1 text-left font-mono text-[11px] leading-5 text-gray-900/85 transition-[left,width,top,opacity,filter] duration-500 ease-out hover:brightness-110 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  visible ? "" : "pointer-events-none opacity-0"
                } ${hover && hover.name === f.name && hover !== f ? "brightness-110" : ""}`}
                style={{
                  left: `${x * 100}%`,
                  width: `${w * 100}%`,
                  top: row * ROW,
                  height: ROW,
                  background: dim ? (q && !matches(f) ? "#e5e7eb" : "#fde4cf") : color(f.name),
                  outline: hover === f ? "1px solid rgb(17 24 39 / 0.6)" : undefined,
                  outlineOffset: -1,
                  animationDelay: `${f.depth * 70}ms`,
                }}
              >
                {w * width > 34 && <span className="block truncate">{f.name}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Details of the hovered (or zoomed) frame */}
      <footer className="grid grid-cols-2 gap-x-6 gap-y-1 border-t border-gray-100 bg-gray-50 px-5 py-3 text-xs sm:grid-cols-4">
        <div className="col-span-2 flex min-w-0 items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-xs" style={{ background: color(shown.name) }} />
          <span className="truncate font-mono text-sm text-gray-900">{shown.name}</span>
        </div>
        <Stat label="Total" value={`${shown.value} ms · ${pct(shown.value / total)}`} />
        <Stat label="Self" value={`${shown.self} ms · ${pct(shown.self / total)}`} />
      </footer>
    </section>
  );
}

function* ancestors(f) {
  for (let p = f.parent; p; p = p.parent) yield p;
}

function Stat({ label, value }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-gray-500">{label}</span>
      <span key={value} className="animate-fade-in tabular-nums text-gray-900">{value}</span>
    </div>
  );
}
