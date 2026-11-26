"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

/**
 * PlatformShowcase — giriş / landing sayfasının sağ yarısı için izometrik "dijital dönüşüm" sahnesi.
 *
 * Ortada platformun logosu: altında üç Space katmanı, etrafında dönen veri halkaları.
 * Yanında küçük kutularla veri kaynakları (ERP, MES, IoT, API). Sağda ofis, önde araba koltuğu
 * üreten bir hat. Veri, ızgara yönünde akan şeritlerle bağlanır.
 *
 * Etkileşim
 *  - Hattın ucundaki kırmızı ALARM butonu: bant durur, hattın andon (operatör) ekranı kırmızıya
 *    döner, sinyal kulesi yanıp söner, alarm ofise ve platforma da yansır. Tekrar basınca RESET.
 *  - İmleç bir bölgenin üstündeyse bölge çerçevelenir, o bölgeye giden akış hızlanır.
 *  - İmleç platformun üstündeyse piramit katmanları ve logo plakası yaylanarak ayrılır.
 *  - İmleç hattın üstündeyse en yakın koltuk aşamasıyla etiketlenir.
 *  - `pulse` her arttığında (ör. form gönderildi) tüm akış kısa süre hızlanır.
 *
 * `logo`: 24x24 koordinatında çizilmiş SVG çocukları (kendi logonu ver). Verilmezse bir yer tutucu çizilir.
 * Üst kapsayıcı boyut vermelidir (sahne `size-full`). `prefers-reduced-motion` açıksa her şey sakin
 * bir anda durur; alarm yine çalışır. Dış bağımlılık yok.
 */

/* ----------------------------------------------------------------------- sabitler */

const W = 720;
const H = 920;
// Görünüm kutusu: izometrik hat ve ofis sahne kenarlarından taşmasın diye W×H çerçevesinden biraz geniş.
const VB_X = -185;
const VB_Y = -100;
const VB_W = 1000;
const VB_H = 1080;
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const IDLE_MS = 4500;
const TOTAL = 4; // 0 kaynaklar · 1 platform · 2 ofis · 3 hat · 4 canlı
const BOOT_STEP_MS = 900;

/** İzometrik 2:1 izdüşüm: 1 ızgara birimi = A px. +gx aşağı-sağ, +gy aşağı-sol, gz yukarı. */
const A = 40;
type Pt = readonly [number, number];
const O: Pt = [360, 430];
/** Piramit + logo bloğu, ofisten ve hattan uzaklaşsın diye dikeyde yukarı alınır. */
const CORE_UP = 50;
const g = (gx: number, gy: number, gz = 0): Pt => [O[0] + (gx - gy) * A, O[1] + ((gx + gy) * A) / 2 - gz];
const r1 = (v: number): number => Math.round(v * 10) / 10;
const poly = (...p: Pt[]): string => p.map(([x, y]) => `${r1(x)},${r1(y)}`).join(" ");

const BELT_GY = 8.3; // bant ekseni
const BELT_W = 1.8;
const BELT_H = 16;
const BELT_GX0 = -5;
const BELT_GX1 = 13;
const STATIONS = [-0.5, 4.5, 9.5] as const; // 01 FRAME · 02 UPHOLSTERY · 03 QC
const STATION_NAMES = ["01 · FRAME", "02 · UPHOLSTERY", "03 · QC"] as const;
const SEAT_STAGES = ["raw parts", "frame welded", "upholstered", "QC passed"] as const;
const SEAT_COUNT = 4;
const SEAT_GAP = 4.4;
const LOOP = SEAT_COUNT * SEAT_GAP;
const SEAT_S0 = -4.6;
const SEAT_SPEED = 1.15; // gx/sn
const DOCK_GX = 12.2;
const GATE_H = 124;

/** Hat, geri kalan sahneden daha küçük çizilir: ölçek, besleme şeridinin bant ile buluştuğu noktaya göre. */
const LS = 0.78;
const LP = g(-0.4, BELT_GY - BELT_W / 2, 0);
const LT = `translate(${r1(LP[0])} ${r1(LP[1])}) scale(${LS}) translate(${r1(-LP[0])} ${r1(-LP[1])})`;
/** Hat koordinatından ölçekli ekran koordinatına. */
const gl = (gx: number, gy: number, gz = 0): Pt => {
  const p = g(gx, gy, gz);
  return [LP[0] + (p[0] - LP[0]) * LS, LP[1] + (p[1] - LP[1]) * LS];
};
const ALARM_STATION = "STATION 02 · FABRIC JAM";

/* ----------------------------------------------------------------- bölgeler ve izler */

type ZoneId = "sources" | "core" | "office" | "line";
const ZONE_IDX: Record<ZoneId, number> = { sources: 0, core: 1, office: 2, line: 3 };

interface ZoneRect {
  id: ZoneId;
  name: string;
  metric: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const ZONES: readonly ZoneRect[] = [
  { id: "sources", name: "Data sources", metric: "4 connected · 12.4k msg/s", x: -55, y: 5, w: 375, h: 300 },
  { id: "core", name: "Platform", metric: "4 layers · 9 projects", x: 190, y: 150, w: 340, h: 320 },
  { id: "office", name: "Office", metric: "live dashboards", x: 535, y: 360, w: 260, h: 245 },
  { id: "line", name: "Seat line A", metric: "3 stations · 41 seats/h", x: -190, y: 460, w: 670, h: 340 },
];

/** Izgara koordinatlı noktalardan köşeleri yuvarlatılmış şerit yolu. */
function lane(pts: readonly Pt[], rad = 9): string {
  const s = pts.map(([gx, gy]) => g(gx, gy, 0));
  let d = `M${r1(s[0][0])} ${r1(s[0][1])}`;
  for (let i = 1; i < s.length - 1; i++) {
    const [px, py] = s[i - 1];
    const [cx, cy] = s[i];
    const [nx, ny] = s[i + 1];
    const l1 = Math.hypot(cx - px, cy - py) || 1;
    const l2 = Math.hypot(nx - cx, ny - cy) || 1;
    const rr = Math.min(rad, l1 / 2, l2 / 2);
    d += `L${r1(cx - ((cx - px) / l1) * rr)} ${r1(cy - ((cy - py) / l1) * rr)}`;
    d += `Q${r1(cx)} ${r1(cy)} ${r1(cx + ((nx - cx) / l2) * rr)} ${r1(cy + ((ny - cy) / l2) * rr)}`;
  }
  const l = s[s.length - 1];
  return `${d}L${r1(l[0])} ${r1(l[1])}`;
}

interface TraceDef {
  a: ZoneId;
  b: ZoneId;
  d: string;
  rev?: boolean;
  alarm?: boolean; // alarmda kırmızı paketler akar
  n: number; // paket sayısı
}

const SRC_GX = -9.0;
const SRC_GY = [-6.3, -4.2, -2.1, 0] as const;
const COLLECT_GX = -4.8;
const OFFICE_GX = 4.9;

const TRACES: readonly TraceDef[] = [
  ...SRC_GY.map(
    (gy): TraceDef => ({
      a: "sources",
      b: "core",
      n: 1,
      d: lane([[SRC_GX + 0.7, gy], [COLLECT_GX, gy], [COLLECT_GX, 0], [-2.0 - CORE_UP / A, 0]]),
    })
  ),
  { a: "core", b: "office", n: 2, alarm: true, d: lane([[2.0 - CORE_UP / A - 0.1, -1.2], [OFFICE_GX, -1.2]]) },
  { a: "core", b: "line", n: 2, d: lane([[-0.4, 0.5], [-0.4, BELT_GY - BELT_W / 2]]) },
  { a: "core", b: "line", n: 2, rev: true, alarm: true, d: lane([[0.6, 0.5], [0.6, BELT_GY - BELT_W / 2]]) },
];

/* ------------------------------------------------------------------------ stiller */

const CSS = `
.fx-zone{transition:opacity .6s}
.fx-zone[data-st="off"]{opacity:.32}
.fx-zone[data-st="next"]{opacity:.86}
.fx-trace{transition:stroke .4s}
.fx-march{animation:fx-march 1s linear infinite}
@keyframes fx-march{to{stroke-dashoffset:-9}}
.fx-blink{animation:fx-blink 1.1s steps(1) infinite}
@keyframes fx-blink{50%{opacity:.2}}
.fx-blink-fast{animation:fx-blink .6s steps(1) infinite}
.fx-float{animation:fx-float 4s ease-in-out infinite}
@keyframes fx-float{50%{transform:translateY(-4px)}}
.fx-pulse{transform-box:fill-box;transform-origin:center;animation:fx-pulse 3.2s ease-out infinite}
@keyframes fx-pulse{0%{transform:scale(.7);opacity:.5}100%{transform:scale(1.5);opacity:0}}
.fx-bar{transform-box:fill-box;transform-origin:bottom;animation:fx-bar 2.6s ease-in-out infinite alternate}
@keyframes fx-bar{from{transform:scaleY(.35)}to{transform:scaleY(1)}}

/* üretim hattı: bant durunca makineler de durur */
[data-run="0"] .fx-m{animation-play-state:paused !important}
.fx-belt{stroke-dasharray:10 9;animation:fx-belt .6s linear infinite}
@keyframes fx-belt{to{stroke-dashoffset:-19}}
.fx-arm1{transform-origin:0 0;animation:fx-arm1 7s cubic-bezier(.45,.05,.3,1) infinite}
@keyframes fx-arm1{0%,100%{transform:rotate(-26deg)}18%{transform:rotate(-6deg)}36%{transform:rotate(14deg)}56%{transform:rotate(16deg)}70%{transform:rotate(6deg)}86%{transform:rotate(-18deg)}}
.fx-arm2{transform-origin:0 0;animation:fx-arm2 7s cubic-bezier(.45,.05,.3,1) infinite}
@keyframes fx-arm2{0%,100%{transform:rotate(38deg)}18%{transform:rotate(18deg)}36%{transform:rotate(-18deg)}40%{transform:rotate(-24deg)}44%{transform:rotate(-20deg)}48%{transform:rotate(-26deg)}52%{transform:rotate(-21deg)}56%{transform:rotate(-24deg)}70%{transform:rotate(8deg)}86%{transform:rotate(30deg)}}
.fx-weld{animation:fx-weld 7s linear infinite}
@keyframes fx-weld{0%,34%{opacity:0}38%,58%{opacity:1}64%,100%{opacity:0}}
.fx-spark{animation:fx-spark .32s steps(1) infinite}
@keyframes fx-spark{0%{opacity:1}50%{opacity:.1}}
.fx-press{animation:fx-press 1.7s ease-in-out infinite alternate}
@keyframes fx-press{from{transform:translateY(0)}to{transform:translateY(24px)}}
.fx-scan{animation:fx-scan 1.7s ease-in-out infinite alternate}
@keyframes fx-scan{from{transform:translate(0,0)}to{transform:translate(var(--sx),var(--sy))}}
.fx-work{transform-origin:0 0;animation:fx-work 1.1s ease-in-out infinite alternate}
@keyframes fx-work{from{transform:rotate(-34deg)}to{transform:rotate(16deg)}}
.fx-fade{transition:opacity .2s}
.fx-seats{transition:opacity .6s}
[data-line="off"] .fx-seats{opacity:.32}
[data-line="next"] .fx-seats{opacity:.86}

/* alarm butonu */
.fx-btn{cursor:pointer;outline:none}
.fx-btn .fx-cap{transition:transform .12s}
.fx-btn:active .fx-cap{transform:translateY(3px)}
.fx-btn .fx-focus{opacity:0}
.fx-btn:focus-visible .fx-focus{opacity:1}
.fx-ping{transform-box:fill-box;transform-origin:center;animation:fx-ping 1.8s ease-out infinite}
@keyframes fx-ping{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.9);opacity:0}}
.fx-halo{transform-box:fill-box;transform-origin:center;animation:fx-halo .9s ease-in-out infinite alternate}
@keyframes fx-halo{from{transform:scale(.8);opacity:.25}to{transform:scale(1.25);opacity:.6}}

@media (prefers-reduced-motion: reduce){
  .fx-root *{animation:none !important}
}
`;

/* -------------------------------------------------------------------- yardımcılar */

type St = "on" | "next" | "off";
const stOf = (idx: number, n: number): St => (n > idx ? "on" : n === idx ? "next" : "off");
const traceSt = (t: TraceDef, n: number): St => {
  const a = stOf(ZONE_IDX[t.a], n);
  const b = stOf(ZONE_IDX[t.b], n);
  if (a === "on" && b === "on") return "on";
  if ((a === "next" && b === "on") || (a === "on" && b === "next")) return "next";
  return "off";
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const STROKE = "stroke-[#CFCBC1] dark:stroke-foreground/[0.3]";

/** Seramik malzeme paleti: açık temada sıcak kağıt, koyu temada nötr gri. Değişkenler kök elemandan gelir. */
const THEME = [
  "[--fx-sl:#F1EFE9] dark:[--fx-sl:#2e2e2e]",
  "[--fx-sr:#DFDBD2] dark:[--fx-sr:#232323]",
  "[--fx-t0:#FFFFFF] dark:[--fx-t0:#343434]",
  "[--fx-t1:#F2EFE9] dark:[--fx-t1:#2a2a2a]",
  "[--fx-b0:#FFFFFF] dark:[--fx-b0:#3c3c3c]",
  "[--fx-b1:#E6E2DA] dark:[--fx-b1:#2c2c2c]",
  "[--fx-in0:#EFEBE4] dark:[--fx-in0:#262626]",
  "[--fx-in1:#FFFFFF] dark:[--fx-in1:#303030]",
  "[--fx-shade:#7C7566] dark:[--fx-shade:#000000]",
].join(" ");

/** Köşeleri yuvarlatılmış dikdörtgen izi (ızgara ya da düzlem koordinatında), saat yönünde. */
function rounded(gx: number, gy: number, w: number, d: number, rad: number, steps = 6): Pt[] {
  if (rad <= 0) return [[gx, gy], [gx + w, gy], [gx + w, gy + d], [gx, gy + d]];
  const r = Math.min(rad, w / 2, d / 2);
  const corners: [number, number, number][] = [
    [gx + w - r, gy + r, -90],
    [gx + w - r, gy + d - r, 0],
    [gx + r, gy + d - r, 90],
    [gx + r, gy + r, 180],
  ];
  const pts: Pt[] = [];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + (90 * i) / steps) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

/** Dikey olarak çekilmiş (extrude) dışbükey şekil = üst ve alt çizgisinin dışbükey zarfı. */
function hull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...build(pts), ...build([...pts].reverse())];
}

/** Dışbükey çokgenin x >= cx tarafı (sağ yüzü ayırmak için). */
function clipRight(pts: Pt[], cx: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ain = a[0] >= cx;
    const bin = b[0] >= cx;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (cx - a[0]) / (b[0] - a[0]);
      out.push([cx, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Bir kutunun ön (alt) kenarı: sol uçtan sağ uca sıralı nokta dizisi. */
function frontEdge(gx: number, gy: number, w: number, d: number, rad: number, z: number): Pt[] {
  const pts = rounded(gx, gy, w, d, rad).map(([x, y]) => g(x, y, z));
  const cy = g(gx + w / 2, gy + d / 2, z)[1];
  return pts.filter((p) => p[1] >= cy - 0.5).sort((a, b) => a[0] - b[0]);
}

/** Ortak tanımlar: seramik gölgelendirme, pah, kristal küre, yumuşak bulanıklıklar. */
function Defs() {
  const stop = (o: number, v: string, op?: number) => <stop offset={o} style={{ stopColor: `var(${v})`, stopOpacity: op }} />;
  return (
    <defs>
      <linearGradient id="fx-shade" x1="0" y1="0" x2="0" y2="1">
        {stop(0.45, "--fx-shade", 0)}
        {stop(1, "--fx-shade", 0.16)}
      </linearGradient>
      <linearGradient id="fx-bevel" x1="0" y1="0" x2="1" y2="1">
        {stop(0, "--fx-b0")}
        {stop(1, "--fx-b1")}
      </linearGradient>
      <linearGradient id="fx-top" x1="0.1" y1="0" x2="0.9" y2="1">
        {stop(0, "--fx-t0")}
        {stop(1, "--fx-t1")}
      </linearGradient>
      <linearGradient id="fx-inlay" x1="0" y1="0" x2="1" y2="1">
        {stop(0, "--fx-in0")}
        {stop(1, "--fx-in1")}
      </linearGradient>
      <linearGradient id="fx-cbody" x1="0.15" y1="0.1" x2="0.85" y2="0.95">
        <stop offset="0" stopColor="#FFE7D8" stopOpacity="0.9" />
        <stop offset="0.5" stopColor="#FFA56E" stopOpacity="0.88" />
        <stop offset="1" stopColor="#F2661F" stopOpacity="0.95" />
      </linearGradient>
      <radialGradient id="fx-crefract" cx="0.6" cy="0.78" r="0.45">
        <stop offset="0" stopColor="#FFF4EC" stopOpacity="0.85" />
        <stop offset="1" stopColor="#FFF4EC" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="fx-crim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="1" stopColor="#C94F12" stopOpacity="0.55" />
      </linearGradient>
      <radialGradient id="fx-chalo" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.5" stopColor="#FF7A2F" stopOpacity="0.14" />
        <stop offset="1" stopColor="#FF7A2F" stopOpacity="0" />
      </radialGradient>
      <filter id="fx-blur-sm" filterUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000">
        <feGaussianBlur stdDeviation="3" />
      </filter>
      <filter id="fx-blur-lg" filterUnits="userSpaceOnUse" x="-1000" y="-1000" width="3000" height="3000">
        <feGaussianBlur stdDeviation="14" />
      </filter>
    </defs>
  );
}

/** Kehribar camdan küçük küre: parlak üst kenar, ışık toplayan alt, keskin yansıma. */
function Crystal({ size }: { size: number }) {
  return (
    <g>
      <circle r={r1(size * 1.55)} fill="url(#fx-chalo)" />
      <circle r={size} fill="url(#fx-cbody)" />
      <circle r={size} fill="url(#fx-crefract)" />
      <circle r={size - 0.5} fill="none" stroke="url(#fx-crim)" strokeWidth="1" />
      <ellipse
        cx={r1(-size * 0.32)}
        cy={r1(-size * 0.4)}
        rx={r1(size * 0.36)}
        ry={r1(size * 0.2)}
        transform={`rotate(-30 ${r1(-size * 0.32)} ${r1(-size * 0.4)})`}
        fill="#FFFFFF"
        opacity="0.95"
      />
      <circle cx={r1(size * 0.34)} cy={r1(-size * 0.5)} r={Math.max(0.7, r1(size * 0.07))} fill="#FFFFFF" opacity="0.85" />
    </g>
  );
}

/** İzometrik seramik kutu: tek gövde (sol açık, sağ koyu), pahlı üst yüz, yumuşak kenar. `rad` > 0 ise köşeler yuvarlanır. */
function Prism({
  gx,
  gy,
  w,
  d,
  h,
  z0 = 0,
  top,
  side,
  wire = false,
  rad = 0,
}: {
  gx: number;
  gy: number;
  w: number;
  d: number;
  h: number;
  z0?: number;
  top?: string;
  side?: string;
  wire?: boolean;
  rad?: number;
}) {
  const zt = z0 + h;
  if (wire) {
    const T = poly(g(gx, gy, zt), g(gx + w, gy, zt), g(gx + w, gy + d, zt), g(gx, gy + d, zt));
    const L = poly(g(gx, gy + d, z0), g(gx + w, gy + d, z0), g(gx + w, gy + d, zt), g(gx, gy + d, zt));
    const R = poly(g(gx + w, gy, z0), g(gx + w, gy + d, z0), g(gx + w, gy + d, zt), g(gx + w, gy, zt));
    return (
      <g className="fill-none stroke-foreground/[0.5] dark:stroke-foreground/[0.55]" strokeWidth="1.2" strokeLinejoin="round">
        <polygon points={L} />
        <polygon points={R} />
        <polygon points={T} />
      </g>
    );
  }
  const fp = rounded(gx, gy, w, d, rad);
  const up = fp.map(([x, y]) => g(x, y, zt));
  const lo = fp.map(([x, y]) => g(x, y, z0));
  const body = hull([...up, ...lo]);
  const right = clipRight(body, g(gx + w, gy + d, 0)[0]);
  const ins = Math.min(0.06, w * 0.2, d * 0.2);
  const inner = rounded(gx + ins, gy + ins, w - 2 * ins, d - 2 * ins, Math.max(rad - ins, 0)).map(([x, y]) => g(x, y, zt));
  const bodyPts = poly(...body);
  return (
    <g strokeWidth="1" strokeLinejoin="round">
      <polygon points={bodyPts} className={side} style={side ? undefined : { fill: "var(--fx-sl)" }} />
      <polygon points={poly(...right)} className={side} style={side ? undefined : { fill: "var(--fx-sr)" }} />
      {side && <polygon points={poly(...right)} className="fill-foreground/[0.07] dark:fill-black/[0.42]" />}
      <polygon points={bodyPts} fill="url(#fx-shade)" />
      <polygon points={bodyPts} className={`fill-none ${STROKE}`} />
      {top ? (
        <polygon points={poly(...up)} className={`${top} ${STROKE}`} />
      ) : (
        <>
          <polygon points={poly(...up)} fill="url(#fx-bevel)" className={STROKE} />
          <polygon points={poly(...inner)} fill="url(#fx-top)" stroke="#fff" strokeOpacity="0.9" className="dark:[stroke-opacity:0.12]" />
        </>
      )}
    </g>
  );
}

function Led({ st, x, y }: { st: St; x: number; y: number }) {
  const cls = st === "on" ? "fill-emerald-500" : st === "next" ? "fill-[#FF7A2F] fx-blink" : "fill-foreground/[0.25] dark:fill-[#363636]";
  return <circle cx={x} cy={y} r="3" className={cls} />;
}

/* ----------------------------------------------------------------- zemin ve halkalar */

const RING_R = [3.3, 5.3] as const;
const ringE = (rr: number) => ({ rx: Math.SQRT2 * A * rr, ry: (Math.SQRT2 * A * rr) / 2 });

function Ground({ mid }: { mid: string }) {
  const lines: ReactNode[] = [];
  for (let k = -10; k <= 10; k += 2) {
    const a1 = g(k, -10);
    const a2 = g(k, 10);
    const b1 = g(-10, k);
    const b2 = g(10, k);
    lines.push(<line key={`x${k}`} x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} />);
    lines.push(<line key={`y${k}`} x1={b1[0]} y1={b1[1]} x2={b2[0]} y2={b2[1]} />);
  }
  return (
    <g>
      <defs>
        <radialGradient id={`${mid}-fade`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff" stopOpacity="1" />
          <stop offset="60%" stopColor="#fff" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={`${mid}-m`} maskUnits="userSpaceOnUse" x={-400} y={30} width={1520} height={780}>
          <ellipse cx={O[0]} cy={O[1] + 10} rx={560} ry={330} fill={`url(#${mid}-fade)`} />
        </mask>
      </defs>
      <g mask={`url(#${mid}-m)`}>
        <polygon points={poly(g(-10, -10), g(10, -10), g(10, 10), g(-10, 10))} className="fill-[#EDEAE2]/60 dark:fill-[#202020]" />
        <g className="stroke-[#D3CFC6] dark:stroke-foreground/[0.13]" strokeWidth="0.8">
          {lines}
        </g>
      </g>
    </g>
  );
}

/** Piramidin zemindeki yumuşak temas gölgesi. */
function CoreShadow() {
  const big = rounded(-2.7, -2.7, 5.4, 5.4, 1.1, 8).map(([x, y]) => g(x, y, 0));
  const small = rounded(-2.1, -2.1, 4.2, 4.2, 0.8, 8).map(([x, y]) => g(x, y, 0));
  return (
    <g style={{ pointerEvents: "none" }}>
      <polygon points={poly(...big)} fill="#8A8377" opacity="0.2" filter="url(#fx-blur-lg)" />
      <polygon points={poly(...small)} fill="#5D574D" opacity="0.16" filter="url(#fx-blur-sm)" />
    </g>
  );
}

function Rings({ n, alarm }: { n: number; alarm: boolean }) {
  const on = n >= 2;
  return (
    <g style={{ opacity: on ? 1 : 0.25 }} className="fx-fade">
      {RING_R.map((rr, i) => {
        const e = ringE(rr);
        return (
          <ellipse
            key={rr}
            cx={O[0]}
            cy={O[1] - CORE_UP}
            rx={e.rx}
            ry={e.ry}
            className={`fill-none ${alarm && i === 0 ? "stroke-red-500/[0.5]" : "stroke-[#D9D6D0] dark:stroke-foreground/[0.28]"}`}
            strokeWidth="1"
            opacity={i ? 0.65 : 0.8}
          />
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------- veri kaynakları (kutular) */

/** ci: bağlı olduğu piramit katmanı (renk). */
const SOURCES = [
  { name: "ERP", kind: "db", ci: 3 },
  { name: "MES", kind: "gear", ci: 2 },
  { name: "IoT", kind: "wifi", ci: 0 },
  { name: "API", kind: "cloud", ci: 1 },
] as const;

function SrcIcon({ kind }: { kind: string }) {
  const s = "fill-none stroke-foreground/[0.75] dark:stroke-foreground/[0.55]";
  if (kind === "db")
    return (
      <g className={s} strokeWidth="1.3">
        <ellipse cx="0" cy="-5" rx="7" ry="2.6" />
        <path d="M-7 -5V5C-7 6.5 -3.5 7.6 0 7.6S7 6.5 7 5V-5M-7 0C-7 1.5 -3.5 2.6 0 2.6S7 1.5 7 0" />
      </g>
    );
  if (kind === "gear")
    return (
      <g className={s} strokeWidth="1.3">
        <circle r="2.6" />
        <circle r="6.4" strokeWidth="3" strokeDasharray="2.6 2.5" />
      </g>
    );
  if (kind === "wifi")
    return (
      <g className={s} strokeWidth="1.4" strokeLinecap="round">
        <path d="M-7 -2A10 10 0 0 1 7 -2M-4.2 1.4A6 6 0 0 1 4.2 1.4" />
        <circle cy="5" r="1.1" className="fill-foreground/[0.7] dark:fill-foreground/[0.76]" />
      </g>
    );
  return (
    <path d="M-6 5.5H4.5A3.6 3.6 0 0 0 5 -1.6A5 5 0 0 0 -4.6 -2.4A3.6 3.6 0 0 0 -6 5.5Z" className={s} strokeWidth="1.3" strokeLinejoin="round" />
  );
}

/** Sunucu kabini: uzun dikey, ön yüzde raf üniteleri ve LED'ler, yan yüzde havalandırma. */
const RACK = { w: 1.2, d: 0.9, h: 62, units: 6 } as const;

function Rack({ gx, gy, ci, st, delay }: { gx: number; gy: number; ci: number; st: St; delay: number }) {
  const { w, d, h, units } = RACK;
  const x0 = gx - w / 2;
  const y0 = gy - d / 2;
  const fl = g(x0, y0 + d, h);
  const fr = g(x0 + w, y0 + d, h);
  const fwL = w * A;
  const fwR = d * A;
  const on = st === "on";
  return (
    <g>
      <Prism gx={x0} gy={y0} w={w} d={d} h={h} />
      {/* ön yüz */}
      <g transform={`translate(${r1(fl[0])} ${r1(fl[1])}) matrix(1 .5 0 1 0 0)`}>
        <rect x="2.5" y="3" width={fwL - 5} height={h - 6} rx="2" className="fill-background stroke-foreground/[0.28] dark:stroke-foreground/[0.36]" strokeWidth="0.9" />
        <rect x="6" y="6.5" width={fwL - 12} height="5" rx="1.6" className={PK_FILL[ci]} opacity="0.85" />
        {Array.from({ length: units }, (_, k) => {
          const y = 15 + k * ((h - 24) / units);
          return (
            <g key={k}>
              <rect x="6" y={r1(y)} width={fwL - 12} height={r1((h - 24) / units - 2.4)} rx="1.4" className="fill-foreground/[0.06] dark:fill-[#2a2a2a] stroke-foreground/[0.2] dark:stroke-foreground/[0.36]" strokeWidth="0.7" />
              <path d={`M9 ${r1(y + 3.2)}H20`} className="stroke-foreground/[0.3] dark:stroke-foreground/[0.36]" strokeWidth="1" strokeLinecap="round" />
              <circle cx={fwL - 12} cy={r1(y + 3.2)} r="1.3" className={on ? "fill-emerald-500" : "fill-foreground/[0.25] dark:fill-[#363636]"} />
              <circle
                cx={fwL - 17.5}
                cy={r1(y + 3.2)}
                r="1.3"
                className={on ? `${PK_FILL[ci]} fx-blink` : "fill-foreground/[0.25] dark:fill-[#363636]"}
                style={{ animationDelay: `${((k * 0.37 + delay) % 1.8).toFixed(2)}s` }}
              />
            </g>
          );
        })}
        <path d={`M8 ${h - 7}H${fwL - 8}`} className="stroke-foreground/[0.25] dark:stroke-foreground/[0.36]" strokeWidth="1" strokeDasharray="1.5 2" />
      </g>
      {/* yan yüz: havalandırma */}
      <g transform={`translate(${r1(fr[0])} ${r1(fr[1])}) matrix(1 -.5 0 1 0 0)`}>
        {Array.from({ length: 10 }, (_, k) => (
          <rect key={k} x="5" y={7 + k * 6} width={fwR - 10} height="1.7" rx=".8" className="fill-foreground/[0.14] dark:fill-[#363636]" />
        ))}
      </g>
    </g>
  );
}

function Sources({ n }: { n: number }) {
  const st = stOf(0, n);
  return (
    <g className="fx-zone" data-st={st}>
      {SOURCES.map((s, i) => {
        const gy = SRC_GY[i];
        const top = g(SRC_GX, gy, RACK.h);
        const base = g(SRC_GX, gy + RACK.d / 2, 0);
        return (
          <g key={s.name}>
            <Rack gx={SRC_GX} gy={gy} ci={s.ci} st={st} delay={i * 0.45} />
            <g transform={`translate(${r1(top[0])} ${r1(top[1] - 30)})`}>
              <g className="fx-float" style={{ animationDelay: `${i * 0.5}s` }}>
                <circle r="14" className="fill-background stroke-foreground/[0.35] dark:stroke-foreground/[0.46]" />
                <g transform="scale(.9)">
                  <SrcIcon kind={s.kind} />
                </g>
                <Led st={st} x={11} y={-11} />
              </g>
            </g>
            <text x={r1(base[0])} y={r1(base[1] + 18)} textAnchor="middle" fontSize="8" letterSpacing="1.4" fontFamily={MONO} className="fill-foreground/[0.5] dark:fill-foreground/[0.62]">
              {s.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------- platform: logo + katmanlar */

/** Endüstri 4.0 / otomasyon piramidi: alttan üste katmanlar. */
const TIERS = [
  { hw: 2.0, label: "FIELD · IoT", edge: "stroke-[#FF7A2F]" },
  { hw: 1.6, label: "CONTROL · PLC", edge: "stroke-sky-500" },
  { hw: 1.2, label: "MES · SCADA", edge: "stroke-emerald-500" },
  { hw: 0.8, label: "ENTERPRISE", edge: "stroke-violet-500" },
] as const;
const TIER_H = 16;
/** Piramit tepesi ile logo plakasının arası. Büyük değer plakayı havada bırakır. */
const LOGO_RISE = 36;
/** Hover'da katmanların ekran Y kayması, alttan üste; logo son indeks. Negatif yukarı. */
const SPLIT_Y = [20, 4, -16, -40, -66] as const;
/** Katman renkleri: veri paketleri bu renklerden rastgele seçilir. */
const PK_FILL = ["fill-[#FF7A2F]", "fill-sky-500", "fill-emerald-500", "fill-violet-500"] as const;
const PK_RING = ["fill-[#FF7A2F] opacity-25", "fill-sky-500 opacity-25", "fill-emerald-500 opacity-25", "fill-violet-500 opacity-25"] as const;

const CORE_HALF = TIERS[0].hw;

function DefaultLogo() {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M12 3l7.5 4.3v8.4L12 20l-7.5-4.3V7.3L12 3z" />
      <path d="M12 12l7.5-4.3M12 12L4.5 7.7M12 12v8" className="opacity-60" />
    </g>
  );
}

/** Logonun yan yüz renkleri, alttan üste: plakaya değdiği yerde koyu. */
const LOGO_SIDE = ["#B24C19", "#C3531C", "#D15A1F", "#DC6022", "#E46525", "#EA6A28"] as const;
const LOGO_SIDE_ALARM = ["#7F1D1D", "#8F2020", "#A12323", "#B42626", "#C92B2B", "#DC2F2F"] as const;

function LogoPlate({ alarm, logo }: { alarm: boolean; logo?: ReactNode }) {
  const half = 27;
  const depth = 10;
  const iso = (x: number, y: number, dy = 0): Pt => [(x - y) * 0.866, (x + y) * 0.5 + dy];
  const fp = rounded(-half, -half, half * 2, half * 2, 10, 8);
  const body = hull([...fp.map(([x, y]) => iso(x, y)), ...fp.map(([x, y]) => iso(x, y, depth))]);
  const right = clipRight(body, 0);
  const rim = rounded(-half + 4.5, -half + 4.5, half * 2 - 9, half * 2 - 9, 6, 8).map(([x, y]) => iso(x, y));
  const inlay = rounded(-half + 9, -half + 9, half * 2 - 18, half * 2 - 18, 4, 8).map(([x, y]) => iso(x, y));
  const plane = "matrix(0.866 0.5 -0.866 0.5 0 0)";
  const shades = alarm ? LOGO_SIDE_ALARM : LOGO_SIDE;
  const bodyPts = poly(...body);
  return (
    <g>
      <polygon points={poly(...fp.map(([x, y]) => iso(x * 1.15, y * 1.15, depth + 14)))} fill="#8A8377" opacity="0.2" filter="url(#fx-blur-sm)" />
      <polygon points={bodyPts} style={{ fill: "var(--fx-sl)" }} />
      <polygon points={poly(...right)} style={{ fill: "var(--fx-sr)" }} />
      <polygon points={bodyPts} fill="url(#fx-shade)" />
      <polygon points={bodyPts} className={`fill-none ${STROKE}`} />
      <polygon points={poly(...fp.map(([x, y]) => iso(x, y)))} fill="url(#fx-bevel)" className={STROKE} />
      <polygon points={poly(...rim)} fill="url(#fx-top)" stroke="#fff" strokeOpacity="0.9" className="dark:[stroke-opacity:0.12]" />
      <polygon
        points={poly(...inlay)}
        fill="url(#fx-inlay)"
        className={alarm ? "stroke-red-500/60" : "stroke-[#DDD9D1] dark:stroke-foreground/[0.2]"}
        strokeWidth="1.1"
      />
      {shades.map((c, k) => (
        <g key={k} transform={`translate(0 ${-k}) ${plane} scale(1.05) translate(-12 -12)`} style={{ color: c }}>
          {logo ?? <DefaultLogo />}
        </g>
      ))}
      <g transform={`translate(0 ${-shades.length}) ${plane} scale(1.05) translate(-12 -12)`} style={{ color: alarm ? "#EF4444" : "#FF7A2F" }}>
        {logo ?? <DefaultLogo />}
      </g>
    </g>
  );
}

function Core({ n, alarm, logo }: { n: number; alarm: boolean; logo?: ReactNode }) {
  const st = stOf(1, n);
  const live = n >= TOTAL;
  const topZ = TIERS.length * TIER_H;
  const top = g(0, 0, topZ);
  return (
    <g className="fx-zone" data-st={st}>
      {TIERS.map((t, i) => {
        const z0 = i * TIER_H;
        const fw = t.hw * 2 * A;
        const o = g(-t.hw, t.hw, z0 + TIER_H); // sol yüzün sol-üst köşesi
        return (
          <g key={t.label} data-split={i}>
            <Prism gx={-t.hw} gy={-t.hw} w={t.hw * 2} d={t.hw * 2} h={TIER_H} z0={z0} rad={0.22} />
            {/* ön kenarda ince renkli şerit: aralıktan sızan ışık gibi hafif parlar */}
            <polyline
              points={poly(...frontEdge(-t.hw, -t.hw, t.hw * 2, t.hw * 2, 0.22, z0 + 2))}
              className={`fill-none ${alarm && i === 0 ? "stroke-red-500" : t.edge}`}
              strokeWidth="5"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.4"
              filter="url(#fx-blur-sm)"
            />
            <polyline
              points={poly(...frontEdge(-t.hw, -t.hw, t.hw * 2, t.hw * 2, 0.22, z0 + 2))}
              className={`fill-none ${alarm && i === 0 ? "stroke-red-500" : t.edge}`}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {/* katman adı: sol yüzde perspektife oturur */}
            <g transform={`translate(${r1(o[0])} ${r1(o[1])}) matrix(1 .5 0 1 0 0)`}>
              <text x={r1(fw / 2)} y={TIER_H * 0.68} textAnchor="middle" fontSize="6.6" fontWeight="600" letterSpacing="1.1" fontFamily={MONO} className="fill-foreground/[0.7] dark:fill-foreground/[0.76]">
                {t.label}
              </text>
            </g>
            {i === TIERS.length - 1 && (
              <ellipse cx={top[0]} cy={top[1]} rx={ringE(0.48).rx} ry={ringE(0.48).ry} className={`fill-none ${alarm ? "stroke-red-500/[0.5]" : "stroke-[#FF7A2F]/[0.55]"}`} strokeWidth="1.3" />
            )}
          </g>
        );
      })}

      {/* piramidin tepesinde logo: seramik plaka, katmanların hemen üstünde */}
      <g transform={`translate(${top[0]} ${top[1] - LOGO_RISE})`}>
        <g data-split={TIERS.length}>
          <ellipse rx="54" ry="30" className={`fill-none ${alarm ? "stroke-red-500/[0.5]" : "stroke-[#FF7A2F]/[0.55]"}`} strokeWidth="1.3" />
          {st === "on" && (
            <ellipse rx="70" ry="38" className={`fx-pulse fill-none ${alarm ? "stroke-red-500" : "stroke-[#FF7A2F]"}`} strokeWidth="1.2" />
          )}
          <g className="fx-float">
            <LogoPlate alarm={alarm} logo={logo} />
            {live ? (
              <g transform="translate(58 -36)">
                <rect x="-24" y="-8" width="48" height="16" rx="8" className="fill-background stroke-emerald-500" />
                <circle cx="-13" r="2.6" className="fill-emerald-500 fx-blink" />
                <text x="4" y="2.6" textAnchor="middle" fontSize="7" letterSpacing="1.2" fontFamily={MONO} className="fill-emerald-600 dark:fill-emerald-400">
                  LIVE
                </text>
              </g>
            ) : (
              <Led st={st} x={34} y={-36} />
            )}
          </g>
          {alarm && (
            <g transform="translate(118 6)">
              <rect x="-44" y="-9" width="88" height="18" rx="9" className="fill-red-500" />
              <text y="3" textAnchor="middle" fontSize="7.4" letterSpacing="1" fontFamily={MONO} className="fill-white">
                1 ALERT · PROD
              </text>
            </g>
          )}
        </g>
      </g>
    </g>
  );
}

/* ------------------------------------------------------------------------- ofis */

const OFFICE = { gx: OFFICE_GX, gy: -2.7, w: 3.0, d: 3.0 } as const;
const FLOOR_H = 5;
const WALL_H = 58;
const WALL_T = 0.14;
const BARS = [14, 26, 18, 32] as const;

/** Sade insan figürü: yerel (0,0) ayak noktası. shirt: `text-*` sınıfı (gövde ve kollar currentColor). */
function Person({
  x,
  y,
  shirt,
  hair = "fill-foreground/[0.8] dark:fill-foreground/[0.76]",
  scale = 1,
  hat,
  vest,
  work,
  alert,
}: {
  x: number;
  y: number;
  shirt: string;
  hair?: string;
  scale?: number;
  hat?: boolean;
  vest?: boolean;
  work?: boolean;
  alert?: boolean;
}) {
  return (
    <g transform={`translate(${r1(x)} ${r1(y)}) scale(${scale})`} className={shirt}>
      <ellipse cy="1" rx="7.5" ry="2.6" className="fill-foreground/[0.12] dark:fill-[#363636]" />
      <rect x="-4.2" y="-10" width="3.6" height="10" rx="1.5" className="fill-foreground/[0.6] dark:fill-foreground/[0.76]" />
      <rect x="0.6" y="-10" width="3.6" height="10" rx="1.5" className="fill-foreground/[0.6] dark:fill-foreground/[0.76]" />
      {/* arka kol */}
      <path d="M-5 -18.5L-7.2 -9.5" className="fill-none stroke-current" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="-5.8" y="-21" width="11.6" height="13" rx="4.2" className="fill-current" />
      {vest && (
        <>
          <rect x="-5.8" y="-21" width="11.6" height="13" rx="4.2" className="fill-orange-500" />
          <path d="M-5.6 -15.5H5.6M-5.4 -11.5H5.4" className="stroke-white/80" strokeWidth="1.3" />
        </>
      )}
      {/* ön kol */}
      {work ? (
        <g transform="translate(5 -18.5)">
          <g className="fx-m fx-work">
            <path d="M0 0L1 9.5" className="fill-none stroke-current" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="1" cy="10.6" r="2" className="fill-amber-200" />
          </g>
        </g>
      ) : (
        <path d="M5 -18.5L7.6 -10.5" className="fill-none stroke-current" strokeWidth="3.2" strokeLinecap="round" />
      )}
      <circle cy="-25" r="4.2" className="fill-amber-200" />
      <path d="M-4.3 -25.4A4.3 4.3 0 0 1 4.3 -25.4Q0 -27.6 -4.3 -25.4Z" className={hair} />
      {hat && (
        <>
          <path d="M-5.6 -26.4A5.6 5.6 0 0 1 5.6 -26.4Z" className="fill-yellow-400 stroke-yellow-700/60" strokeWidth="0.8" />
          <rect x="-6.6" y="-26.6" width="13.2" height="1.7" rx="0.8" className="fill-yellow-500" />
        </>
      )}
      {alert && (
        <g className="fx-blink-fast" transform="translate(9 -33)">
          <circle r="5" className="fill-red-500" />
          <path d="M0 -2.4V0.6M0 2.4V2.6" className="stroke-white" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

function Chair({ x, y }: { x: number; y: number }) {
  return <rect x={r1(x - 9)} y={r1(y - 26)} width="18" height="20" rx="6" className="fill-foreground/[0.28] dark:fill-[#363636]" />;
}

function Desk({ gx, gy, w = 1.0, lit = true, mug }: { gx: number; gy: number; w?: number; lit?: boolean; mug?: boolean }) {
  const top = FLOOR_H + 14;
  const m = g(gx + w * 0.8, gy + 0.14, top);
  const kb = poly(g(gx + w * 0.22, gy + 0.3, top), g(gx + w * 0.72, gy + 0.3, top), g(gx + w * 0.72, gy + 0.43, top), g(gx + w * 0.22, gy + 0.43, top));
  const cup = g(gx + w * 0.86, gy + 0.36, top);
  return (
    <g>
      <Prism gx={gx} gy={gy} w={w} d={0.5} h={14} z0={FLOOR_H} />
      <polygon points={kb} className="fill-foreground/[0.18] dark:fill-[#363636]" />
      <rect x={r1(m[0] - 1)} y={r1(m[1] - 4)} width="2" height="4" className="fill-foreground/[0.4] dark:fill-foreground/[0.5]" />
      <rect x={r1(m[0] - 6.5)} y={r1(m[1] - 11)} width="13" height="9" rx="1.6" className="fill-background stroke-foreground/[0.5] dark:stroke-foreground/[0.55]" strokeWidth="1" />
      {lit && (
        <>
          <rect x={r1(m[0] - 4.5)} y={r1(m[1] - 9)} width="7" height="1.8" rx=".9" className="fill-[#FF7A2F]/80" />
          <rect x={r1(m[0] - 4.5)} y={r1(m[1] - 5.6)} width="9" height="1.5" rx=".7" className="fill-foreground/[0.25] dark:fill-[#363636]" />
        </>
      )}
      {mug && <circle cx={r1(cup[0])} cy={r1(cup[1] - 1)} r="1.9" className="fill-background stroke-foreground/[0.5] dark:stroke-foreground/[0.55]" strokeWidth="0.9" />}
    </g>
  );
}

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${r1(x)} ${r1(y)})`}>
      <ellipse cy="1" rx="7" ry="2.6" className="fill-foreground/[0.1] dark:fill-[#363636]" />
      <path d="M-4.5 0L-3.5 -8H3.5L4.5 0Z" className="fill-amber-600/80" />
      <path d="M0 -8C-9 -12 -8 -22 -2 -24C-3 -17 0 -14 0 -8ZM0 -8C9 -12 8 -22 2 -24C3 -17 0 -14 0 -8ZM0 -8C-1 -16 0 -26 0 -28C2 -22 2 -14 0 -8Z" className="fill-emerald-500/70" />
    </g>
  );
}

function Office({ n, alarm }: { n: number; alarm: boolean }) {
  const st = stOf(2, n);
  const { gx, gy, w, d } = OFFICE;
  const zt = FLOOR_H + WALL_H;
  const nw = g(gx, gy + WALL_T, zt); // kuzey duvar iç yüzü: sol-üst
  const ww = g(gx + WALL_T, gy + d, zt); // batı duvar iç yüzü: sol-üst (gy+d ucu)
  const corner = g(gx, gy, zt);
  const fw = w * A;
  const P = (u: number, v: number) => g(gx + u, gy + v, FLOOR_H);
  const pa = P(1.3, 0.92);
  const pb = P(1.3, 1.82);
  const pc = P(2.55, 1.25);
  const cooler = P(0.5, 1.25);
  const printer = g(gx + 0.28, gy + 2.2, FLOOR_H + 10);
  const tiles: string[] = [];
  for (let k = 1; k < 3; k++) {
    tiles.push(`M${r1(P(k, WALL_T)[0])} ${r1(P(k, WALL_T)[1])}L${r1(P(k, d)[0])} ${r1(P(k, d)[1])}`);
    tiles.push(`M${r1(P(WALL_T, k)[0])} ${r1(P(WALL_T, k)[1])}L${r1(P(w, k)[0])} ${r1(P(w, k)[1])}`);
  }
  return (
    <g className="fx-zone" data-st={st}>
      {/* zemin, fayans çizgileri, halı, duvar dipleri */}
      <Prism gx={gx} gy={gy} w={w} d={d} h={FLOOR_H} />
      <path d={tiles.join("")} className="fill-none stroke-foreground/[0.07] dark:stroke-foreground/[0.11]" strokeWidth="1" />
      <polygon points={poly(P(0.14, 0.14), P(w, 0.14), P(w, 0.55), P(0.14, 0.55))} className="fill-foreground/[0.05] dark:fill-[#202020]" />
      <polygon points={poly(P(0.14, 0.14), P(0.55, 0.14), P(0.55, d), P(0.14, d))} className="fill-foreground/[0.05] dark:fill-[#202020]" />
      <polygon points={poly(P(0.8, 0.7), P(2.9, 0.7), P(2.9, 2.85), P(0.8, 2.85))} className="fill-sky-500/[0.07] stroke-sky-500/[0.3]" strokeWidth="1" strokeDasharray="3 3" />

      {/* arka duvarlar (tavan yok) */}
      <Prism gx={gx} gy={gy} w={w} d={WALL_T} h={WALL_H} z0={FLOOR_H} />
      <Prism gx={gx} gy={gy} w={WALL_T} d={d} h={WALL_H} z0={FLOOR_H} />
      {/* kuzey duvar: izleme panosu + saat */}
      <g transform={`translate(${r1(nw[0])} ${r1(nw[1])}) matrix(1 .5 0 1 0 0)`}>
        <rect x="8" y="7" width="86" height="42" rx="4" className={`fill-background ${alarm ? "stroke-red-500" : "stroke-foreground/[0.45] dark:stroke-foreground/[0.46]"}`} strokeWidth="1.1" />
        <rect x="13" y="11" width="26" height="3" rx="1.5" className="fill-foreground/[0.3] dark:fill-[#363636]" />
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={80 + i * 4.5 - 4.5} cy="12.5" r="1.4" className={i === 0 ? "fill-emerald-500" : "fill-foreground/[0.25] dark:fill-[#363636]"} />
        ))}
        {alarm ? (
          <g className="fx-blink-fast">
            <path d="M51 19L63 42H39Z" className="fill-red-500" strokeLinejoin="round" />
            <path d="M51 27V34" className="stroke-white" strokeWidth="2" strokeLinecap="round" />
            <circle cx="51" cy="38" r="1.1" className="fill-white" />
          </g>
        ) : (
          <>
            <path d="M13 41L22 34L30 37L39 27L46 30" className="fill-none stroke-[#FF7A2F]" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M13 44H46" className="stroke-foreground/[0.2] dark:stroke-foreground/[0.36]" strokeWidth="1" />
            {BARS.map((bh, i) => (
              <rect
                key={i}
                x={54 + i * 9}
                y={44 - bh}
                width="6"
                height={bh}
                rx="1.4"
                className={`${i % 2 ? "fill-foreground/[0.45] dark:fill-foreground/[0.62]" : "fill-[#FF7A2F]"} ${st === "on" ? "fx-bar" : ""}`}
                style={{ animationDelay: `${i * 0.3}s` }}
              />
            ))}
          </>
        )}
        <circle cx={fw - 14} cy="17" r="7.5" className="fill-background stroke-foreground/[0.45] dark:stroke-foreground/[0.46]" />
        <path d={`M${fw - 14} 17V12M${fw - 14} 17L${fw - 10} 19`} className="fill-none stroke-foreground/[0.7] dark:stroke-foreground/[0.55]" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      {/* batı duvar: pencere (jaluzi) + beyaz tahta (akış şeması) */}
      <g transform={`translate(${r1(ww[0])} ${r1(ww[1])}) matrix(1 -.5 0 1 0 0)`}>
        <rect x="9" y="9" width="34" height="34" rx="3" className="fill-sky-500/[0.12] stroke-foreground/[0.35] dark:stroke-foreground/[0.46]" />
        <path d="M26 9V43M9 26H43" className="stroke-foreground/[0.25] dark:stroke-foreground/[0.36]" strokeWidth="1" />
        <path d="M12 14H23M12 19H23" className="stroke-background/80" strokeWidth="1.2" />
        <rect x="6" y="43" width="40" height="3" rx="1.2" className="fill-foreground/[0.3] dark:fill-[#363636]" />
        <rect x="52" y="9" width="62" height="38" rx="3" className="fill-background stroke-foreground/[0.4] dark:stroke-foreground/[0.46]" />
        <rect x="57" y="14" width="12" height="8" rx="1.5" className="fill-[#FF7A2F]/70" />
        <rect x="78" y="14" width="12" height="8" rx="1.5" className="fill-sky-500/60" />
        <rect x="97" y="14" width="12" height="8" rx="1.5" className="fill-emerald-500/60" />
        <path d="M69 18H78M90 18H97M63 22V32H84V36M103 22V32H84" className="fill-none stroke-foreground/[0.4] dark:stroke-foreground/[0.46]" strokeWidth="1" strokeLinejoin="round" />
        <rect x="76" y="36" width="16" height="6" rx="1.5" className="fill-foreground/[0.15] dark:fill-[#363636]" />
        <path d="M54 46H112" className="stroke-foreground/[0.3] dark:stroke-foreground/[0.36]" strokeWidth="1.2" />
      </g>

      {/* içerik: arkadan öne */}
      <Plant x={P(0.45, 0.5)[0]} y={P(0.45, 0.5)[1]} />
      <Prism gx={gx + 0.3} gy={gy + 1.1} w={0.34} d={0.34} h={20} z0={FLOOR_H} />
      <ellipse cx={r1(cooler[0] + 1)} cy={r1(cooler[1] - 26)} rx="5" ry="2.6" className="fill-sky-500/50" />
      <path d={`M${r1(cooler[0] - 4)} ${r1(cooler[1] - 26)}V${r1(cooler[1] - 32)}A4 3 0 0 1 ${r1(cooler[0] + 6)} ${r1(cooler[1] - 32)}V${r1(cooler[1] - 26)}`} className="fill-sky-500/[0.25] stroke-sky-500/70" strokeWidth="0.9" />
      <Chair x={pa[0]} y={pa[1]} />
      <Person x={pa[0]} y={pa[1] - 1} scale={1.4} shirt="text-[#FF7A2F]" hair="fill-foreground/[0.8] dark:fill-foreground/[0.76]" />
      <Desk gx={gx + 1.0} gy={gy + 1.0} mug />
      <Prism gx={gx + 0.2} gy={gy + 2.2} w={0.55} d={0.45} h={10} z0={FLOOR_H} />
      <polygon points={poly(g(gx + 0.28, gy + 2.28, FLOOR_H + 10), g(gx + 0.62, gy + 2.28, FLOOR_H + 10), g(gx + 0.62, gy + 2.5, FLOOR_H + 10), g(gx + 0.28, gy + 2.5, FLOOR_H + 10))} className="fill-background stroke-foreground/[0.35] dark:stroke-foreground/[0.46]" strokeWidth="0.8" />
      <rect x={r1(printer[0] - 3)} y={r1(printer[1] - 8)} width="9" height="4" rx="1" className="fill-foreground/[0.18] dark:fill-[#363636]" />
      <Plant x={P(2.8, 0.5)[0]} y={P(2.8, 0.5)[1]} />
      <Chair x={pb[0]} y={pb[1]} />
      <Person x={pb[0]} y={pb[1] - 1} scale={1.4} shirt="text-foreground/[0.4]" hair="fill-amber-700" alert={alarm} />
      <Desk gx={gx + 1.0} gy={gy + 1.95} />
      <Person x={pc[0]} y={pc[1]} scale={1.4} shirt="text-sky-500" hair="fill-foreground/[0.8] dark:fill-foreground/[0.76]" />
      <Desk gx={gx + 2.1} gy={gy + 2.2} w={0.8} lit={!alarm} mug />

      {/* ön kenarlarda alçak duvar */}
      <Prism gx={gx} gy={gy + d - WALL_T} w={w} d={WALL_T} h={9} z0={FLOOR_H} />
      <Prism gx={gx + w - WALL_T} gy={gy} w={WALL_T} d={d - WALL_T} h={9} z0={FLOOR_H} />

      {/* diğer bölgelerle aynı dilde yüzen rozet */}
      <g transform={`translate(${r1(corner[0])} ${r1(corner[1] - 30)})`}>
        <g className="fx-float" style={{ animationDelay: "0.8s" }}>
          <circle r="14" className="fill-background stroke-foreground/[0.35] dark:stroke-foreground/[0.46]" />
          <rect x="-8" y="-7" width="16" height="11" rx="1.8" className="fill-none stroke-foreground/[0.8] dark:stroke-foreground/[0.55]" strokeWidth="1.3" />
          <path d="M-4.5 2V-1M0 2V-4M4.5 2V-2.5M-3 6.5H3" className="fill-none stroke-foreground/[0.8] dark:stroke-foreground/[0.55]" strokeWidth="1.3" strokeLinecap="round" />
          <Led st={st} x={11} y={-11} />
        </g>
      </g>
      <text x={r1(g(gx + w, gy + d, 0)[0] - 30)} y={r1(g(gx + w, gy + d, 0)[1] + 22)} textAnchor="middle" fontSize="8" letterSpacing="1.4" fontFamily={MONO} className="fill-foreground/[0.5] dark:fill-foreground/[0.62]">
        OFFICE
      </text>
    </g>
  );
}

/* ------------------------------------------------------------- hat: bant ve makineler */

function Belt({ n }: { n: number }) {
  const st = stOf(3, n);
  const y0 = BELT_GY - BELT_W / 2;
  const zt = BELT_H;
  // bant üst yüzeyi boyunca iki çizgi (hareket eden)
  const a0 = g(BELT_GX0, y0 + BELT_W * 0.33, zt);
  const a1 = g(BELT_GX1, y0 + BELT_W * 0.33, zt);
  const b0 = g(BELT_GX0, y0 + BELT_W * 0.67, zt);
  const b1 = g(BELT_GX1, y0 + BELT_W * 0.67, zt);
  const legs: ReactNode[] = [];
  for (let k = BELT_GX0 + 0.5; k <= BELT_GX1; k += 2.2) {
    const p = g(k, y0 + BELT_W - 0.15, 0);
    legs.push(<line key={k} x1={p[0]} y1={p[1]} x2={p[0]} y2={p[1] - BELT_H + 2} />);
  }
  return (
    <g>
      <g className="stroke-foreground/[0.3] dark:stroke-foreground/[0.36]" strokeWidth="2.2" strokeLinecap="round">
        {legs}
      </g>
      <Prism gx={BELT_GX0} gy={y0} w={BELT_GX1 - BELT_GX0} d={BELT_W} h={BELT_H} />
      <g className={`fill-none stroke-foreground/[0.3] dark:stroke-foreground/[0.36] fx-m ${st !== "off" ? "fx-belt" : ""}`} strokeWidth="1.3">
        <line x1={a0[0]} y1={a0[1]} x2={a1[0]} y2={a1[1]} />
        <line x1={b0[0]} y1={b0[1]} x2={b1[0]} y2={b1[1]} />
      </g>
    </g>
  );
}

const POST = 0.28;
const GATE_GY0 = BELT_GY - BELT_W / 2 - 0.35;
const GATE_GY1 = BELT_GY + BELT_W / 2 + 0.07;

/** Kapı: arka direk (koltuktan önce), ön direk + kiriş (koltuktan sonra). */
function GateBack({ gx, alert }: { gx: number; alert?: boolean }) {
  return <Prism gx={gx} gy={GATE_GY0} w={POST} d={POST} h={GATE_H - 16} z0={0} side={alert ? "fill-red-500/[0.18]" : undefined} />;
}
function GateFront({ gx, alert }: { gx: number; alert?: boolean }) {
  return (
    <g>
      <Prism gx={gx} gy={GATE_GY1} w={POST} d={POST} h={GATE_H - 16} z0={0} side={alert ? "fill-red-500/[0.18]" : undefined} />
      <Prism gx={gx} gy={GATE_GY0} w={POST} d={GATE_GY1 + POST - GATE_GY0} h={16} z0={GATE_H - 16} side={alert ? "fill-red-500/[0.18]" : undefined} />
    </g>
  );
}

function Machines({ n, alarm }: { n: number; alarm: boolean }) {
  const st = stOf(3, n);
  const beam = (gx: number) => g(gx + POST / 2, BELT_GY, GATE_H - 16);
  const m1 = beam(STATIONS[0]);
  const m2 = beam(STATIONS[1]);
  const m3 = beam(STATIONS[2]);
  // tarama ışığı: bandı kesen ince dikey bir levha; koltuğun üstünden geçerken bant yönünde süpürür
  const sx0 = STATIONS[2] - 0.5;
  const sx1 = STATIONS[2] + POST + 0.5;
  const sy0 = GATE_GY0 + 0.1;
  const sy1 = GATE_GY1;
  const zTop = GATE_H - 30;
  const zBot = BELT_H + 1;
  const scan = {
    q0: g(sx0, sy0, zBot),
    q1: g(sx0, sy1, zBot),
    q2: g(sx0, sy1, zTop),
    q3: g(sx0, sy0, zTop),
    a0: g(sx0, sy1, zBot),
    b0: g(sx1, sy1, zBot),
    a1: g(sx0, sy0, zBot),
    b1: g(sx1, sy0, zBot),
    dx: (sx1 - sx0) * A,
  };
  return (
    <g className="fx-zone" data-st={st}>
      {/* 01 endüstriyel robot kol (sarı) */}
      <g transform={`translate(${r1(m1[0])} ${r1(m1[1] + 5)}) scale(1.12)`}>
        <rect x="-14" y="-9" width="28" height="4" rx="1.5" className="fill-foreground/[0.7] dark:fill-foreground/[0.76]" />
        <path d="M-9.5 -5H9.5L7.5 7H-7.5Z" className="fill-yellow-400 stroke-yellow-700/60" strokeWidth="1" strokeLinejoin="round" />
        <path d="M-8.5 0H8.5" className="stroke-foreground/[0.55] dark:stroke-foreground/[0.55]" strokeWidth="1.2" />
        <g className="fx-m fx-arm1">
          <path d="M-5.5 4L-4.2 30H4.2L5.5 4Z" className="fill-yellow-400 stroke-yellow-700/70" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M-4.6 13H4.6M-4.4 20H4.4" className="stroke-foreground/[0.4] dark:stroke-foreground/[0.46]" strokeWidth="1.2" />
          <circle r="7.8" className="fill-yellow-400 stroke-yellow-700/70" strokeWidth="1.2" />
          <circle r="3.1" className="fill-foreground/[0.8] dark:fill-foreground/[0.76]" />
          <g transform="translate(0 32)">
            <g className="fx-m fx-arm2">
              <path d="M-3.8 3L-2.9 25H2.9L3.8 3Z" className="fill-yellow-400 stroke-yellow-700/70" strokeWidth="1.1" strokeLinejoin="round" />
              <path d="M-3.4 12H3.4" className="stroke-foreground/[0.4] dark:stroke-foreground/[0.46]" strokeWidth="1.2" />
              <rect x="-4.4" y="23" width="8.8" height="6" rx="2" className="fill-foreground/[0.8] dark:fill-foreground/[0.76]" />
              <path d="M-1.4 29V36L0 39.5L1.4 36V29Z" className="fill-foreground/[0.9] dark:fill-foreground/[0.76]" />
              <g transform="translate(0 40)">
                <g className="fx-m fx-weld" style={{ opacity: 0 }}>
                  <circle r="4.5" className="fill-amber-300/60" />
                  <g className="fx-m fx-spark">
                    <path d="M0 0L-6 5M0 0L6 5M0 0L0 9M0 0L-9 -1M0 0L9 -1" className="fill-none stroke-[#FF7A2F]" strokeWidth="1.1" strokeLinecap="round" />
                  </g>
                </g>
              </g>
            </g>
            <circle r="6.2" className="fill-yellow-400 stroke-yellow-700/70" strokeWidth="1.2" />
            <circle r="2.4" className="fill-foreground/[0.8] dark:fill-foreground/[0.76]" />
          </g>
        </g>
      </g>

      {/* 02 döşeme presi */}
      <g transform={`translate(${r1(m2[0])} ${r1(m2[1] + 4)})`}>
        <g className="fx-m fx-press">
          <rect x="-2.5" y="0" width="5" height="28" className="fill-foreground/[0.4] dark:fill-foreground/[0.5]" />
          <polygon points="-22,31 0,42 22,31 0,20" className="fill-foreground/[0.55] dark:fill-foreground/[0.62] stroke-foreground/[0.4] dark:stroke-foreground/[0.46]" strokeLinejoin="round" />
        </g>
      </g>
      {alarm && (
        <g transform={`translate(${r1(m2[0] + 34)} ${r1(m2[1] + 40)})`} className="fx-blink-fast">
          <circle r="9" className="fill-red-500" />
          <path d="M0 -4.4V1.6" className="stroke-white" strokeWidth="1.9" strokeLinecap="round" />
          <circle cy="4.8" r="1" className="fill-white" />
        </g>
      )}

      {/* 03 QC: bant boyunca süpüren ince, dikey tarama ışığı */}
      <g className="fill-none stroke-emerald-500/[0.35]" strokeWidth="1" strokeDasharray="3 3">
        <path d={`M${r1(scan.a0[0])} ${r1(scan.a0[1])}L${r1(scan.b0[0])} ${r1(scan.b0[1])}M${r1(scan.a1[0])} ${r1(scan.a1[1])}L${r1(scan.b1[0])} ${r1(scan.b1[1])}`} />
      </g>
      <g className="fx-m fx-scan" style={{ "--sx": `${scan.dx}px`, "--sy": `${scan.dx / 2}px` } as Record<string, string>}>
        {[3, 2, 1].map((k) => (
          <polygon key={k} points={poly(scan.q0, scan.q1, scan.q2, scan.q3)} transform={`translate(${-k * 5} ${-k * 2.5})`} className="fill-emerald-500" opacity={0.05 + (3 - k) * 0.03} />
        ))}
        <polygon points={poly(scan.q0, scan.q1, scan.q2, scan.q3)} className="fill-emerald-500/[0.16]" />
        {[0.25, 0.5, 0.75].map((f) => (
          <path key={f} d={`M${r1(scan.q0[0] + (scan.q3[0] - scan.q0[0]) * f)} ${r1(scan.q0[1] + (scan.q3[1] - scan.q0[1]) * f)}L${r1(scan.q1[0] + (scan.q2[0] - scan.q1[0]) * f)} ${r1(scan.q1[1] + (scan.q2[1] - scan.q1[1]) * f)}`} className="stroke-emerald-500/[0.35]" strokeWidth="0.8" strokeDasharray="2 3" />
        ))}
        <path d={`M${r1(scan.q0[0])} ${r1(scan.q0[1])}L${r1(scan.q1[0])} ${r1(scan.q1[1])}`} className="stroke-emerald-400" strokeWidth="2.4" strokeLinecap="round" />
        <path d={`M${r1(scan.q3[0])} ${r1(scan.q3[1])}L${r1(scan.q2[0])} ${r1(scan.q2[1])}`} className="stroke-emerald-400/70" strokeWidth="1.2" strokeLinecap="round" />
        <path d={`M${r1(scan.q1[0])} ${r1(scan.q1[1])}L${r1(scan.q2[0])} ${r1(scan.q2[1])}`} className="stroke-emerald-300" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g transform={`translate(${r1(m3[0])} ${r1(m3[1] + 5)})`}>
        <circle r="4" className="fill-background stroke-foreground/[0.5] dark:stroke-foreground/[0.55]" />
      </g>

      {STATIONS.map((gx, i) => {
        const p = g(gx + POST / 2, GATE_GY1 + 0.6, 0);
        return (
          <text key={gx} x={r1(p[0])} y={r1(p[1] + 14)} textAnchor="middle" fontSize="10.2" letterSpacing="1.6" fontFamily={MONO} className="fill-foreground/[0.5] dark:fill-foreground/[0.62]">
            {STATION_NAMES[i]}
          </text>
        );
      })}

      {/* hat başında çalışan operatör + parça kasası */}
      {(() => {
        const op = g(BELT_GX0 + 1.7, GATE_GY1 + 1.0, 0);
        return (
          <>
            <Prism gx={BELT_GX0 + 2.4} gy={GATE_GY1 + 0.2} w={0.8} d={0.6} h={10} z0={0} />
            <Person x={op[0]} y={op[1]} scale={2.1} shirt="text-sky-600" hat vest work alert={alarm} />
          </>
        );
      })()}
    </g>
  );
}

/** Hattın operatör (andon) ekranı: ikinci kapıdan sarkar. Normalde OEE, alarmda kırmızı uyarı. */
function Andon({ n, alarm, at }: { n: number; alarm: boolean; at: string }) {
  const st = stOf(3, n);
  const running = st === "on";
  const p = gl(STATIONS[1] + POST / 2, BELT_GY, GATE_H + 2);
  const wCard = 176;
  return (
    <g className="fx-zone" data-st={st} data-andon={alarm ? "alarm" : running ? "ok" : "idle"} transform={`translate(${r1(p[0])} ${r1(p[1])})`}>
      <path d={`M-30 0V-18M30 0V-18`} className="stroke-foreground/[0.35] dark:stroke-foreground/[0.46]" strokeWidth="1.2" />
      <rect x={-wCard / 2} y="-62" width={wCard} height="44" rx="9" className={alarm ? "fill-background stroke-red-500" : "fill-background stroke-foreground/[0.4] dark:stroke-foreground/[0.46]"} strokeWidth={alarm ? 1.6 : 1.1} />
      {alarm && <rect x={-wCard / 2} y="-62" width={wCard} height="44" rx="9" className="fill-red-500/[0.1]" />}
      {alarm ? (
        <>
          <g transform="translate(-68 -40)" className="fx-blink-fast">
            <path d="M0 -9L10 8H-10Z" className="fill-red-500" strokeLinejoin="round" />
            <path d="M0 -3V3" className="stroke-white" strokeWidth="1.8" strokeLinecap="round" />
            <circle cy="5.4" r=".9" className="fill-white" />
          </g>
          <text x="-52" y="-47" fontSize="6.4" letterSpacing="1.4" fontFamily={MONO} className="fill-red-600 dark:fill-red-400">
            ALARM · LINE 01
          </text>
          <text x="-52" y="-35" fontSize="8.2" fontWeight="600" fontFamily={MONO} className="fill-foreground/[0.9] dark:fill-foreground/[0.76]">
            {ALARM_STATION}
          </text>
          <text x="-52" y="-24" fontSize="6.4" letterSpacing="1" fontFamily={MONO} className="fill-foreground/[0.6] dark:fill-foreground/[0.76]">
            {at} · BELT HALTED
          </text>
        </>
      ) : (
        <>
          <circle cx="-68" cy="-40" r="4.4" className={running ? "fill-emerald-500" : "fill-[#FF7A2F] fx-blink"} />
          <text x="-56" y="-47" fontSize="6.4" letterSpacing="1.4" fontFamily={MONO} className="fill-foreground/[0.5] dark:fill-foreground/[0.62]">
            LINE 01 · ANDON
          </text>
          <text x="-56" y="-35" fontSize="9" fontWeight="600" fontFamily={MONO} className="fill-foreground/[0.88] dark:fill-foreground/[0.76]">
            {running ? "RUNNING" : st === "next" ? "STARTING…" : "OFFLINE"}
          </text>
          <text x="-56" y="-24" fontSize="6.4" letterSpacing="1" fontFamily={MONO} className="fill-foreground/[0.55] dark:fill-foreground/[0.62]">
            {running ? "OEE 87.4% · 41 seats/h" : "—"}
          </text>
        </>
      )}
    </g>
  );
}

/* ------------------------------------------------------- alarm butonu (perspektifte UI butonu) */

const BTN = { gx: 8.6, gy: BELT_GY - BELT_W / 2 + LS * BELT_W + 0.9, w: 92, h: 36, depth: 6 } as const;

function AlarmControl({ alarm, hinted, onToggle }: { alarm: boolean; hinted: boolean; onToggle: () => void }) {
  const o = g(BTN.gx, BTN.gy, 0);
  const { w, h, depth } = BTN;
  const press = alarm ? depth - 2 : 0;
  const plane = "matrix(1 .5 -1 .5 0 0)"; // zemin düzlemi: yerel x -> gx, yerel y -> gy
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={alarm}
      aria-label={alarm ? "Reset line alarm" : "Raise line alarm"}
      data-fx="alarm-btn"
      className="fx-btn"
      transform={`translate(${r1(o[0])} ${r1(o[1])})`}
      onClick={onToggle}
      onKeyDown={(e: { key: string; preventDefault(): void }) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      {/* gölge */}
      <g transform={`translate(0 ${depth + 3}) ${plane}`}>
        <rect x="2" y="2" width={w} height={h} rx="9" className="fill-foreground/[0.1] dark:fill-[#363636]" />
      </g>
      {/* kalınlık: üst yüzün aşağı doğru kopyaları */}
      {Array.from({ length: depth - press }, (_, k) => (
        <g key={k} transform={`translate(0 ${press + k + 1}) ${plane}`}>
          <rect width={w} height={h} rx="9" className={alarm ? "fill-red-800" : "fill-red-700"} />
        </g>
      ))}
      {/* odak halkası */}
      <g transform={`translate(0 ${press}) ${plane}`}>
        <rect x="-4" y="-4" width={w + 8} height={h + 8} rx="12" className="fx-focus fill-none stroke-sky-500" strokeWidth="1.6" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        {hinted && !alarm && <rect width={w} height={h} rx="9" className="fx-ping fill-none stroke-red-500" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        {/* üst yüz */}
        <rect width={w} height={h} rx="9" className={`${alarm ? "fill-red-600" : "fill-red-500"} stroke-red-700/70`} strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <rect x="3" y="3" width={w - 6} height={h * 0.42} rx="6" className="fill-white/[0.16]" />
        {/* simge + metin: düzlemle birlikte eğilir */}
        <g transform={`translate(15 ${h / 2})`} className="fill-none stroke-white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {alarm ? <path d="M-5 0A5 5 0 1 0 -2.5 -4.4M-6.5 -5.5V-1.5H-2.5" /> : <path d="M0 -7L7 5H-7ZM0 -2.5V1.2M0 3.4V3.5" />}
        </g>
        <text x={w / 2 + 8} y={h / 2 + 3.4} textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="1.6" fontFamily={MONO} className="fill-white">
          {alarm ? "RESET" : "ALARM"}
        </text>
      </g>
      {/* büyük, görünmez tıklama alanı */}
      <g transform={plane}>
        <rect x="-6" y="-6" width={w + 12} height={h + 12} className="fill-transparent" />
      </g>
    </g>
  );
}

/* ------------------------------------------------------------ dinamik katman (rAF) */

const TRIM = ["fill-amber-600", "fill-foreground/[0.8] dark:fill-foreground/[0.76]"] as const;

/** Koltuk yan profili (px; x = bant yönü, y = yukarı). Yuvarlatılmış sırt, bolster ve minder. */
const SEAT_BODY =
  "M4 8H38Q46 8 46 14Q46 20 38 20C30 20 24 21 19 23C17 35 16 47 14 57Q13.5 65 7 65Q0 65 0.5 57C1 43 2.5 27 4 8Z";
const SEAT_HEAD = "M2 68Q2 62 7.5 62Q13 62 13 68V76Q13 82 7.5 82Q2 82 2 76Z";
const SEAT_W = 0.84; // koltuk genişliği (gy)
const SLICES = 9;

/** Yan profili gy yönünde dilimleyip kalınlık verir; ön dilim açık renk + dikiş. */
function Extruded({ d, gy0, width, z, fill, stitch }: { d: string; gy0: number; width: number; z: number; fill: string; stitch?: string[] }) {
  const base = g(0, gy0, z);
  const at = (t: number) => `translate(${r1(base[0] - A * t)} ${r1(base[1] + (A * t) / 2)}) matrix(1 .5 0 -1 0 0)`;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {Array.from({ length: SLICES }, (_, k) => (
        <path key={k} d={d} transform={at((k / SLICES) * width)} className={`${fill} ${k === 0 ? "stroke-foreground/[0.45] dark:stroke-foreground/[0.46]" : ""}`} strokeWidth="1" />
      ))}
      <g transform={at(width)}>
        <path d={d} className={`${fill} stroke-foreground/[0.55] dark:stroke-foreground/[0.55]`} strokeWidth="1.1" />
        <path d={d} className="fill-white/[0.16]" />
        {stitch?.map((sd, k) => (
          <path key={k} d={sd} className="fill-none stroke-background/60" strokeWidth="0.9" strokeDasharray="2 2" />
        ))}
      </g>
    </g>
  );
}

function SeatArt({ i }: { i: number }) {
  const gy0 = BELT_GY - SEAT_W / 2;
  const trim = TRIM[i % 2];
  const z = BELT_H;
  const ok = g(0.3, BELT_GY, z + 112);
  const wire = (d: string, t: number) => (
    <path d={d} transform={`translate(${r1(g(0, gy0, z + 0)[0] - A * t)} ${r1(g(0, gy0, z)[1] + (A * t) / 2)}) matrix(1 .5 0 -1 0 0)`} className="fill-none stroke-foreground/[0.5] dark:stroke-foreground/[0.55]" strokeWidth="1.2" strokeLinejoin="round" />
  );
  return (
    <>
      {/* ray (her zaman) */}
      <Prism gx={0.1} gy={gy0 + 0.08} w={1.0} d={0.1} h={8} z0={z} side="fill-foreground/[0.2] dark:fill-[#363636]" top="fill-foreground/[0.25] dark:fill-[#363636]" />
      <Prism gx={0.1} gy={gy0 + SEAT_W - 0.18} w={1.0} d={0.1} h={8} z0={z} side="fill-foreground/[0.2] dark:fill-[#363636]" top="fill-foreground/[0.25] dark:fill-[#363636]" />
      {/* 1: iskelet */}
      <g data-l="1" className="fx-fade" style={{ opacity: 0 }}>
        {wire(SEAT_BODY, 0)}
        {wire(SEAT_BODY, SEAT_W)}
        {wire(SEAT_HEAD, 0.18)}
        {wire(SEAT_HEAD, SEAT_W - 0.18)}
      </g>
      {/* 2: döşeme */}
      <g data-l="2" className="fx-fade" style={{ opacity: 0 }}>
        <Extruded d={SEAT_BODY} gy0={gy0} width={SEAT_W} z={z} fill={trim} stitch={["M8 14H40", "M8 26C8.5 38 9.5 48 10.5 58"]} />
        <Extruded d={SEAT_HEAD} gy0={gy0 + 0.18} width={SEAT_W - 0.36} z={z} fill={trim} />
      </g>
      {/* 3: QC onayı */}
      <g data-l="3" className="fx-fade" style={{ opacity: 0 }}>
        <circle cx={ok[0]} cy={ok[1]} r="8" className="fill-emerald-500" />
        <path d={`M${ok[0] - 3.6} ${ok[1]}L${ok[0] - 1} ${ok[1] + 2.8}L${ok[0] + 4} ${ok[1] - 3}`} className="fill-none stroke-white" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </>
  );
}

const seatShift = (s: number): string => `translate(${r1(s * A)} ${r1((s * A) / 2)})`;

/** Koltuklar: konumlarını rAF yazar; React yalnızca ilk işaretlemeyi kurar. */
const Seats = memo(function Seats() {
  return (
    <g className="fx-seats">
      {Array.from({ length: SEAT_COUNT }, (_, i) => (
        <g key={i} data-seat={i} transform={seatShift(i * SEAT_GAP + SEAT_S0)}>
          <SeatArt i={i} />
        </g>
      ))}
    </g>
  );
});

const packetCount = (t: TraceDef): number => t.n;

/** Kaynak şeritleri kendi katman rengini taşır; diğer akışlar her turda rastgele katman rengi alır. */
const colorOf = (trace: number, j: number): number => (trace < SOURCES.length ? SOURCES[trace].ci : (trace * 3 + j * 2) % PK_FILL.length);
const ORBIT_SIZE = [7, 5.5, 6.5] as const;

const ORBITS = [
  { rr: RING_R[0], speed: 0.35, phase: 0.2 },
  { rr: RING_R[0], speed: 0.35, phase: 3.4 },
  { rr: RING_R[1], speed: -0.2, phase: 1.6 },
] as const;

/** Veri paketleri: şeritlerin hemen üstünde, ama kutuların, logonun ve andon ekranının altında kalır. */
const Flow = memo(function Flow() {
  return (
    <g style={{ pointerEvents: "none" }}>
      <g style={{ visibility: "hidden" }}>
        {TRACES.map((t, i) => (
          <path key={i} data-tp={i} d={t.d} className="fill-none" />
        ))}
      </g>
      {TRACES.map((t, i) =>
        Array.from({ length: packetCount(t) }, (_, j) => (
          <g key={`${i}-${j}`} data-pk={i} transform="translate(-60 -60)" style={{ opacity: 0 }}>
            <circle r="6" className={PK_RING[colorOf(i, j)]} />
            <circle r="2.6" className={PK_FILL[colorOf(i, j)]} />
          </g>
        ))
      )}
      {TRACES.map((t, i) =>
        t.alarm
          ? [0, 1].map((j) => (
            <g key={`al-${i}-${j}`} data-pk={i} data-al="1" transform="translate(-60 -60)" style={{ opacity: 0 }}>
              <circle r="7" className="fill-red-500 opacity-30" />
              <circle r="3.1" className="fill-red-500" />
            </g>
          ))
          : null
      )}
      {/* halkalarda dönen veri noktaları */}
      {ORBITS.map((o, i) => (
        <g key={i} data-orb={i} transform="translate(-60 -60)" style={{ opacity: 0 }}>
          <Crystal size={ORBIT_SIZE[i]} />
        </g>
      ))}

    </g>
  );
});

const Overlay = memo(function Overlay() {
  return (
    <g style={{ pointerEvents: "none" }}>
      {/* sevk sayacı: bandın ucunda */}
      {(() => {
        const p = gl(BELT_GX1 + 0.6, BELT_GY - BELT_W / 2 - 0.2, 0);
        return (
          <g transform={`translate(${r1(p[0])} ${r1(p[1])})`}>
            <text y="-8" textAnchor="middle" fontSize="6" letterSpacing="1.2" fontFamily={MONO} className="fill-foreground/[0.4] dark:fill-foreground/[0.5]">
              SHIPPED
            </text>
            <text data-fx="count" y="6" textAnchor="middle" fontSize="11" fontWeight="600" fontFamily={MONO} className="fill-foreground/[0.65] dark:fill-foreground/[0.76]">
              0128
            </text>
          </g>
        );
      })()}

      {/* bölge çerçevesi (inspector) */}
      <g data-fx="zone" className="fx-fade" style={{ opacity: 0 }}>
        <rect data-z="box" width="0" height="0" rx="14" className="fill-sky-500/[0.05] stroke-sky-500" strokeDasharray="5 3" />
        <g data-z="tag">
          <rect data-z="bg" width="80" height="14" rx="4" className="fill-sky-500" />
          <text data-z="text" x="6" y="9.6" fontSize="7.4" fontFamily={MONO} className="fill-white" />
        </g>
      </g>

      {/* koltuk etiketi */}
      <g data-fx="seat" className="fx-fade" style={{ opacity: 0 }}>
        <rect data-s="bg" x="-50" y="-7" width="100" height="14" rx="4" className="fill-foreground/[0.88] dark:fill-foreground/[0.76]" />
        <text data-s="text" y="2.7" textAnchor="middle" fontSize="7.2" fontFamily={MONO} className="fill-background" />
      </g>

      {/* imleç: tarayıcı halkası */}
      <g data-fx="ret" className="fx-fade" style={{ opacity: 0 }} transform="translate(-50 -50)">
        <circle r="11" className="fill-none stroke-[#FF7A2F]" strokeWidth="1.3" strokeDasharray="4 3" />
        <path d="M-16 0H-8M8 0H16M0 -16V-8M0 8V16" className="stroke-[#FF7A2F]" strokeWidth="1.3" strokeLinecap="round" />
      </g>
    </g>
  );
});

/* ----------------------------------------------------------------- ana bileşen */

const Back = memo(function Back({ n, alarm, mid }: { n: number; alarm: boolean; mid: string }) {
  return (
    <g>
      <Ground mid={mid} />
      <CoreShadow />
      <Rings n={n} alarm={alarm} />
      {TRACES.map((t, i) => {
        const s = traceSt(t, n);
        return (
          <path
            key={i}
            d={t.d}
            className={
              s === "on"
                ? `fx-trace fill-none ${alarm && t.alarm ? "stroke-red-500/[0.6]" : "stroke-foreground/[0.28] dark:stroke-foreground/[0.36]"}`
                : s === "next"
                  ? "fx-trace fx-march fill-none stroke-[#FF7A2F]"
                  : "fx-trace fill-none stroke-foreground/[0.12] dark:stroke-foreground/[0.26]"
            }
            strokeWidth="2"
            strokeDasharray={s === "on" ? undefined : s === "next" ? "5 4" : "2 5"}
            strokeLinecap="round"
          />
        );
      })}
      <Flow />
      <Sources n={n} />
      <Office n={n} alarm={alarm} />
    </g>
  );
});

/** Çekirdek, bandın arkasında değil önünde olsun diye ayrı çizilir (derinlik sırası). */
const CoreLayer = memo(function CoreLayer({ n, alarm, logo }: { n: number; alarm: boolean; logo?: ReactNode }) {
  return (
    <g transform={`translate(0 ${-CORE_UP})`}>
      <Core n={n} alarm={alarm} logo={logo} />
    </g>
  );
});

const LineBack = memo(function LineBack({ n, alarm }: { n: number; alarm: boolean }) {
  const st = stOf(3, n);
  return (
    <g className="fx-zone" data-st={st}>
      <g transform={LT}>
        <Belt n={n} />
        {STATIONS.map((gx, i) => (
          <GateBack key={gx} gx={gx} alert={alarm && i === 1} />
        ))}
      </g>
    </g>
  );
});

const LineFront = memo(function LineFront({ n, alarm, at }: { n: number; alarm: boolean; at: string }) {
  const st = stOf(3, n);
  return (
    <g>
      <g transform={LT}>
        <g className="fx-zone" data-st={st}>
          {STATIONS.map((gx, i) => (
            <GateFront key={gx} gx={gx} alert={alarm && i === 1} />
          ))}
        </g>
        <Machines n={n} alarm={alarm} />
      </g>
      <Andon n={n} alarm={alarm} at={at} />
    </g>
  );
});

interface Packet {
  el: SVGGElement;
  dots: SVGCircleElement[];
  ci: number;
  trace: number;
  off: number;
  vis: boolean;
  alarmOnly: boolean;
}

const pad4 = (v: number): string => String(v).padStart(4, "0");

export interface PlatformShowcaseProps {
  /** true: bölgeler sırayla devreye girer; varsayılan false = doğrudan RUNNING başlar */
  boot?: boolean;
  /** Her artışta tüm veri akışı kısa süre hızlanır (ör. form gönderildi) */
  pulse?: number;
  /** Kendi logon: 24x24 koordinatında SVG çocukları (currentColor kullan) */
  logo?: ReactNode;
  /** Sol üstteki küçük etiket ve başlık */
  eyebrow?: string;
  title?: string;
  className?: string;
}

export function PlatformShowcase({
  boot = false,
  pulse = 0,
  logo,
  eyebrow = "Digital transformation platform",
  title = "Every plant, project and data source. One platform.",
  className = "",
}: PlatformShowcaseProps) {
  const mid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [n, setN] = useState(boot ? 0 : TOTAL);
  const [alarm, setAlarm] = useState(false);
  const [alarmAt, setAlarmAt] = useState("");
  const [hinted, setHinted] = useState(true);
  const nRef = useRef(n);
  nRef.current = n;
  const alarmRef = useRef(alarm);
  alarmRef.current = alarm;
  const pulseUntil = useRef(0);

  // Açılış: bölgeler sırayla devreye girer (hareket azaltma açıksa hemen).
  useEffect(() => {
    if (!boot) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(TOTAL);
      return;
    }
    const id = window.setInterval(() => {
      setN((v) => {
        if (v >= TOTAL) {
          window.clearInterval(id);
          return v;
        }
        return v + 1;
      });
    }, BOOT_STEP_MS);
    return () => window.clearInterval(id);
  }, [boot]);

  useEffect(() => {
    if (pulse > 0) pulseUntil.current = performance.now() + 1800;
  }, [pulse]);

  const toggleAlarm = () => {
    setHinted(false);
    setAlarm((v) => {
      if (!v) setAlarmAt(new Date().toLocaleTimeString("en-GB"));
      return !v;
    });
  };

  // Canlı döngü: paketler, yörüngeler, koltuklar, imleç etkileşimi.
  useEffect(() => {
    const svg = svgRef.current;
    const root = rootRef.current;
    if (!svg || !root) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const q = <T extends Element>(sel: string) => svg.querySelector<T>(sel);
    const paths = Array.from(svg.querySelectorAll<SVGPathElement>("[data-tp]"));
    const lens = paths.map((p) => p.getTotalLength());
    const perTrace: number[] = TRACES.map(() => 0);
    const packets: Packet[] = Array.from(svg.querySelectorAll<SVGGElement>("[data-pk]")).map((el) => {
      const trace = Number(el.getAttribute("data-pk"));
      const alarmOnly = el.getAttribute("data-al") === "1";
      return { el, dots: Array.from(el.querySelectorAll<SVGCircleElement>("circle")), ci: 0, off: alarmOnly ? 0 : perTrace[trace]++, trace, vis: false, alarmOnly };
    });
    const alarmIdx: number[] = TRACES.map(() => 0);
    packets.forEach((p) => {
      if (p.alarmOnly) p.off = (alarmIdx[p.trace]++ / 2) % 1;
      else p.off = (p.off / Math.max(1, perTrace[p.trace])) % 1;
    });
    const orbits = Array.from(svg.querySelectorAll<SVGGElement>("[data-orb]"));
    const seats = Array.from(svg.querySelectorAll<SVGGElement>("[data-seat]")).map((el) => ({
      el,
      layers: [1, 2, 3].map((l) => el.querySelector<SVGGElement>(`[data-l="${l}"]`)),
      stage: -1,
      op: -1,
      s: 0,
    }));
    const countEl = q<SVGTextElement>('[data-fx="count"]');
    const retEl = q<SVGGElement>('[data-fx="ret"]');
    const zoneEl = q<SVGGElement>('[data-fx="zone"]');
    const seatTag = q<SVGGElement>('[data-fx="seat"]');

    const zoneOn = (tr: number, nn: number): boolean => nn > ZONE_IDX[TRACES[tr].a] && nn > ZONE_IDX[TRACES[tr].b];

    const setSeat = (s: (typeof seats)[number], gx: number) => {
      s.s = gx;
      s.el.setAttribute("transform", seatShift(gx));
      const stage = STATIONS.filter((st) => gx >= st).length;
      if (stage !== s.stage) {
        s.stage = stage;
        s.layers.forEach((l, k) => {
          if (l) l.style.opacity = stage > k ? "1" : "0";
        });
      }
      // başta yumuşak belir, sonda yumuşak sön: döngü başa sararken göz kırpma olmaz
      const op = Math.round(clamp((gx - SEAT_S0) / 0.9, 0, 1) * clamp((SEAT_S0 + LOOP - gx) / 1.3, 0, 1) * 20) / 20;
      if (op !== s.op) {
        s.op = op;
        s.el.style.opacity = String(op);
      }
    };

    const orbitPos = (i: number, ang: number): Pt => {
      const e = ringE(ORBITS[i].rr);
      return [O[0] + e.rx * Math.cos(ang), O[1] - CORE_UP + e.ry * Math.sin(ang)];
    };

    let ptr: { x: number; y: number } | null = null;
    let lastMove = -Infinity;
    let hoverKey = "";
    let hoverZone: ZoneId | "" = "";
    let tagText = "";

    // Hareket azaltma: sakin bir anda dur, paketler yolun ortasında.
    const placeStatic = () => {
      const nn = nRef.current;
      seats.forEach((s, i) => setSeat(s, i * SEAT_GAP + SEAT_S0));
      packets.forEach((p, idx) => {
        const on = zoneOn(p.trace, nn) && (!p.alarmOnly || alarmRef.current);
        const path = paths[p.trace];
        if (on && path) {
          const pt = path.getPointAtLength(lens[p.trace] * (0.3 + 0.15 * (idx % 4)));
          p.el.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
        }
        p.el.style.opacity = on ? "1" : "0";
      });
      orbits.forEach((el, i) => {
        const [x, y] = orbitPos(i, ORBITS[i].phase);
        el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        el.style.opacity = nn >= 2 ? "1" : "0";
      });
    };

    const hideZone = () => {
      hoverKey = "";
      hoverZone = "";
      if (zoneEl) zoneEl.style.opacity = "0";
    };

    let lastEv: PointerEvent | null = null;
    const onMove = (e: PointerEvent) => {
      lastEv = e;
      if (!root.contains(e.target as Node)) {
        ptr = null;
        if (hoverKey) hideZone();
        return;
      }
      const m = svg.getScreenCTM();
      if (!m) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      ptr = { x: p.x, y: p.y };
      lastMove = performance.now();
      // örtüşen bölgelerde en küçük alanlı olan kazanır
      const hits = ZONES.filter((z) => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h).sort(
        (a, b) => a.w * a.h - b.w * b.h
      );
      const hit = hits[0];
      if (!hit || !zoneEl) {
        if (hoverKey) hideZone();
        return;
      }
      const stz = stOf(ZONE_IDX[hit.id], nRef.current);
      const al = hit.id === "line" && alarmRef.current;
      const key = `${hit.id}-${stz}-${al}`;
      hoverZone = hit.id;
      if (key === hoverKey) return;
      hoverKey = key;
      const box = zoneEl.querySelector<SVGRectElement>('[data-z="box"]');
      const tag = zoneEl.querySelector<SVGGElement>('[data-z="tag"]');
      const bg = zoneEl.querySelector<SVGRectElement>('[data-z="bg"]');
      const text = zoneEl.querySelector<SVGTextElement>('[data-z="text"]');
      if (!box || !tag || !bg || !text) return;
      box.setAttribute("x", String(hit.x));
      box.setAttribute("y", String(hit.y));
      box.setAttribute("width", String(hit.w));
      box.setAttribute("height", String(hit.h));
      box.setAttribute("class", al ? "fill-red-500/[0.05] stroke-red-500" : "fill-sky-500/[0.05] stroke-sky-500");
      bg.setAttribute("class", al ? "fill-red-500" : "fill-sky-500");
      const info = al ? "ALARM · belt halted" : stz === "on" ? hit.metric : stz === "next" ? "connecting…" : "queued";
      const label = `${hit.name} · ${info}`;
      text.textContent = label;
      bg.setAttribute("width", String(label.length * 4.45 + 12));
      tag.setAttribute("transform", `translate(${hit.x + 8} ${hit.y > 20 ? hit.y - 17 : hit.y + 4})`);
      zoneEl.style.opacity = "1";
    };
    const onLeave = () => {
      ptr = null;
      hideZone();
    };

    if (reduced) {
      placeStatic();
      const iv = window.setInterval(placeStatic, 400);
      return () => window.clearInterval(iv);
    }

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    let raf = 0;
    let prev = performance.now();
    let t = 0;
    let beltS = 0;
    let speed = 0;
    let shipped = 128;
    let ret = { x: 0, y: 0, init: false };
    let lastAlarm = false;
    const splits = SPLIT_Y.map((_, i) => q<SVGGElement>(`[data-split="${i}"]`));
    let split = 0;
    let splitV = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      t += dt;
      const nn = nRef.current;
      const al = alarmRef.current;
      if (al !== lastAlarm) {
        lastAlarm = al;
        hoverKey = "";
        if (lastEv) onMove(lastEv);
      }
      const pulseBoost = now < pulseUntil.current ? 2.6 : 1;

      // piramit: imleç platformun üstündeyse katmanlar yaylanarak ayrılır
      const splitTarget = hoverZone === "core" ? 1 : 0;
      const sub = Math.max(1, Math.ceil(dt / 0.016));
      const step = dt / sub;
      for (let s = 0; s < sub; s++) {
        splitV += ((splitTarget - split) * 105 - splitV * 22) * step;
        split += splitV * step;
      }
      if (Math.abs(split - splitTarget) < 0.001 && Math.abs(splitV) < 0.02) {
        split = splitTarget;
        splitV = 0;
      }
      const lead = SPLIT_Y.length - 1;
      splits.forEach((el, i) => {
        if (!el) return;
        const delay = Math.abs(i - lead) * 0.04;
        const u = clamp((split - delay) / (1 - delay), 0, 1);
        const y = SPLIT_Y[i] * u;
        if (y) el.setAttribute("transform", `translate(0 ${y.toFixed(2)})`);
        else el.removeAttribute("transform");
      });

      // paketler
      for (const p of packets) {
        const path = paths[p.trace];
        const len = lens[p.trace];
        const on = zoneOn(p.trace, nn) && (!p.alarmOnly || al);
        if (!on || !path || !len) {
          if (p.vis) {
            p.vis = false;
            p.el.style.opacity = "0";
          }
          continue;
        }
        const zoneBoost = hoverZone && (TRACES[p.trace].a === hoverZone || TRACES[p.trace].b === hoverZone) ? 2.8 : 1;
        const base = p.alarmOnly ? 110 : 70;
        const raw = p.off + ((base * zoneBoost * pulseBoost) / len) * dt;
        if (raw >= 1 && !p.alarmOnly && p.trace >= SOURCES.length && p.dots.length === 2) {
          // her turda başka bir katmanın rengi
          const ci = Math.floor(Math.random() * PK_FILL.length);
          p.dots[0].setAttribute("class", PK_RING[ci]);
          p.dots[1].setAttribute("class", PK_FILL[ci]);
        }
        p.off = raw % 1;
        const at = TRACES[p.trace].rev ? 1 - p.off : p.off;
        const pt = path.getPointAtLength(at * len);
        p.el.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
        if (!p.vis) {
          p.vis = true;
          p.el.style.opacity = "1";
        }
      }

      // halkalarda dönen noktalar
      orbits.forEach((el, i) => {
        const [x, y] = orbitPos(i, ORBITS[i].phase + t * ORBITS[i].speed * (hoverZone === "core" ? 2.5 : 1) * pulseBoost);
        el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        const want = nn >= 2 ? "1" : "0";
        if (el.style.opacity !== want) el.style.opacity = want;
      });

      // bant ve koltuklar (alarmda hızla durur)
      const target = al ? 0 : nn >= TOTAL ? SEAT_SPEED : nn === 3 ? 0.2 : 0;
      speed += (target - speed) * (1 - Math.exp(-dt * (al ? 4 : 1.6)));
      if (speed < 0.003 && target === 0) speed = 0;
      beltS += speed * dt;
      seats.forEach((s, i) => {
        const gx = ((((i * SEAT_GAP + beltS) % LOOP) + LOOP) % LOOP) + SEAT_S0;
        const before = s.s;
        setSeat(s, gx);
        if (speed > 0.05 && before < DOCK_GX && gx >= DOCK_GX) shipped++;
      });
      if (countEl) {
        const txt = pad4(shipped);
        if (countEl.textContent !== txt) countEl.textContent = txt;
      }

      // imleç: tarayıcı halkası ve koltuk etiketi
      const active = !!ptr && now - lastMove < IDLE_MS;
      if (ptr && retEl) {
        if (!ret.init) ret = { x: ptr.x, y: ptr.y, init: true };
        const k = 1 - Math.exp(-dt * 11);
        ret.x += (ptr.x - ret.x) * k;
        ret.y += (ptr.y - ret.y) * k;
        retEl.setAttribute("transform", `translate(${ret.x.toFixed(1)} ${ret.y.toFixed(1)})`);
        retEl.style.opacity = active ? "1" : "0";
      } else if (retEl && retEl.style.opacity !== "0") {
        retEl.style.opacity = "0";
      }
      if (seatTag) {
        let best = -1;
        if (active && ptr) {
          let bd = 46;
          seats.forEach((s, i) => {
            if (s.op < 0.6) return;
            const sx = gl(s.s + 0.6, BELT_GY, BELT_H + 30);
            const d = Math.hypot(sx[0] - ptr!.x, sx[1] - ptr!.y);
            if (d < bd + 24) {
              bd = d;
              best = i;
            }
          });
        }
        if (best < 0) {
          if (tagText) {
            tagText = "";
            seatTag.style.opacity = "0";
          }
        } else {
          const s = seats[best];
          const txt = `SEAT-${1040 + best} · ${SEAT_STAGES[s.stage]}`;
          const sp = gl(s.s + 0.6, BELT_GY, BELT_H + 98);
          seatTag.setAttribute("transform", `translate(${clamp(sp[0], 70, W - 70).toFixed(1)} ${sp[1].toFixed(1)})`);
          if (txt !== tagText) {
            tagText = txt;
            const tx = seatTag.querySelector<SVGTextElement>('[data-s="text"]');
            const b = seatTag.querySelector<SVGRectElement>('[data-s="bg"]');
            if (tx) tx.textContent = txt;
            if (b) {
              const w = txt.length * 4.35 + 14;
              b.setAttribute("x", String(-w / 2));
              b.setAttribute("width", String(w));
            }
            seatTag.style.opacity = "1";
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const run = n >= TOTAL && !alarm ? "1" : "0";
  const live = n >= TOTAL;

  return (
    <div
      ref={rootRef}
      className={`fx-root relative size-full select-none overflow-hidden bg-[#f8f7f3] text-foreground dark:bg-muted/30 ${THEME} ${className}`}
    >
      <style>{CSS}</style>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(ellipse 60% 70% at 50% 52%, rgb(255 255 255 / 0.95) 0%, rgb(255 255 255 / 0) 70%), radial-gradient(ellipse 40% 45% at 52% 58%, rgb(255 122 47 / 0.07) 0%, rgb(255 122 47 / 0) 70%), radial-gradient(ellipse 50% 40% at 100% 0%, rgb(233 230 223 / 0.7) 0%, rgb(233 230 223 / 0) 70%)",
        }}
      />
      <svg
        ref={svgRef}
        viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`}
        preserveAspectRatio="xMidYMid meet"
        data-run={run}
        data-line={stOf(3, n)}
        data-alarm={alarm ? "1" : "0"}
        className="absolute inset-0 block size-full overflow-visible"
        role="img"
        aria-label="Isometric illustration: ERP, MES, IoT and API sources feed the platform logo at the center, which connects an office and a car seat production line"
      >
        <Defs />
        <Back n={n} alarm={alarm} mid={mid} />
        <LineBack n={n} alarm={alarm} />
        <CoreLayer n={n} alarm={alarm} logo={logo} />
        <g transform={LT}>
          <Seats />
        </g>
        <LineFront n={n} alarm={alarm} at={alarmAt} />
        <AlarmControl alarm={alarm} hinted={hinted} onToggle={toggleAlarm} />
        <Overlay />
      </svg>

      <div className="pointer-events-none absolute inset-x-8 top-8">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-foreground/45 dark:text-foreground/70">{eyebrow}</p>
        <h2 className="mt-3 max-w-sm font-heading text-xl leading-snug tracking-tight text-foreground/90 sm:text-2xl">{title}</h2>
      </div>

      <div className="pointer-events-none absolute inset-x-5 bottom-3 flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.2em] text-foreground/45 dark:text-foreground/70">
        <span className="flex items-center gap-2">
          <span className={`size-1.5 rounded-full ${alarm ? "bg-red-500 motion-safe:animate-pulse" : live ? "bg-emerald-500" : "bg-[#FF7A2F] motion-safe:animate-pulse"}`} />
          {alarm ? "Alarm · Seat line A" : live ? "Plant 01 · Live" : "Plant 01 · Booting"}
        </span>
        <span className="hidden text-right sm:block">
          {alarm ? "Press RESET to resume the line" : "Hover the platform to open its layers · press the red button"}
        </span>
      </div>
      <p className="sr-only" role="status">
        {alarm ? `Alarm raised on seat line A: ${ALARM_STATION}. Belt halted.` : "Seat line A running normally."}
      </p>
    </div>
  );
}
