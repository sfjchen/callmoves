// How-it-works diagram for /demo and the expo: the 3 inputs (call audio, 1-minute prices of the stock and its sector
// ETF, the earnings release), the 2 lanes that put words and price on 1 clock, the 4 steps that turn each flagged
// minute into a graded moment, and what the site does with it. Pure SVG with palette colors, so it scales on a
// projector and prints.
import { PAL } from "@/lib/format";

const W = 1000, H = 430, BW = 210, BH = 70;

type Box = { x: number; y: number; lines: string[]; tone: "in" | "words" | "price" | "ai" | "out"; n?: string };

const TONE: Record<Box["tone"], { fill: string; stroke: string }> = {
  in: { fill: PAL.surface, stroke: PAL.line },
  words: { fill: PAL.markBg, stroke: PAL.mark },
  price: { fill: "#eef4fa", stroke: "#006cb8" },
  ai: { fill: "#f8eeee", stroke: PAL.brand },
  out: { fill: PAL.surface, stroke: PAL.ink },
};

const BOXES: Box[] = [
  { x: 10, y: 40, tone: "in", lines: ["Call audio", "about 1 hour"] },
  { x: 10, y: 180, tone: "in", lines: ["1-minute prices", "stock + its sector ETF"] },
  { x: 10, y: 320, tone: "in", lines: ["Earnings release", "the press release"] },
  { x: 270, y: 40, tone: "words", n: "1", lines: ["Transcribe, stamp each", "word with the clock time"] },
  { x: 270, y: 180, tone: "price", n: "2", lines: ["Flag abnormal minutes", "move far beyond the ETF"] },
  { x: 540, y: 40, tone: "words", n: "3", lines: ["Take the 5 minutes of", "talk before each flag"] },
  { x: 540, y: 140, tone: "ai", n: "4", lines: ["Claude pulls claims +", "quote, checked word for word"] },
  { x: 540, y: 240, tone: "ai", n: "5", lines: ["New, or already in", "the release?"] },
  { x: 540, y: 340, tone: "ai", n: "6", lines: ["Score + grade,", "keep the top 5 moments"] },
];

// Arrows as polyline points, each ending at a box edge.
const ARROWS = [
  "220,75 270,75", "220,215 270,215", "480,75 540,75", "480,215 510,215 510,85 540,85", "645,110 645,140",
  "645,210 645,240", "645,310 645,340", "220,355 500,355 500,275 540,275", "750,375 790,375 790,250 810,250",
];

// The site's features, as [y, text, starts a new bullet].
const OUT: [number, string, boolean][] = [[184, "Replay: chart, words", true], [204, "and audio on 1 cursor", false],
  [248, "Guess the move", true], [292, "Copy a citation", true], [336, "Submit any call", true]];

/**
 * Renders the pipeline diagram. Numbered boxes are the processing steps, colored by lane: teal for the words,
 * blue for the price, red for the Claude steps.
 */
export default function Diagram() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" className="block w-full h-auto"
      aria-label="How CallMoves works: call audio is transcribed with clock times, prices are checked for abnormal
        minutes against the sector ETF, the 5 minutes of talk before each flagged minute go to Claude, which pulls
        verbatim claims, checks them against the release, and scores the top 5 moments for the replay, guess and
        citation features.">
      <defs>
        <marker id="dg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7"
          orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={PAL.muted} />
        </marker>
      </defs>
      <text x={115} y={22} textAnchor="middle" fontSize={14} fontWeight={600} fill={PAL.muted}>INPUTS</text>
      <text x={375} y={22} textAnchor="middle" fontSize={14} fontWeight={600} fill={PAL.muted}>1 CLOCK</text>
      <text x={645} y={22} textAnchor="middle" fontSize={14} fontWeight={600} fill={PAL.muted}>EACH FLAGGED MINUTE</text>
      <text x={895} y={22} textAnchor="middle" fontSize={14} fontWeight={600} fill={PAL.muted}>THE SITE</text>
      {ARROWS.map((p) => <polyline key={p} points={p} fill="none" stroke={PAL.muted} strokeWidth={1.75}
        markerEnd="url(#dg-arrow)" />)}
      {BOXES.map((b) => (
        <g key={b.lines[0]}>
          <rect x={b.x} y={b.y} width={BW} height={BH} rx={8} fill={TONE[b.tone].fill} stroke={TONE[b.tone].stroke}
            strokeWidth={1.5} />
          {b.n && <>
            <circle cx={b.x} cy={b.y} r={12} fill={TONE[b.tone].stroke} />
            <text x={b.x} y={b.y + 5} textAnchor="middle" fontSize={13} fontWeight={700} fill={PAL.surface}>{b.n}</text>
          </>}
          {b.lines.map((l, i) => <text key={l} x={b.x + BW / 2} y={b.y + 30 + i * 20} textAnchor="middle"
            fontSize={i ? 14 : 16} fontWeight={i ? 400 : 600} fill={i ? PAL.muted : PAL.ink}>{l}</text>)}
        </g>
      ))}
      <rect x={810} y={110} width={180} height={280} rx={10} fill={TONE.out.fill} stroke={TONE.out.stroke}
        strokeWidth={1.5} />
      <text x={900} y={142} textAnchor="middle" fontSize={17} fontWeight={700} fill={PAL.brand}>CallMoves</text>
      {OUT.map(([y, l, b]) => <text key={l} x={b ? 826 : 838} y={y} fontSize={15} fill={PAL.ink}>
        {b ? "• " : ""}{l}</text>)}
    </svg>
  );
}
