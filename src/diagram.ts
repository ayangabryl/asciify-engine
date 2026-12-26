/**
 * asciify-engine/diagram: text diagrams that line up. Boxes, tables and trees measured by the columns their characters take
 * (CJK and emoji take two), and `fixDiagram`, which lines up a box-drawing diagram whose edges wander, as AI-drawn ones do.
 * No DOM and no dependencies: Node, workers, edge runtimes and the browser.
 */
export { box, table, tree, BORDERS } from './diagram/draw';
export type { BorderStyle, Align, BoxOptions, TableOptions, TreeInput, TreeOptions } from './diagram/draw';
export { fixDiagram } from './diagram/fix';
export type { FixResult } from './diagram/fix';
export { textWidth, graphemes, graphemeWidth, padTo, wrap } from './diagram/width';
export { sparkline, brailleChart, barChart } from './diagram/charts';
export type {
  ChartColor,
  SparklineOptions,
  BrailleSeries,
  BrailleChartOptions,
  BarChartItem,
  BarChartOptions,
} from './diagram/charts';
