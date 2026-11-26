"use client"

import * as React from "react"

/**
 * Agent Scan Carousel — workbooks drift right to left through a scanner.
 * Right of the line each card is still the spreadsheet. Left of it the same
 * rows have become the digital app, and the beam counts what came back:
 * man-hours, token gain, throughput.
 *
 * Grab the stream and fling it: it coasts, then settles back to its drift.
 * Arrow keys nudge it.
 *
 * Self-contained: React is the only import. One canvas for the beam and the
 * pixels, plain DOM for the cards. Pictures are served from the catalog site.
 */

export interface AgentScanCard {
    /** The app the sheet becomes, drawn at 800 x 500 design pixels. Shown left of the scanner. */
    face: React.ReactNode
    /** The workbook the plant still keeps. Shown right of the scanner. */
    sheet: React.ReactNode
    /** What the case returned. The counter counts this up as the card is scanned. */
    gain: number
    /** Pill suffix, such as " h" or "%". */
    unit?: string
    /** Pill label: "man-hours", "token gain", "throughput". */
    metric: string
    /** Accessible name for the card. */
    label: string
}

export interface AgentScanCarouselProps {
    cards?: AgentScanCard[]
    eyebrow?: string
    title?: string
    titleItalic?: string
    description?: string
    ctaLabel?: string
    ctaHref?: string
    counterLabel?: string
    /** Drift speed in px per second at full size. */
    speed?: number
    /** Beam, pixels and counter pill. */
    accent?: string
    /** Button fill. */
    ctaColor?: string
    /** Must be a definite length: percentages collapse on a page with no height chain. */
    height?: string
    /** Where the pictures live. */
    imageBase?: string
    /** Google Fonts stylesheet, or null to bring your own. */
    fontHref?: string | null
    className?: string
}

const FONT_HREF =
    "https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Handjet:wght@300;400&display=swap"

const IMG_BASE = "https://kedhar-components.pages.dev/agent-scan-carousel/"

// Card geometry, measured on the reference at 1521 px wide.
const CARD_W = 800
const CARD_H = 500
const GAP = 80
const PITCH = CARD_W + GAP
const STAGE_H = 580
const CARD_TOP = 40
const RADIUS = 38

// #region model
/** Positive modulo. */
export function wrap(x: number, period: number): number {
    return ((x % period) + period) % period
}

/** Left edge of slot i for a stream offset, wrapped so slots tile [-pitch, period - pitch). */
export function slotX(i: number, offset: number, pitch: number, period: number): number {
    return wrap(i * pitch + offset + pitch, period) - pitch
}

/** How far the scanner has crossed a card, 0 to 1, or -1 when it is not over the card. */
export function scanProgress(scanX: number, cardX: number, cardW: number): number {
    if (scanX < cardX || scanX > cardX + cardW) return -1
    return (scanX - cardX) / cardW
}

/** Gain counted so far for a card part-way through the scanner. */
export function gainReadout(p: number, gain: number): number {
    const q = Math.min(1, Math.max(0, p))
    return Math.round(q * gain)
}

export function formatGain(n: number, unit = ""): string {
    return "+" + Math.round(n).toLocaleString("en-US") + unit
}

/** After a fling the stream relaxes back to its drift; tau in seconds. */
export function relaxVelocity(v: number, base: number, dt: number, tau: number): number {
    return base + (v - base) * Math.exp(-dt / tau)
}

/** Scale for the cards: fit the width with a 16 px gutter each side, never grow past 1. */
export function fitScale(stageW: number, availH: number): number {
    const byW = (stageW - 32) / CARD_W
    const byH = availH / STAGE_H
    return Math.max(0.3, Math.min(1, byW, byH))
}
// #endregion model

const CREAM = "#f1e8c7"

const css =
    ".asc-root{position:relative;width:100%;overflow:hidden;background:color-mix(in oklab,var(--color-background,#fff) 90%,#b48a4f);color:var(--color-foreground,#0b0b0b);display:flex;flex-direction:column;justify-content:center;font-family:Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}" +
    ".asc-gridlines{position:absolute;inset:0;pointer-events:none;opacity:.3;-webkit-mask-image:linear-gradient(to bottom,#000 0,rgba(0,0,0,.55) 35%,transparent 75%);mask-image:linear-gradient(to bottom,#000 0,rgba(0,0,0,.55) 35%,transparent 75%)}" +
    ".asc-head{position:relative;z-index:2;width:100%;max-width:1440px;margin:0 auto;padding:0 24px;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,696px) minmax(0,576px);justify-content:space-between;column-gap:48px;row-gap:24px}" +
    ".asc-eyebrow{margin:0 0 16px;font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:16px;line-height:24px;font-weight:400;text-transform:uppercase;color:var(--color-foreground,#000)}" +
    ".asc-title{margin:0;font-family:Newsreader,'Times New Roman',serif;font-weight:400;font-size:clamp(34px,3.3vw,50px);line-height:1.05;letter-spacing:-.025em;color:var(--color-foreground,#000)}" +
    ".asc-title i{display:block;font-style:italic;opacity:.9}" +
    ".asc-desc{margin:0;font-size:clamp(16px,1.2vw,18px);line-height:1.56;color:var(--color-foreground,#000)}" +
    ".asc-cta{display:inline-flex;align-items:center;justify-content:center;margin-top:24px;padding:12px 32px;border-radius:999px;font-size:15px;line-height:22.5px;font-weight:500;color:#fff;text-decoration:none;transition:transform .3s cubic-bezier(.22,1,.36,1),filter .3s}" +
    ".asc-cta:hover{transform:translateY(-1px);filter:brightness(1.08)}" +
    ".asc-cta:focus-visible,.asc-stage:focus-visible{outline:2px solid var(--asc-accent);outline-offset:4px}" +
    ".asc-stage{position:relative;z-index:1;width:100%;flex:none;cursor:grab;touch-action:pan-y;-webkit-user-select:none;user-select:none;outline:none}" +
    ".asc-stage[data-drag='1']{cursor:grabbing}" +
    ".asc-fade{position:absolute;inset:0;-webkit-mask-image:linear-gradient(to right,transparent 0,#000 6%,#000 100%);mask-image:linear-gradient(to right,transparent 0,#000 6%,#000 100%)}" +
    ".asc-card{position:absolute;left:0;top:0;width:800px;height:500px;transform-origin:0 0;will-change:transform}" +
    ".asc-face,.asc-app{position:absolute;inset:0;border-radius:38px;overflow:hidden;will-change:clip-path}" +
    ".asc-face img,.asc-app img{max-width:none;display:block}" +
    ".asc-xl{position:absolute;inset:0;display:flex;flex-direction:column;background:#fff;color:#1d1d1b;font-family:Inter,ui-sans-serif,system-ui,sans-serif}" +
    ".asc-xl-top{flex:none;height:40px;background:#217346;color:#fff;display:flex;align-items:center;gap:10px;padding:0 20px;font-size:14px}" +
    ".asc-xl-top b{font-family:Handjet,ui-monospace,monospace;font-size:22px;font-weight:400}" +
    ".asc-xl-ribbon{flex:none;height:30px;display:flex;gap:18px;align-items:center;padding:0 18px;background:#f3f3f3;border-bottom:1px solid #e5e5e5;font-size:12px;color:#444}" +
    ".asc-xl-ribbon span:first-child{color:#217346;font-weight:600}" +
    ".asc-xl-fx{flex:none;height:28px;display:flex;align-items:center;padding:0 14px;border-bottom:1px solid #d0d0d0;font:13px/28px 'IBM Plex Mono',ui-monospace,monospace;color:#333}" +
    ".asc-xl-fx i{color:#217346;font-style:normal;font-weight:700;width:28px}" +
    ".asc-xl-body{flex:1;background:#fff}" +
    ".asc-xl-cols,.asc-xl-row{display:flex}" +
    ".asc-xl-cols{height:22px;background:#f3f3f3;color:#666;font-size:11px}" +
    ".asc-xl-row{height:32px;font-size:13px;border-bottom:1px solid #ededed}" +
    ".asc-xl-head{background:#f7f7f7;font-weight:600}" +
    ".asc-xl-cols span,.asc-xl-row span{flex:1;display:flex;align-items:center;padding:0 8px;border-right:1px solid #ededed;overflow:hidden;white-space:nowrap}" +
    ".asc-xl-cols .n,.asc-xl-row .n{flex:none;width:36px;justify-content:center;padding:0;background:#f3f3f3;color:#888}" +
    ".asc-xl-tabs{flex:none;height:28px;display:flex;align-items:flex-end;gap:4px;padding:0 12px;background:#f3f3f3;border-top:1px solid #e5e5e5}" +
    ".asc-xl-tabs span{height:22px;padding:0 14px;display:flex;align-items:center;font-size:12px;border-radius:6px 6px 0 0;color:#555}" +
    ".asc-xl-tabs .on{background:#fff;font-weight:600;color:#217346}" +
    ".asc-canvas{position:absolute;left:0;top:0;pointer-events:none;z-index:3}" +
    ".asc-meter{position:absolute;z-index:4;display:flex;flex-direction:column;align-items:center;pointer-events:none;transform:translateX(-50%)}" +
    ".asc-meter-label{font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;margin-bottom:10px;color:color-mix(in oklab,var(--color-foreground,#000) 42%,var(--color-background,#f8f3ea))}" +
    ".asc-pill{display:flex;align-items:center;gap:28px;height:32px;padding:6px 18px;box-sizing:border-box;border-radius:999px;background:var(--asc-accent);box-shadow:0 0 24px 0 var(--asc-glow);color:#597a00;white-space:nowrap}" +
    ".asc-pill-n{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:16px;line-height:20px;font-weight:400;min-width:7ch;font-variant-numeric:tabular-nums}" +
    ".asc-pill-p{font-size:12px;line-height:20px;font-weight:700}" +
    ".asc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
    /* faces */
    ".asc-wm{position:absolute;left:38px;top:22px;font-family:Handjet,ui-monospace,monospace;font-size:82px;line-height:1;font-weight:400;letter-spacing:-.01em}" +
    ".asc-nav{position:absolute;right:40px;top:30px;display:flex;gap:27px;font-size:15px;line-height:22px;letter-spacing:.01em}" +
    ".asc-rule{position:absolute;left:40px;right:40px;top:132px;height:1px}" +
    ".asc-serif{font-family:Newsreader,'Times New Roman',serif;font-weight:400;letter-spacing:-.02em}" +
    ".asc-serif i{font-style:italic}" +
    "@media (max-width:900px){.asc-head{grid-template-columns:minmax(0,1fr)}.asc-cta{margin-top:20px}}" +
    "@media (prefers-reduced-motion:reduce){.asc-cta{transition:none}.asc-cta:hover{transform:none}}"

const pic = (base: string, name: string) => base + name + ".webp"

function Img(props: { src: string; w: number; h: number; x?: number; y?: number; pos?: string; style?: React.CSSProperties }) {
    return (
        <img
            src={props.src}
            alt=""
            width={props.w}
            height={props.h}
            draggable={false}
            loading="lazy"
            decoding="async"
            style={{
                position: "absolute",
                left: props.x ?? 0,
                top: props.y ?? 0,
                width: props.w,
                height: props.h,
                maxWidth: "none",
                objectFit: "cover",
                objectPosition: props.pos ?? "50% 50%",
                ...props.style,
            }}
        />
    )
}

function Brand(props: { color: string; navColor?: string; rule?: string }) {
    return (
        <>
            <div className="asc-wm" style={{ color: props.color }}>
                DX
            </div>
            <div className="asc-nav" style={{ color: props.navColor ?? props.color }}>
                <span>FLOOR</span>
                <span>CASES</span>
                <span>WORK</span>
            </div>
            {props.rule && <div className="asc-rule" style={{ background: props.rule }} />}
        </>
    )
}

function FaceServices({ base }: { base: string }) {
    const items = [
        "Stop routing",
        "Scrap capture",
        "Quality holds",
        "Work orders",
        "Shift planning",
        "Lot traceability",
        "Supplier sync",
    ]
    return (
        <div style={{ position: "absolute", inset: 0, background: "#24211e" }}>
            <Brand color={CREAM} />
            <div style={{ position: "absolute", left: 46, top: 191, width: 709, height: 261, borderRadius: 20, overflow: "hidden" }}>
                <Img src={pic(base, "sky")} w={709} h={261} pos="50% 62%" />
                <div style={{ position: "absolute", left: 30, top: 22, fontSize: 14, lineHeight: "20px", fontWeight: 500, color: "#fff" }}>
                    Solutions
                </div>
                <div style={{ position: "absolute", left: 386, top: 27 }}>
                    {items.map((t, i) => (
                        <div key={t} style={{ display: "flex", gap: 14, fontSize: 14, lineHeight: "20px", height: 32.8, fontWeight: 500, color: "#fff" }}>
                            <span style={{ opacity: 0.5, width: 15 }}>{"0" + (i + 1)}</span>
                            <span>{t}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}

function FaceHero({ base }: { base: string }) {
    return (
        <div style={{ position: "absolute", inset: 0, background: "#2b2a35" }}>
            <Img src={pic(base, "dusk")} w={800} h={500} pos="40% 40%" />
            <Brand color={CREAM} />
            <div className="asc-serif" style={{ position: "absolute", left: 54, top: 196, width: 470, fontSize: 52, lineHeight: "48px", color: CREAM }}>
                Digital <i>solutions</i> for every line on the floor.
            </div>
            <div
                style={{
                    position: "absolute",
                    left: 54,
                    top: 393,
                    height: 52,
                    padding: "0 32px",
                    display: "flex",
                    alignItems: "center",
                    borderRadius: 999,
                    background: "#1d1a17",
                    color: CREAM,
                    fontSize: 15,
                    fontWeight: 500,
                }}
            >
                See solved cases
            </div>
        </div>
    )
}

function FacePricing({ base }: { base: string }) {
    const rows: [string, string, string][] = [
        ["Line stops closed", "18", "this week"],
        ["Scrap in one record", "100%", "of lots"],
        ["Holds cleared", "same shift", "Lot 88"],
        ["Orders on time", "+14%", "pack"],
        ["Traceability", "full", "lot to ship"],
        ["Cases still open", "0", "on this line"],
    ]
    const ink = "#1d1d1b"
    return (
        <div style={{ position: "absolute", inset: 0, background: "#c9c48a" }}>
            <Img src={pic(base, "grass")} w={800} h={500} pos="50% 50%" style={{ filter: "blur(7px) saturate(1.05)", transform: "scale(1.06)" }} />
            <div
                style={{
                    position: "absolute",
                    inset: 0,
                    background:
                        "linear-gradient(128deg,rgba(236,228,206,.92) 0%,rgba(230,224,190,.7) 30%,rgba(196,206,90,.25) 62%,rgba(60,62,20,.28) 100%)",
                }}
            />
            <Brand color={ink} rule="rgba(29,29,27,.14)" />
            {[
                ["Man-hours", "48h", 40],
                ["Token gain", "2.1M", 340],
            ].map(([k, v, x]) => (
                <div key={k as string} style={{ position: "absolute", left: x as number, top: 205, color: ink }}>
                    <div style={{ fontSize: 14, lineHeight: "20px", fontWeight: 500 }}>{k}</div>
                    <div style={{ fontSize: 76, lineHeight: "80px", fontWeight: 500, letterSpacing: "-.03em", marginTop: 4 }}>{v}</div>
                </div>
            ))}
            <div style={{ position: "absolute", left: 40, right: 40, top: 352, height: 1, background: "rgba(29,29,27,.14)" }} />
            <div style={{ position: "absolute", left: 40, top: 366 }}>
                {rows.map((r) => (
                    <div key={r[0]} style={{ display: "flex", fontSize: 13, lineHeight: "23px", fontWeight: 500 }}>
                        <span style={{ width: 300, color: "rgba(29,29,27,.5)" }}>{r[0]}</span>
                        <span style={{ width: 196, color: ink }}>{r[1]}</span>
                        <span style={{ color: ink }}>{r[2]}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}

function FaceCase({ base }: { base: string }) {
    const ink = "#1f1d19"
    return (
        <div style={{ position: "absolute", inset: 0, background: "#b9b49c" }}>
            <Img src={pic(base, "lichen")} w={800} h={500} pos="50% 50%" style={{ filter: "blur(5px) saturate(.85)", transform: "scale(1.05)" }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(160deg,rgba(232,228,214,.55) 0%,rgba(226,222,204,.3) 55%,rgba(226,222,204,.12) 100%)" }} />
            <Brand color={ink} />
            <div style={{ position: "absolute", left: 55, top: 344, color: ink }}>
                <div style={{ fontSize: 58, lineHeight: "60px", fontWeight: 500, letterSpacing: "-.02em" }}>48h</div>
                <div style={{ fontSize: 27, lineHeight: "32px", marginTop: 2 }}>man-hours back</div>
            </div>
            <div style={{ position: "absolute", left: 393, top: 236, width: 360, fontSize: 18, lineHeight: "25px", color: ink }}>
                A pack line lost a shift a week to stops nobody owned. DX routed each one, and the shift got the hours back.
            </div>
            {[
                ["2.1M", "token gain", 393],
                ["+9%", "throughput", 507],
            ].map(([n, l, x]) => (
                <div key={n as string} style={{ position: "absolute", left: x as number, top: 362, width: 100, color: ink }}>
                    <div style={{ fontSize: 26, lineHeight: "30px", fontWeight: 500 }}>{n}</div>
                    <div style={{ fontSize: 13, lineHeight: "15px", marginTop: 6 }}>{l}</div>
                </div>
            ))}
        </div>
    )
}

function FaceJournal({ base }: { base: string }) {
    const cap = (k: string, t: string, x: number) => (
        <div style={{ position: "absolute", left: x + 10, top: 433, width: 180 }}>
            <div style={{ fontSize: 9, lineHeight: "12px", fontWeight: 500, color: "rgba(241,232,199,.55)" }}>{k}</div>
            <div style={{ fontSize: 13, lineHeight: "16px", fontWeight: 500, marginTop: 9, color: "#fff" }}>{t}</div>
        </div>
    )
    return (
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(165deg,#756a57 0%,#3d342a 42%,#1c140d 100%)" }}>
            <Brand color={CREAM} rule="rgba(241,232,199,.16)" />
            <div style={{ position: "absolute", left: 45, top: 217, width: 193, height: 195, borderRadius: 12, overflow: "hidden" }}>
                <Img src={pic(base, "bloom")} w={193} h={195} pos="40% 70%" />
            </div>
            {cap("Case 01", "Scrap records quality can close without a chase", 45)}
            <div style={{ position: "absolute", left: 257, top: 217, width: 285, height: 300, borderRadius: 12, overflow: "hidden" }}>
                <Img src={pic(base, "sky")} w={285} h={300} pos="30% 60%" />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom,rgba(28,36,58,.42) 0%,rgba(28,36,58,0) 55%)" }} />
                <div style={{ position: "absolute", left: 15, top: 20, fontSize: 9, fontWeight: 500, color: "rgba(255,255,255,.8)" }}>Mar 18, 2026</div>
                <div className="asc-serif" style={{ position: "absolute", left: 15, top: 44, width: 250, fontSize: 22, lineHeight: "24px", color: CREAM }}>
                    Lot 88 cleared before the next shift started
                </div>
            </div>
            <div style={{ position: "absolute", left: 561, top: 217, width: 194, height: 195, borderRadius: 12, overflow: "hidden" }}>
                <Img src={pic(base, "dusk")} w={194} h={195} pos="55% 35%" />
            </div>
            {cap("Case 02", "One plan across twelve pack lines", 561)}
        </div>
    )
}

function FaceStudio({ base }: { base: string }) {
    return (
        <div style={{ position: "absolute", inset: 0, background: "#1e130b" }}>
            <Img
                src={pic(base, "bloom")}
                w={800}
                h={330}
                y={170}
                pos="50% 55%"
                style={{
                    WebkitMaskImage: "linear-gradient(to bottom,transparent 0,#000 38%)",
                    maskImage: "linear-gradient(to bottom,transparent 0,#000 38%)",
                }}
            />
            <Brand color={CREAM} />
            <div className="asc-serif" style={{ position: "absolute", left: 52, top: 326, width: 360, fontSize: 50, lineHeight: "46px", color: CREAM }}>
                One system for <i>the plant.</i>
            </div>
            <div style={{ position: "absolute", left: 450, top: 336, width: 277, color: "#fff", fontSize: 15, lineHeight: "22px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Cases</span>
                    <span>06</span>
                </div>
                <div style={{ height: 1, background: "rgba(255,255,255,.3)", margin: "18px 0 15px" }} />
                {["Stop routing", "Scrap capture", "Shift planning"].map((t) => (
                    <div key={t} style={{ height: 34 }}>
                        {t}
                    </div>
                ))}
            </div>
        </div>
    )
}

function ExcelSheet(props: { file: string; tab: string; formula: string; columns: string[]; rows: string[][] }) {
    const letters = props.columns.map((_, i) => String.fromCharCode(65 + i))
    return (
        <div className="asc-xl">
            <div className="asc-xl-top">
                <b>DX</b>
                <span>{props.file}</span>
            </div>
            <div className="asc-xl-ribbon">
                <span>File</span>
                <span>Home</span>
                <span>Insert</span>
                <span>Data</span>
                <span>Formulas</span>
            </div>
            <div className="asc-xl-fx">
                <i>fx</i>
                {props.formula}
            </div>
            <div className="asc-xl-body">
                <div className="asc-xl-cols">
                    <span className="n" />
                    {letters.map((letter) => (
                        <span key={letter}>{letter}</span>
                    ))}
                </div>
                <div className="asc-xl-row asc-xl-head">
                    <span className="n" />
                    {props.columns.map((column) => (
                        <span key={column}>{column}</span>
                    ))}
                </div>
                {props.rows.map((row, index) => (
                    <div className="asc-xl-row" key={props.tab + index}>
                        <span className="n">{index + 1}</span>
                        {row.map((cell, cellIndex) => (
                            <span key={cellIndex}>{cell}</span>
                        ))}
                    </div>
                ))}
            </div>
            <div className="asc-xl-tabs">
                <span className="on">{props.tab}</span>
                <span>+</span>
            </div>
        </div>
    )
}

const SHEETS: { file: string; tab: string; formula: string; columns: string[]; rows: string[][] }[] = [
    {
        file: "Stops.xlsx",
        tab: "Stops",
        formula: "=SUM(E2:E9)",
        columns: ["Line", "Signal", "Owner", "Status", "Hours"],
        rows: [
            ["Pack 2", "Machine stop", "Maya", "Open", "2.4"],
            ["Pack 4", "Sealer jam", "Jordan", "Ack", "0.6"],
            ["Line 1", "Guard open", "Sam", "Routed", "1.1"],
            ["Pack 2", "Label mismatch", "Alex", "Open", "0.8"],
            ["Line 3", "No film", "Maya", "Ack", "1.5"],
            ["Pack 1", "E-stop", "Sam", "Closed", "0.3"],
            ["Line 2", "Starved infeed", "Jordan", "Open", "2.0"],
            ["Pack 4", "Reject spike", "Alex", "Routed", "0.9"],
        ],
    },
    {
        file: "Shift_log.xlsx",
        tab: "Shift",
        formula: "=SUM(E2:E9)",
        columns: ["Shift", "Line", "Output", "Stops", "Hours lost"],
        rows: [
            ["A", "Pack 2", "1,240", "6", "4.2"],
            ["A", "Pack 4", "980", "3", "1.6"],
            ["A", "Line 1", "1,510", "2", "0.8"],
            ["B", "Pack 2", "1,180", "5", "3.4"],
            ["B", "Line 3", "860", "4", "2.7"],
            ["B", "Pack 1", "1,420", "1", "0.3"],
            ["C", "Line 2", "1,090", "4", "2.1"],
            ["C", "Pack 4", "1,330", "2", "0.9"],
        ],
    },
    {
        file: "Quarter.xlsx",
        tab: "Gains",
        formula: "=D2",
        columns: ["Metric", "Sheet", "App", "Gain"],
        rows: [
            ["Man-hours", "chasing rows", "routed", "+48 h"],
            ["Token gain", "pasted cells", "one record", "+2.1M"],
            ["Throughput", "9 lines", "12 lines", "+9%"],
            ["On-time orders", "81%", "95%", "+14%"],
            ["Open stops", "18", "0", "closed"],
            ["Scrap lots", "4 workbooks", "1 record", "100%"],
            ["Holds", "next day", "same shift", "Lot 88"],
            ["Plans", "per line", "one plan", "in sync"],
        ],
    },
    {
        file: "Pack_stops.xlsx",
        tab: "Pack 2",
        formula: "=SUM(D2:D9)",
        columns: ["When", "Stop", "Owner", "Hours", "Closed"],
        rows: [
            ["06:12", "Sealer jam", "—", "1.4", "no"],
            ["07:40", "No film", "—", "0.8", "no"],
            ["09:05", "E-stop", "Maya", "0.3", "yes"],
            ["10:22", "Label mismatch", "—", "1.1", "no"],
            ["11:48", "Guard open", "Sam", "0.6", "yes"],
            ["13:10", "Starved infeed", "—", "2.0", "no"],
            ["14:33", "Reject spike", "—", "0.9", "no"],
            ["15:50", "Changeover", "Jordan", "1.2", "yes"],
        ],
    },
    {
        file: "Scrap_holds.xlsx",
        tab: "This shift",
        formula: "=COUNTA(A2:A9)",
        columns: ["Lot", "Kind", "Qty", "Owner", "State"],
        rows: [
            ["Lot 88", "Hold", "240", "Alex", "Open"],
            ["Lot 91", "Scrap", "36", "Jordan", "New"],
            ["Lot 76", "Hold", "80", "Alex", "Review"],
            ["Lot 88", "Scrap", "12", "Jordan", "Linked"],
            ["Lot 64", "Hold", "150", "Sam", "Released"],
            ["Lot 91", "Hold", "40", "Alex", "Open"],
            ["Lot 70", "Scrap", "18", "Jordan", "Closed"],
            ["Lot 88", "Note", "—", "Alex", "Same shift"],
        ],
    },
    {
        file: "Cases.xlsx",
        tab: "Open",
        columns: ["Case", "Workbook", "Owner", "Age", "Hours"],
        formula: "=SUM(E2:E7)",
        rows: [
            ["Stop routing", "Stops.xlsx", "Maya", "6 days", "18"],
            ["Scrap capture", "Scrap_holds.xlsx", "Jordan", "11 days", "11"],
            ["Quality holds", "Scrap_holds.xlsx", "Alex", "2 days", "6"],
            ["Work orders", "Orders.xlsx", "Sam", "4 days", "14"],
            ["Shift planning", "Shift_log.xlsx", "Maya", "9 days", "22"],
            ["Lot trace", "Lots.xlsx", "Alex", "3 days", "5"],
            ["Supplier sync", "Inbound.xlsx", "Jordan", "8 days", "8"],
            ["Pack plan", "Shift_log.xlsx", "Sam", "1 day", "—"],
        ],
    },
]

export function defaultCards(base: string = IMG_BASE): AgentScanCard[] {
    const faces = [
        <FaceServices key="solutions" base={base} />,
        <FaceHero key="floor" base={base} />,
        <FacePricing key="gains" base={base} />,
        <FaceCase key="line" base={base} />,
        <FaceJournal key="shift" base={base} />,
        <FaceStudio key="closed" base={base} />,
    ]
    const meta: Pick<AgentScanCard, "label" | "gain" | "unit" | "metric">[] = [
        { label: "Stop log", gain: 96, unit: " h", metric: "man-hours" },
        { label: "Shift log", gain: 28, unit: " h", metric: "man-hours" },
        { label: "Quarter sheet", gain: 2100000, metric: "token gain" },
        { label: "Pack stops", gain: 48, unit: " h", metric: "man-hours" },
        { label: "Scrap and holds", gain: 9, unit: "%", metric: "throughput" },
        { label: "Open cases", gain: 76, unit: " h", metric: "man-hours" },
    ]
    return meta.map((card, index) => ({
        ...card,
        face: faces[index],
        sheet: <ExcelSheet key={SHEETS[index].file} {...SHEETS[index]} />,
    }))
}

type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; cream: boolean }

const reducedMotion = () =>
    typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches

export default function AgentScanCarousel({
    cards,
    eyebrow = "DX",
    title = "Excels evolve.",
    titleItalic = "Into the app.",
    description = "Stop logs, scrap sheets, and shift plans drift in from the right. The scanner turns each workbook into the app the floor runs, and counts the man-hours, token gain, and throughput that come back.",
    ctaLabel = "See the apps",
    ctaHref = "#cases",
    counterLabel = "Gain",
    speed = 48,
    accent = "#d8fc3b",
    ctaColor = "#2f4fff",
    height = "max(100svh, 900px)",
    imageBase = IMG_BASE,
    fontHref = FONT_HREF,
    className,
}: AgentScanCarouselProps) {
    const list = React.useMemo(() => (cards && cards.length ? cards : defaultCards(imageBase)), [cards, imageBase])
    const rootRef = React.useRef(null as HTMLDivElement | null)
    const headRef = React.useRef(null as HTMLDivElement | null)
    const stageRef = React.useRef(null as HTMLDivElement | null)
    const canvasRef = React.useRef(null as HTMLCanvasElement | null)
    const meterRef = React.useRef(null as HTMLDivElement | null)
    const numRef = React.useRef(null as HTMLSpanElement | null)
    const pctRef = React.useRef(null as HTMLSpanElement | null)
    const cardEls = React.useRef([] as (HTMLDivElement | null)[])
    const faceEls = React.useRef([] as (HTMLDivElement | null)[])
    const codeEls = React.useRef([] as (HTMLDivElement | null)[])
    const [copies, setCopies] = React.useState(2)
    const live = React.useRef({
        offset: 0,
        vel: -speed,
        drag: false,
        lastX: 0,
        lastT: 0,
        dragVel: 0,
        scale: 1,
        stageW: 0,
        placed: false,
    })

    const n = list.length
    const slots = n * copies

    // Layout: scale from the box, copies so the stream always overfills it.
    React.useEffect(() => {
        const root = rootRef.current
        const head = headRef.current
        const stage = stageRef.current
        if (!root || !head || !stage) return
        const fit = () => {
            const w = root.clientWidth
            const h = root.clientHeight
            const headH = head.offsetHeight
            const avail = h - headH - 120
            const s = fitScale(w, avail)
            const L = live.current
            L.scale = s
            L.stageW = w
            stage.style.height = STAGE_H * s + "px"
            stage.style.marginTop = Math.round(Math.max(32, 80 * s)) + "px"
            const need = Math.max(2, Math.ceil((w + 2 * PITCH * s) / (n * PITCH * s)))
            setCopies((c) => (c === need ? c : need))
            if (!L.placed) {
                // Open with the first card part-way through the scanner.
                L.offset = w / 2 - 0.42 * CARD_W * s
                L.placed = true
            }
        }
        fit()
        const ro = new ResizeObserver(fit)
        ro.observe(root)
        ro.observe(head)
        return () => ro.disconnect()
    }, [n])

    React.useEffect(() => {
        const stage = stageRef.current
        const canvas = canvasRef.current
        if (!stage || !canvas) return
        const ctx = canvas.getContext("2d")
        if (!ctx) return
        const L = live.current
        const reduce = reducedMotion()
        const base = reduce ? 0 : -Math.abs(speed)
        if (!L.drag) L.vel = base
        const particles: Particle[] = []
        let intensity = 0
        let spawnAcc = 0
        let last = performance.now()
        let raf = 0
        let visible = true
        let shown = ""
        let cw = 0
        let ch = 0
        let dpr = 1
        const clipCache: string[] = []
        const posCache: string[] = []
        const accentRgb = (() => {
            const m = /^#?([0-9a-f]{6})$/i.exec(accent.trim())
            const v = m ? parseInt(m[1], 16) : 0xd8fc3b
            return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
        })()
        const rgba = (a: number) => "rgba(" + accentRgb[0] + "," + accentRgb[1] + "," + accentRgb[2] + "," + a + ")"

        const sizeCanvas = () => {
            const s = L.scale
            const w = L.stageW || stage.clientWidth
            const h = STAGE_H * s
            dpr = Math.min(2, window.devicePixelRatio || 1)
            if (cw !== w || ch !== h) {
                cw = w
                ch = h
                canvas.width = Math.round(w * dpr)
                canvas.height = Math.round(h * dpr)
                canvas.style.width = w + "px"
                canvas.style.height = h + "px"
            }
        }

        const drawBeam = (scanX: number, s: number) => {
            const top = (CARD_TOP - 25) * s
            const bot = (CARD_TOP + CARD_H + 40) * s
            const core = Math.max(4, 8 * s)
            // Mirrored: the sheet is on the right, so the long glow falls onto the app.
            const left = scanX - core / 2 - 48 * s
            const right = scanX + core / 2 + 56 * s
            const g = ctx.createLinearGradient(left, 0, right, 0)
            const span = right - left
            const at = (x: number) => Math.min(1, Math.max(0, (x - left) / span))
            g.addColorStop(0, rgba(0))
            g.addColorStop(at(scanX - core / 2 - 26 * s), rgba(0.14))
            g.addColorStop(at(scanX - core / 2 - 14 * s), rgba(0.36))
            g.addColorStop(at(scanX - core / 2 - 6 * s), rgba(0.62))
            g.addColorStop(at(scanX - core / 2), rgba(1))
            g.addColorStop(at(scanX + core / 2), rgba(1))
            g.addColorStop(at(scanX + core / 2 + 2 * s), rgba(0.9))
            g.addColorStop(at(scanX + core / 2 + 10 * s), rgba(0.52))
            g.addColorStop(at(scanX + core / 2 + 24 * s), rgba(0.25))
            g.addColorStop(at(scanX + core / 2 + 40 * s), rgba(0.1))
            g.addColorStop(1, rgba(0))
            ctx.save()
            ctx.fillStyle = g
            ctx.fillRect(left, top, span, bot - top)
            // Soft ends.
            ctx.globalCompositeOperation = "destination-out"
            const fade = 34 * s
            const gt = ctx.createLinearGradient(0, top, 0, top + fade)
            gt.addColorStop(0, "rgba(0,0,0,1)")
            gt.addColorStop(1, "rgba(0,0,0,0)")
            ctx.fillStyle = gt
            ctx.fillRect(left, top, span, fade)
            const gb = ctx.createLinearGradient(0, bot - fade, 0, bot)
            gb.addColorStop(0, "rgba(0,0,0,0)")
            gb.addColorStop(1, "rgba(0,0,0,1)")
            ctx.fillStyle = gb
            ctx.fillRect(left, bot - fade, span, fade)
            ctx.restore()
        }

        const frame = (now: number) => {
            raf = 0
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
            last = now
            const s = L.scale
            const pitch = PITCH * s
            const period = slots * pitch
            const scanX = Math.round((L.stageW || stage.clientWidth) / 2)
            if (!L.drag) {
                L.vel = reduce ? 0 : relaxVelocity(L.vel, base, dt, 0.55)
                L.offset += L.vel * dt
            }
            L.offset = wrap(L.offset, period)

            // Cards: position plus the two complementary clips at the scanner.
            let over = -1
            let overP = 0
            for (let i = 0; i < slots; i++) {
                const el = cardEls.current[i]
                if (!el) continue
                const x = slotX(i, L.offset, pitch, period)
                const pos = "translate3d(" + x.toFixed(2) + "px," + (CARD_TOP * s).toFixed(2) + "px,0) scale(" + s + ")"
                if (posCache[i] !== pos) {
                    el.style.transform = pos
                    posCache[i] = pos
                }
                const local = Math.min(CARD_W, Math.max(0, (scanX - x) / s))
                const clip = local.toFixed(1)
                if (clipCache[i] !== clip) {
                    clipCache[i] = clip
                    const f = faceEls.current[i]
                    const c = codeEls.current[i]
                    if (f) f.style.clipPath = "inset(0 0 0 " + clip + "px)"
                    if (c) {
                        c.style.clipPath = "inset(0 " + (CARD_W - local).toFixed(1) + "px 0 0)"
                        c.style.visibility = local <= 0 ? "hidden" : "visible"
                    }
                }
                const p = scanProgress(scanX, x, CARD_W * s)
                if (p >= 0) {
                    over = i % n
                    overP = p
                }
            }

            if (over >= 0) {
                const c = list[over]
                const amount = formatGain(gainReadout(overP, c.gain), c.unit)
                const txt = amount + "|" + c.metric
                if (txt !== shown) {
                    shown = txt
                    if (numRef.current) numRef.current.textContent = amount
                    if (pctRef.current) pctRef.current.textContent = c.metric
                }
            }

            // Beam and shed pixels.
            sizeCanvas()
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            ctx.clearRect(0, 0, cw, ch)
            drawBeam(scanX, s)
            if (!reduce) {
                const target = over >= 0 ? 1 : 0
                intensity += (target - intensity) * (1 - Math.exp(-dt / (target > intensity ? 1.4 : 0.55)))
                // Spread measured off the reference canvas at full strength: median 77 px
                // from the beam, 90th percentile 165 px, 99th 220 px, card height plus ~32 px.
                spawnAcc += 860 * intensity * s * dt
                const top = CARD_TOP * s
                const hgt = CARD_H * s
                // Pixels ride with the stream when it is dragged backwards.
                const drift = Math.min(0, L.drag ? L.dragVel : L.vel)
                while (spawnAcc >= 1 && particles.length < 3400) {
                    spawnAcc -= 1
                    particles.push({
                        x: scanX - 5 * s - (Math.random() < 0.96 ? Math.pow(Math.random(), 1.75) * 196 : 140 + Math.random() * 140) * s,
                        y: top - 32 * s + Math.random() * (hgt + 64 * s),
                        vx: -(4 + Math.random() * 22) * s,
                        vy: (Math.random() - 0.5) * 8 * s,
                        age: 0,
                        life: 0.7 + Math.random() * 1.5,
                        size: [2, 3, 3, 4, 4, 5, 5, 6][(Math.random() * 8) | 0] * Math.max(0.6, s),
                        cream: Math.random() < 0.21,
                    })
                }
                if (spawnAcc > 1) spawnAcc = 0
                const reach = 300 * s
                let k = 0
                for (let i = 0; i < particles.length; i++) {
                    const q = particles[i]
                    q.age += dt
                    q.x += (q.vx + drift * 0.15) * dt
                    q.y += q.vy * dt
                    const dx = scanX - q.x
                    if (q.age >= q.life || dx > reach || dx < -6) continue
                    particles[k++] = q
                    const fadeT = Math.min(1, (q.life - q.age) / 0.25, q.age / 0.06)
                    const fadeX = 1 - Math.pow(Math.min(1, dx / reach), 6)
                    const a = fadeT * fadeX
                    if (a <= 0.02) continue
                    ctx.globalAlpha = a
                    ctx.fillStyle = q.cream ? "#f1e8c7" : accent
                    ctx.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size)
                }
                particles.length = k
                ctx.globalAlpha = 1
            }

            if (meterRef.current) {
                meterRef.current.style.left = scanX + "px"
                meterRef.current.style.top = CARD_TOP * s - 14 - 30 + "px"
            }

            if (visible && !document.hidden && (!reduce || L.drag)) raf = requestAnimationFrame(frame)
        }

        const kick = () => {
            if (!raf && visible && !document.hidden) {
                last = performance.now()
                raf = requestAnimationFrame(frame)
            }
        }
        const io = new IntersectionObserver((e) => {
            visible = e[0] ? e[0].isIntersecting : true
            if (visible) kick()
        })
        io.observe(stage)
        const onVis = () => kick()
        document.addEventListener("visibilitychange", onVis)
        const ro = new ResizeObserver(() => {
            if (reduce) {
                last = performance.now()
                frame(last)
            } else kick()
        })
        ro.observe(stage)

        // Drag and fling.
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0) return
            L.drag = true
            L.lastX = e.clientX
            L.lastT = performance.now()
            L.dragVel = 0
            stage.dataset.drag = "1"
            try {
                stage.setPointerCapture(e.pointerId)
            } catch { }
            kick()
        }
        const onMove = (e: PointerEvent) => {
            if (!L.drag) return
            const t = performance.now()
            const dx = e.clientX - L.lastX
            const dts = Math.max(0.001, (t - L.lastT) / 1000)
            L.offset += dx
            L.dragVel = L.dragVel * 0.6 + (dx / dts) * 0.4
            L.lastX = e.clientX
            L.lastT = t
            if (reduce) {
                last = t
                frame(t)
            } else kick()
        }
        const onUp = (e: PointerEvent) => {
            if (!L.drag) return
            L.drag = false
            delete stage.dataset.drag
            const idle = performance.now() - L.lastT > 90
            L.vel = reduce ? 0 : idle ? base : Math.max(-4200, Math.min(4200, L.dragVel))
            try {
                stage.releasePointerCapture(e.pointerId)
            } catch { }
            kick()
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            const dir = e.key === "ArrowLeft" ? -1 : 1
            if (reduce) {
                L.offset += dir * PITCH * L.scale * 0.25
                last = performance.now()
                frame(last)
            } else {
                L.vel += dir * 900
                kick()
            }
        }
        stage.addEventListener("pointerdown", onDown)
        stage.addEventListener("pointermove", onMove)
        stage.addEventListener("pointerup", onUp)
        stage.addEventListener("pointercancel", onUp)
        stage.addEventListener("keydown", onKey)
        kick()
        if (reduce) frame(performance.now())
        return () => {
            if (raf) cancelAnimationFrame(raf)
            io.disconnect()
            ro.disconnect()
            document.removeEventListener("visibilitychange", onVis)
            stage.removeEventListener("pointerdown", onDown)
            stage.removeEventListener("pointermove", onMove)
            stage.removeEventListener("pointerup", onUp)
            stage.removeEventListener("pointercancel", onUp)
            stage.removeEventListener("keydown", onKey)
        }
    }, [slots, n, list, speed, accent])

    const vars = {
        height,
        width: "100%",
        "--asc-accent": accent,
        "--asc-glow": "color-mix(in oklab," + accent + " 35%,transparent)",
    } as React.CSSProperties

    return (
        <div ref={rootRef} className={"asc-root" + (className ? " " + className : "")} style={vars}>
            {fontHref && <link rel="stylesheet" href={fontHref} />}
            <style>{css}</style>
            <svg className="asc-gridlines" width="100%" height="100%" aria-hidden="true">
                <defs>
                    <pattern id="asc-grid-cell" width="122" height="122" patternUnits="userSpaceOnUse">
                        <path d="M122 0.5H0.5V122" fill="none" stroke="#9ca3af" strokeDasharray="4 4" strokeOpacity="0.5" />
                    </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#asc-grid-cell)" />
            </svg>

            <div ref={headRef} className="asc-head">
                <div>
                    <p className="asc-eyebrow">{eyebrow}</p>
                    <h2 className="asc-title">
                        {title}
                        <i>{titleItalic}</i>
                    </h2>
                </div>
                <div>
                    <p className="asc-desc">{description}</p>
                    {ctaLabel && (
                        <a className="asc-cta" href={ctaHref} style={{ background: ctaColor }}>
                            {ctaLabel}
                        </a>
                    )}
                </div>
            </div>

            <div
                ref={stageRef}
                className="asc-stage"
                tabIndex={0}
                role="region"
                aria-roledescription="carousel"
                aria-label="Spreadsheets passing through a scanner that turns them into apps and counts man-hours, token gain, and throughput. Drag, or use the arrow keys."
                style={{ height: STAGE_H }}
            >
                <div className="asc-fade">
                    {Array.from({ length: slots }, (_, i) => {
                        const c = list[i % n]
                        const dup = i >= n
                        return (
                            <div
                                key={i}
                                ref={(el) => {
                                    cardEls.current[i] = el
                                }}
                                className="asc-card"
                                aria-hidden={dup ? true : undefined}
                            >
                                <div
                                    className="asc-app"
                                    ref={(el) => {
                                        codeEls.current[i] = el
                                    }}
                                    aria-hidden="true"
                                    style={{ visibility: "hidden" }}
                                >
                                    {c.face}
                                </div>
                                <div
                                    className="asc-face"
                                    role={dup ? undefined : "img"}
                                    aria-label={dup ? undefined : c.label}
                                    ref={(el) => {
                                        faceEls.current[i] = el
                                    }}
                                >
                                    {c.sheet}
                                </div>
                            </div>
                        )
                    })}
                </div>
                <canvas ref={canvasRef} className="asc-canvas" aria-hidden="true" />
                <div ref={meterRef} className="asc-meter" aria-hidden="true" style={{ left: "50%", top: -4 }}>
                    <div className="asc-meter-label">{counterLabel}</div>
                    <div className="asc-pill">
                        <span ref={numRef} className="asc-pill-n">
                            +0
                        </span>
                        <span ref={pctRef} className="asc-pill-p">
                            gain
                        </span>
                    </div>
                </div>
            </div>
            <span className="asc-sr">
                {list.map((c) => c.label + ": +" + c.gain.toLocaleString("en-US") + (c.unit ?? "") + " " + c.metric + ".").join(" ")}
            </span>
        </div>
    )
}
