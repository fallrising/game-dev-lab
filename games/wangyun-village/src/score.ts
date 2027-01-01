// 〈井上弦〉。起手是井繩的一提、一頓，再高五度收緊。六撥為一句。
// 弦音（MIDI）、到下一撥的拍數、力度、起手離目標幾個半音（正為上滑）、留音比例。
type Stroke = readonly [number, number, number, number?, number?];
type Line = readonly Stroke[];
interface Air {
  beat: number;      // 每拍秒數
  lead: number;      // 先聽環境幾秒
  gap: number;       // 句間留白，秒
  bright: number;    // 右手離琴橋越近，音越亮
  lines: readonly Line[];
}

const lift: Line = [
  [50, .75, .84, 0, .71], [57, .35, .59], [60, 2.1, .93, 1.4],
  [62, .5, .71], [57, 1.4, .84, -.48, .68], [55, 2.9, .72, .65],
];
const wake: Line = [
  [57, 1.6, .81], [62, .3, .48], [64, .72, .89, .8],
  [60, .44, .6], [55, 1.86, .78, .8, .68], [50, 2.6, .87],
];
const mist: Line = [
  [45, 1.9, .83], [52, 1.25, .69, -.65], [55, .27, .46],
  [57, 1.78, .8, 1.1], [60, .75, .57], [62, 2.7, .68, .41],
];
const market: Line = [
  [62, .7, .78, 0, .6], [62, .3, .55], [67, 1.3, .95, 1],
  [64, .35, .59], [60, .68, .71, 0, .75], [57, 2.2, .88, -.74],
];
const teacup: Line = [
  [55, .6, .81], [60, 1.55, .85, .52, .7], [64, .32, .57],
  [62, .68, .7, -.77], [55, .45, .53], [57, 2.5, .81, .3],
];
const eaves: Line = [
  [69, .34, .55], [67, .72, .65, -.44, .74], [62, 1.45, .78],
  [64, .41, .51], [60, 1.58, .72, -.74, .6], [52, 2.25, .73],
];
const bridge: Line = [
  [50, 1, .69], [57, 2, .77, .62, .71], [52, .56, .52],
  [50, .89, .64, -.5], [43, 1.5, .78], [45, 2.5, .66, 1.2],
];
const hearth: Line = [
  [45, .75, .85, 0, .52], [45, .74, .61, 0, .5], [52, 1.6, .9],
  [55, .21, .46], [57, 1.4, .79, 1.4], [50, 2.3, .93, -.75],
];
const ascent: Line = [
  [48, 1.27, .85], [55, .34, .64], [57, .7, .86, .61],
  [62, 1.8, .94, 1.65], [64, .53, .62], [69, 2.5, .76, .55],
];
const ledge: Line = [
  [64, 1.67, .85], [62, .67, .61], [57, .33, .48],
  [55, 1.34, .9, -1.3], [48, .67, .61], [50, 2.3, .86, 1.1],
];
// 短截弦與長按弦交替，出劍前空半拍。頭目先以低弦重撥，句尾拉開。
const step: Line = [
  [50, .75, .96, 0, .52], [57, .25, .58], [60, 1, .94, .86],
  [57, .5, .73, 0, .65], [50, .5, .65], [52, 1.5, .9, .55, .77],
];
const flash: Line = [
  [64, .5, .81], [62, .5, .68], [55, 1.5, .94, -.82],
  [57, .75, .87, 0, .55], [60, .25, .6], [62, 1.5, .99, .93],
];
const parry: Line = [
  [57, .5, .85, 0, .78], [52, .5, .75], [50, .5, .96],
  [45, 1, 1, 0, .65], [55, 1, .75, 1], [52, 1, .87, -.6],
];
const draw: Line = [
  [38, .75, 1, 0, .72], [38, .25, .73], [45, .5, .91],
  [48, .5, .74], [50, 1, .97, 1.3], [57, 1.5, .94, .48, .6],
];
const turn: Line = [
  [62, .5, .87], [60, .5, .82], [57, .5, .72],
  [52, .5, .67], [50, .5, .8], [43, 2, 1, -.91],
];
const oath: Line = [
  [50, .7, .82], [57, .3, .6], [60, 1.7, .93, 1],
  [62, .7, .8], [69, .3, .6], [72, 2.4, .84, 1],
];
const clear: Line = [
  [55, 1.15, .79], [60, .34, .56], [62, 1.16, .8, .79],
  [67, 1.33, .92, .48], [64, .52, .66], [62, 2.5, .79, -.38],
];
const hold: Line = [
  [45, 1.3, .84], [52, 1.7, .77], [55, .5, .63, .55],
  [50, 1.5, .78, -.51, .7], [45, .75, .61], [38, 2.5, .87],
];

export const AIRS: Record<string, Air> = {
  title:   { beat: .76, lead: 1.8, gap:  3.1, bright: .52, lines: [lift, wake, mist, clear] },
  dawn:    { beat: .91, lead: 2.1, gap: 12, bright: .38, lines: [mist, lift, wake] },
  village: { beat: .65, lead: 2.3, gap:  9, bright: .56, lines: [market, wake, teacup, lift] },
  rain:    { beat: .88, lead: 2.5, gap: 14, bright: .42, lines: [eaves, bridge, wake] },
  night:   { beat: 1.1, lead: 3.0, gap: 18, bright: .28, lines: [bridge, mist, hold] },
  inn:     { beat: .73, lead: 2.1, gap: 13, bright: .44, lines: [teacup, market, wake] },
  forge:   { beat: .74, lead: 3.4, gap: 17, bright: .32, lines: [hearth, hold, lift] },
  mason:   { beat: .82, lead: 2.7, gap: 14, bright: .48, lines: [hearth, ledge, mist] },
  shrine:  { beat: 1.2, lead: 3.3, gap: 24, bright: .26, lines: [hold, wake] },
  trail:   { beat: .91, lead: 2.4, gap: 12, bright: .5, lines: [ascent, ledge, eaves, lift] },
  fight:   { beat: .44, lead: .48, gap: .85, bright: .67, lines: [step, parry, flash, turn, step, flash, parry] },
  boss:    { beat: .39, lead: .74, gap: .5, bright: .74, lines: [draw, turn, step, flash, draw, parry, turn, flash] },
  broken:  { beat: .81, lead: 1.6, gap:  4, bright: .58, lines: [clear, lift, ascent, wake] },
  guard:   { beat: .97, lead: 1.9, gap:  6, bright: .3, lines: [hold, ledge, bridge] },
  oath:    { beat: .72, lead: 1.6, gap:  4, bright: .49, lines: [oath, teacup, clear, wake] },
};
