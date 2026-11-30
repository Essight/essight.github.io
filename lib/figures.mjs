/*
 * Scatter and multi-day line charts. ```scatter and ```line fences become HTML
 * at build time, in the same script-free way as ```compare.
 * Label offsets are written inline (--shift) from the same geometry the
 * overlap check uses, so the drawn label and the collision box stay aligned.
 */

import yaml from "js-yaml";
import { BuildError } from "./errors.mjs";
import { collapseWhitespace, escapeHtml } from "./text.mjs";

const NUMBER = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,4})?$/;
const SERIES_ID = /^[a-z][a-z0-9-]{0,24}$/;
const FONT = 12.48;
const LABEL_H = 16;
const SCATTER_ASPECT = 2 / 3;
const SCATTER_WIDTHS = [270, 301, 340, 420, 520, 599, 640];

const PLACES = [
  { id: "right", dx: 8, dy: 0, ax: 0, ay: 0.5, cost: 0 },
  { id: "left", dx: -8, dy: 0, ax: 1, ay: 0.5, cost: 0.2 },
  { id: "above", dx: 0, dy: -8, ax: 0.5, ay: 1, cost: 0.35 },
  { id: "above-right", dx: 6, dy: -7, ax: 0, ay: 1, cost: 0.55 },
  { id: "above-left", dx: -6, dy: -7, ax: 1, ay: 1, cost: 0.55 },
  { id: "right-up", dx: 8, dy: -14, ax: 0, ay: 0.5, cost: 0.7 },
  { id: "left-up", dx: -8, dy: -14, ax: 1, ay: 0.5, cost: 0.75 },
  { id: "below", dx: 0, dy: 8, ax: 0.5, ay: 0, cost: 1 },
  { id: "below-right", dx: 6, dy: 7, ax: 0, ay: 0, cost: 1.15 },
  { id: "below-left", dx: -6, dy: 7, ax: 1, ay: 0, cost: 1.15 },
  { id: "raised", dx: 0, dy: -28, ax: 0.5, ay: 1, cost: 1.8 },
  { id: "raised-right", dx: 8, dy: -28, ax: 0, ay: 1, cost: 2 },
  { id: "raised-left", dx: -8, dy: -28, ax: 1, ay: 1, cost: 2 },
];

function fail(kind, message) {
  throw new BuildError(`${kind}：${message}`);
}

function mapping(value, kind, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(kind, `${label} 必须是字段映射`);
  return value;
}

function text(value, kind, label, max) {
  if (typeof value !== "string") fail(kind, `${label} 必须是文本`);
  const normalized = collapseWhitespace(value);
  if (!normalized) fail(kind, `${label} 不能为空`);
  if ([...normalized].length > max) fail(kind, `${label} 过长`);
  if (/[<>]/.test(normalized)) fail(kind, `${label} 不能包含 < 或 >`);
  return normalized;
}

function textList(value, kind, label, { min, max, itemMax }) {
  if (!Array.isArray(value)) fail(kind, `${label} 必须是列表`);
  if (value.length < min || value.length > max) {
    fail(kind, min === max ? `${label} 必须是 ${min} 项` : `${label} 需要 ${min} 到 ${max} 项`);
  }
  return value.map((item, index) => text(item, kind, `${label}[${index}]`, itemMax));
}

function numberString(value, kind, label) {
  if (typeof value !== "string") fail(kind, `${label} 必须是数值`);
  const raw = value.trim();
  if (!NUMBER.test(raw)) fail(kind, `${label} 不是合法数值`);
  return raw;
}

function optionalNumber(value, kind, label, fallback) {
  if (value == null || value === "") return fallback;
  return numberString(value, kind, label);
}

function unitText(value, kind) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") fail(kind, "unit 必须是文本");
  const unit = value.trim();
  if ([...unit].length > 8 || /[<>&"']/.test(unit)) fail(kind, "unit 不合法");
  return unit;
}

function loadYaml(source, kind) {
  let data;
  try {
    data = yaml.load(source, { schema: yaml.FAILSAFE_SCHEMA });
  } catch {
    fail(kind, "无法解析");
  }
  return mapping(data, kind, kind);
}

function assertKeys(spec, allowed, kind) {
  for (const key of Object.keys(spec)) {
    if (!allowed.has(key)) fail(kind, `未知字段 ${key}`);
  }
}

function labelWidth(name) {
  let width = 0;
  for (const ch of name) {
    const code = ch.codePointAt(0);
    if (code > 0xff) width += FONT * 1.08;
    else if (ch >= "0" && ch <= "9") width += FONT * 0.62;
    else if (ch === "-" || ch === " ") width += FONT * 0.36;
    else width += FONT * 0.64;
  }
  return Math.ceil(width + 2);
}

function shiftPart(anchor, delta) {
  const percent = anchor === 0 ? "" : anchor === 1 ? "-100%" : "-50%";
  const px = Number(Math.abs(delta).toFixed(2)).toString();
  if (!percent) return `${delta}px`;
  if (delta === 0) return percent;
  return `calc(${percent} ${delta > 0 ? "+" : "-"} ${px}px)`;
}

function shiftOf(place) {
  return `translate(${shiftPart(place.ax, place.dx)}, ${shiftPart(place.ay, place.dy)})`;
}

function labelBox(place, px, py, width) {
  return {
    x: px + place.dx - place.ax * width,
    y: py + place.dy - place.ay * LABEL_H,
    w: width,
    h: LABEL_H,
  };
}

function overlaps(a, b, pad) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function hitsPoint(box, px, py, radius) {
  const cx = Math.max(box.x, Math.min(px, box.x + box.w));
  const cy = Math.max(box.y, Math.min(py, box.y + box.h));
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy < radius * radius;
}

function inside(box, size) {
  return box.x >= -0.5 && box.y >= -0.5 && box.x + box.w <= size.w + 0.5 && box.y + box.h <= size.h + 0.5;
}

function project(point, size, spec) {
  const px = ((point.x - spec.xmin) / (spec.xmax - spec.xmin)) * size.w;
  const py = (1 - (point.y - spec.ymin) / (spec.ymax - spec.ymin)) * size.h;
  return { px, py };
}

function placeCost(place, point) {
  let cost = place.cost;
  if (point.yPct > 78 && place.id.startsWith("below")) cost += 4;
  if (point.yPct > 90 && (place.id === "right" || place.id === "left" || place.id === "right-up" || place.id === "left-up")) {
    cost += 2.5;
  }
  if (point.yPct < 18 && (place.id.startsWith("above") || place.id.startsWith("raised"))) cost += 4;
  if (point.xPct > 84 && /right/.test(place.id) && !place.id.includes("left")) cost += 3;
  if (point.xPct < 16 && /left/.test(place.id) && !place.id.includes("right")) cost += 3;
  return cost;
}

function layoutFits(points, assignment, count, order, size, spec) {
  const boxes = [];
  for (let step = 0; step < count; step += 1) {
    const index = order[step];
    const place = PLACES.find((item) => item.id === assignment[index]);
    const { px, py } = project(points[index], size, spec);
    const box = labelBox(place, px, py, points[index].width);
    if (!inside(box, size)) return false;
    if (boxes.some((other) => overlaps(box, other, 4))) return false;
    for (const point of points) {
      const pos = project(point, size, spec);
      if (hitsPoint(box, pos.px, pos.py, 8)) return false;
    }
    boxes.push(box);
  }
  return true;
}

function layoutLabels(points, spec) {
  const order = points
    .map((point, index) => ({
      index,
      edge: Math.min(point.xPct, 100 - point.xPct, point.yPct, 100 - point.yPct),
    }))
    .sort((a, b) => a.edge - b.edge)
    .map((item) => item.index);
  const sizes = SCATTER_WIDTHS.map((width) => ({ w: width, h: width * SCATTER_ASPECT }));
  const assignment = new Array(points.length);
  let best = null;
  let bestScore = Infinity;
  let nodes = 0;

  function search(step, score) {
    if (score >= bestScore) return;
    if (nodes > 250000) return;
    nodes += 1;
    if (step === order.length) {
      bestScore = score;
      best = assignment.slice();
      return;
    }
    const index = order[step];
    const ranked = [...PLACES].sort((a, b) => placeCost(a, points[index]) - placeCost(b, points[index]));
    for (const place of ranked) {
      const next = score + placeCost(place, points[index]);
      if (next >= bestScore) continue;
      assignment[index] = place.id;
      const fits = sizes.every((size) => layoutFits(points, assignment, step + 1, order, size, spec));
      if (!fits) continue;
      search(step + 1, next);
    }
  }

  search(0, 0);
  if (!best) fail("散点图", "标签无法避开重叠");
  return best.map((id) => PLACES.find((place) => place.id === id));
}

function percent(part, whole) {
  return `${((part / whole) * 100).toFixed(2)}%`;
}

function tickStep(span) {
  const rough = span / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const err = rough / pow;
  const nice = err <= 1 ? 1 : err <= 2 ? 2 : err <= 2.5 ? 2.5 : err <= 5 ? 5 : 10;
  return nice * pow;
}

function ticks(min, max) {
  const step = tickStep(max - min);
  const count = Math.max(1, Math.round((max - min) / step));
  const values = [];
  for (let index = 0; index <= count; index += 1) {
    const value = min + (index * (max - min)) / count;
    values.push(Math.round(value * 1000) / 1000);
  }
  return values;
}

function tickLabel(value) {
  if (Number.isInteger(value)) return String(value);
  return String(value);
}

function styleOf(entries) {
  return entries.map(([key, value]) => `${key}:${value}`).join(";");
}

function hiddenTable(caption, headers, rows) {
  const head = headers.map((cell) => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const body = rows
    .map((row) => {
      const cells = row
        .map((cell, index) =>
          index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`,
        )
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  return `<div class="sr-only"><table><caption>${escapeHtml(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function yLabels(values, min, max) {
  return values
    .map((value) => {
      const at = (value - min) / (max - min);
      const edge = value === max ? " is-max" : value === min ? " is-min" : "";
      const style = styleOf([["--p", percent(1 - at, 1)]]);
      return `<span class="plot-ylabel${edge}" style="${style}">${escapeHtml(tickLabel(value))}</span>`;
    })
    .join("");
}

function xLabels(items) {
  return items
    .map((item) => {
      const edge = item.p <= 0.005 ? " is-start" : item.p >= 0.995 ? " is-end" : "";
      const style = styleOf([["--p", percent(item.p, 1)]]);
      return `<span class="plot-xlabel${edge}" style="${style}">${escapeHtml(item.label)}</span>`;
    })
    .join("");
}

function gridLines(xTicks, yTicks, minX, maxX, minY, maxY) {
  const horizontal = yTicks
    .filter((value) => value !== minY)
    .map((value) => {
      const at = (value - minY) / (maxY - minY);
      return `<span class="plot-gridline is-y" style="${styleOf([["--p", percent(1 - at, 1)]])}"></span>`;
    });
  const vertical = xTicks
    .filter((value) => value !== minX)
    .map((value) => {
      const at = (value - minX) / (maxX - minX);
      return `<span class="plot-gridline is-x" style="${styleOf([["--p", percent(at, 1)]])}"></span>`;
    });
  return [...horizontal, ...vertical].join("");
}

function scaleText(min, max, unit) {
  return `${tickLabel(min)}–${tickLabel(max)}${unit}`;
}

const SCATTER_KEYS = new Set(["xLabel", "yLabel", "xmin", "xmax", "ymin", "ymax", "unit", "caption", "points"]);
const POINT_KEYS = new Set(["name", "x", "y"]);

export function parseScatter(source) {
  const kind = "散点图";
  const spec = loadYaml(source, kind);
  assertKeys(spec, SCATTER_KEYS, kind);
  const xLabel = text(spec.xLabel, kind, "xLabel", 24);
  const yLabel = text(spec.yLabel, kind, "yLabel", 24);
  const xmin = Number(optionalNumber(spec.xmin, kind, "xmin", "0"));
  const xmax = Number(numberString(spec.xmax ?? "", kind, "xmax"));
  const ymin = Number(optionalNumber(spec.ymin, kind, "ymin", "0"));
  const ymax = Number(numberString(spec.ymax ?? "", kind, "ymax"));
  if (!(xmax > xmin)) fail(kind, "xmax 必须大于 xmin");
  if (!(ymax > ymin)) fail(kind, "ymax 必须大于 ymin");
  const unit = unitText(spec.unit, kind);
  const caption = text(spec.caption, kind, "caption", 240);
  if (!Array.isArray(spec.points)) fail(kind, "points 必须是列表");
  if (spec.points.length < 1 || spec.points.length > 8) fail(kind, "points 需要 1 到 8 个");
  const seen = new Set();
  const points = spec.points.map((item, index) => {
    const label = `points[${index}]`;
    const entry = mapping(item, kind, label);
    assertKeys(entry, POINT_KEYS, kind);
    const name = text(entry.name, kind, `${label}.name`, 16);
    if (seen.has(name)) fail(kind, `${label}.name 重复：${name}`);
    seen.add(name);
    const xText = numberString(entry.x, kind, `${label}.x`);
    const yText = numberString(entry.y, kind, `${label}.y`);
    const x = Number(xText);
    const y = Number(yText);
    if (x < xmin || x > xmax || y < ymin || y > ymax) fail(kind, `${label} 超出刻度`);
    const xPct = ((x - xmin) / (xmax - xmin)) * 100;
    const yPct = (1 - (y - ymin) / (ymax - ymin)) * 100;
    return { name, xText, yText, x, y, xPct, yPct, width: labelWidth(name) };
  });
  return { xLabel, yLabel, xmin, xmax, ymin, ymax, unit, caption, points };
}

function renderScatter(spec) {
  const places = layoutLabels(spec.points, spec);
  const xTicks = ticks(spec.xmin, spec.xmax);
  const yTicks = ticks(spec.ymin, spec.ymax);
  const names = spec.points
    .map((point, index) => {
      const style = styleOf([
        ["--x", percent(point.x - spec.xmin, spec.xmax - spec.xmin)],
        ["--y", percent(spec.ymax - point.y, spec.ymax - spec.ymin)],
        ["--shift", shiftOf(places[index])],
      ]);
      const title = `${point.name} ${spec.xLabel} ${point.xText}，${spec.yLabel} ${point.yText}`;
      return `<span class="plot-dot is-0" style="${styleOf([
        ["--x", percent(point.x - spec.xmin, spec.xmax - spec.xmin)],
        ["--y", percent(spec.ymax - point.y, spec.ymax - spec.ymin)],
      ])}" title="${escapeHtml(title)}"></span><span class="plot-name" style="${style}">${escapeHtml(point.name)}</span>`;
    })
    .join("");
  const xAxis = xLabels(xTicks.map((value) => ({ p: (value - spec.xmin) / (spec.xmax - spec.xmin), label: tickLabel(value) })));
  const caption = `${spec.xLabel}与${spec.yLabel}，横轴 ${scaleText(spec.xmin, spec.xmax, spec.unit)}，纵轴 ${scaleText(spec.ymin, spec.ymax, spec.unit)}`;
  const rows = spec.points.map((point) => [point.name, point.xText, point.yText]);
  const scale = `横轴 ${scaleText(spec.xmin, spec.xmax, spec.unit)} · 纵轴 ${scaleText(spec.ymin, spec.ymax, spec.unit)}`;
  return `<figure class="plot plot-scatter"><div class="plot-legend" aria-hidden="true"><span class="plot-scale">${escapeHtml(scale)}</span></div><div class="plot-chart"><div class="plot-ylabels" aria-hidden="true">${yLabels(yTicks, spec.ymin, spec.ymax)}</div><div class="plot-canvas" aria-hidden="true">${gridLines(xTicks, yTicks, spec.xmin, spec.xmax, spec.ymin, spec.ymax)}${names}</div><div class="plot-xlabels" aria-hidden="true">${xAxis}</div></div>${hiddenTable(caption, ["平台", spec.xLabel, spec.yLabel], rows)}<figcaption class="plot-caption">${escapeHtml(spec.caption)}</figcaption></figure>`;
}

const LINE_KEYS = new Set(["categories", "ticks", "series", "ymin", "ymax", "unit", "caption"]);
const LINE_SERIES_KEYS = new Set(["id", "label", "values"]);

export function parseLine(source) {
  const kind = "折线图";
  const spec = loadYaml(source, kind);
  assertKeys(spec, LINE_KEYS, kind);
  const categories = textList(spec.categories, kind, "categories", { min: 2, max: 16, itemMax: 24 });
  if (new Set(categories).size !== categories.length) fail(kind, "categories 有重复");
  const ymin = Number(optionalNumber(spec.ymin, kind, "ymin", "0"));
  const ymax = Number(numberString(spec.ymax ?? "", kind, "ymax"));
  if (!(ymax > ymin)) fail(kind, "ymax 必须大于 ymin");
  const unit = unitText(spec.unit, kind);
  const caption = text(spec.caption, kind, "caption", 240);
  if (!Array.isArray(spec.ticks)) fail(kind, "ticks 必须是列表");
  const tickNames = textList(spec.ticks, kind, "ticks", { min: 2, max: categories.length, itemMax: 24 });
  if (new Set(tickNames).size !== tickNames.length) fail(kind, "ticks 有重复");
  for (const tick of tickNames) {
    if (!categories.includes(tick)) fail(kind, `ticks 含有未知日期 ${tick}`);
  }
  const ticksOrdered = categories.filter((item) => tickNames.includes(item));
  if (categories.length >= 3) {
    if (ticksOrdered.length >= categories.length) fail(kind, "ticks 不应标出每一个日期");
    if (ticksOrdered[0] !== categories[0] || ticksOrdered.at(-1) !== categories.at(-1)) {
      fail(kind, "ticks 需要包含首尾日期");
    }
  }
  if (!Array.isArray(spec.series)) fail(kind, "series 必须是列表");
  if (spec.series.length < 1 || spec.series.length > 4) fail(kind, "series 需要 1 到 4 个指标");
  const seen = new Set();
  const series = spec.series.map((item, index) => {
    const label = `series[${index}]`;
    const entry = mapping(item, kind, label);
    assertKeys(entry, LINE_SERIES_KEYS, kind);
    if (typeof entry.id !== "string" || !SERIES_ID.test(entry.id)) fail(kind, `${label}.id 只能使用小写英文、数字和连字符`);
    if (seen.has(entry.id)) fail(kind, `${label}.id 重复：${entry.id}`);
    seen.add(entry.id);
    const name = text(entry.label, kind, `${label}.label`, 32);
    if (!Array.isArray(entry.values) || entry.values.length !== categories.length) {
      fail(kind, `${label}.values 须与日期一一对应`);
    }
    const values = entry.values.map((cell, cellIndex) => {
      const raw = numberString(cell, kind, `${label}.values[${cellIndex}]`);
      const numeric = Number(raw);
      if (numeric < ymin || numeric > ymax) fail(kind, `${label}.values[${cellIndex}] 超出刻度`);
      return raw;
    });
    return { id: entry.id, label: name, values };
  });
  return { categories, ticks: ticksOrdered, series, ymin, ymax, unit, caption };
}

function renderLine(spec) {
  const span = spec.ymax - spec.ymin;
  const last = Math.max(1, spec.categories.length - 1);
  const yTicks = ticks(spec.ymin, spec.ymax);
  const polys = spec.series
    .map((series, index) => {
      const points = series.values
        .map((value, valueIndex) => {
          const x = (valueIndex / last) * 100;
          const y = (1 - (Number(value) - spec.ymin) / span) * 100;
          return `${x.toFixed(3)},${y.toFixed(3)}`;
        })
        .join(" ");
      return `<polyline class="plot-line is-${index}" vector-effect="non-scaling-stroke" points="${points}"></polyline>`;
    })
    .join("");
  const marks = spec.categories
    .map((_, index) => `<span class="plot-mark" style="${styleOf([["--x", percent(index, last)]])}"></span>`)
    .join("");
  const dots = spec.series
    .map((series, index) =>
      series.values
        .map((value, valueIndex) => {
          const title = `${spec.categories[valueIndex]} ${series.label} ${value}`;
          const style = styleOf([
            ["--x", percent(valueIndex, last)],
            ["--y", percent(spec.ymax - Number(value), span)],
          ]);
          return `<span class="plot-dot is-${index}" style="${style}" title="${escapeHtml(title)}"></span>`;
        })
        .join(""),
    )
    .join("");
  const xAxis = xLabels(
    spec.categories
      .map((label, index) => ({ label, p: index / last }))
      .filter((item) => spec.ticks.includes(item.label)),
  );
  const keys = spec.series
    .map(
      (series, index) =>
        `<span class="plot-key"><i class="plot-swatch is-${index}"></i>${escapeHtml(series.label)}</span>`,
    )
    .join("");
  const rows = spec.categories.map((label, index) => [label, ...spec.series.map((series) => series.values[index])]);
  const headers = ["日期", ...spec.series.map((series) => series.label)];
  const tableCaption = `${spec.series.map((series) => series.label).join("与")}，刻度 ${scaleText(spec.ymin, spec.ymax, spec.unit)}`;
  return `<figure class="plot plot-line"><div class="plot-legend" aria-hidden="true">${keys}<span class="plot-scale">${escapeHtml(scaleText(spec.ymin, spec.ymax, spec.unit))}</span></div><div class="plot-chart"><div class="plot-ylabels" aria-hidden="true">${yLabels(yTicks, spec.ymin, spec.ymax)}</div><div class="plot-canvas" aria-hidden="true">${gridLines([], yTicks, 0, 1, spec.ymin, spec.ymax)}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${polys}</svg>${marks}${dots}</div><div class="plot-xlabels" aria-hidden="true">${xAxis}</div></div>${hiddenTable(tableCaption, headers, rows)}<figcaption class="plot-caption">${escapeHtml(spec.caption)}</figcaption></figure>`;
}

const FENCE = (name) => new RegExp(`^ {0,3}\`\`\`${name}[ \\t]*\\n([\\s\\S]*?)\\n {0,3}\`\`\`[ \\t]*(?:\\n|$)`);

function fenceExtension({ name, type, parse, render }) {
  const pattern = FENCE(name);
  return {
    name: type,
    level: "block",
    start(src) {
      const index = src.search(new RegExp(`(?:^|\\n) {0,3}\`\`\`${name}(?:[ \\t]*\\n)`));
      return index === -1 ? undefined : index;
    },
    tokenizer(src) {
      if (!new RegExp(`^ {0,3}\`\`\`${name}(?:[ \\t]*\\n|$)`).test(src)) return;
      const match = pattern.exec(src);
      if (!match) fail(name === "scatter" ? "散点图" : "折线图", "代码块没有结束");
      if (match[1].length > 20000) fail(name === "scatter" ? "散点图" : "折线图", "内容过长");
      return {
        type,
        raw: match[0],
        spec: parse(match[1]),
      };
    },
    renderer(token) {
      return `${render(token.spec)}\n`;
    },
  };
}

export function scatterChartExtension() {
  return fenceExtension({
    name: "scatter",
    type: "scatterChart",
    parse: parseScatter,
    render: renderScatter,
  });
}

export function lineChartExtension() {
  return fenceExtension({
    name: "line",
    type: "lineChart",
    parse: parseLine,
    render: renderLine,
  });
}
