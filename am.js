// SVG -> Alight Motion scene XML. Port of am_converter.py, same output format.
const TOKEN = /[MmLlHhVvCcSsQqTtZzAa]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function attrsOf(tag) {
  const a = {};
  const re = /([\w:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(tag))) a[m[1]] = m[2];
  return a;
}

function parseViewBox(svg) {
  const tag = svg.match(/<svg\b[^>]*>/i);
  if (!tag) throw new Error("no <svg> element found");
  const a = attrsOf(tag[0]);
  if (a.viewBox) {
    const [x, y, w, h] = a.viewBox.trim().split(/[\s,]+/).map(Number);
    return { x, y, w, h };
  }
  const w = parseFloat(a.width) || 0;
  const h = parseFloat(a.height) || 0;
  if (w <= 0 || h <= 0) throw new Error("SVG has no viewBox or usable width/height");
  return { x: 0, y: 0, w, h };
}

function fillOf(a) {
  if (a.fill) return a.fill;
  const m = (a.style || "").match(/fill\s*:\s*([^;]+)/);
  return m ? m[1].trim() : "#000000";
}

function toArgb(color, opacity = 1) {
  color = color.trim().toLowerCase();
  if (color === "none" || color === "transparent") return null;
  let rgb = null;
  if (color.startsWith("#")) {
    let h = color.slice(1);
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (h.length === 8) h = h.slice(2); // #AARRGGBB input
    rgb = h.slice(0, 6);
  } else {
    const m = color.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
    if (m) rgb = m.slice(1).map((v) => (+v).toString(16).padStart(2, "0")).join("");
  }
  if (!rgb || rgb.length !== 6) rgb = "000000";
  const alpha = Math.max(0, Math.min(255, Math.round(opacity * 255)));
  return "#" + alpha.toString(16).padStart(2, "0") + rgb;
}

function quadToCubic(p0, q, p) {
  return [
    "C",
    [p0[0] + (2 / 3) * (q[0] - p0[0]), p0[1] + (2 / 3) * (q[1] - p0[1])],
    [p[0] + (2 / 3) * (q[0] - p[0]), p[1] + (2 / 3) * (q[1] - p[1])],
    p,
  ];
}

// Returns absolute segments in SVG coordinates.
function parsePath(d) {
  const items = d.match(TOKEN) || [];
  const segs = [];
  let cur = [0, 0], start = [0, 0];
  let lastC2 = null, lastQ = null, cmd = null, i = 0;

  const nums = (n) => {
    const v = [];
    for (let k = 0; k < n; k++) {
      const t = items[i++];
      if (t === undefined || /[A-Za-z]/.test(t)) throw new Error("malformed path data");
      v.push(parseFloat(t));
    }
    return v;
  };

  while (i < items.length) {
    const tok = items[i];
    if (/^[A-Za-z]$/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === "Z" || cmd === "z") {
        segs.push(["Z"]);
        cur = start;
        lastC2 = lastQ = null;
        continue;
      }
    }
    if (!cmd) throw new Error("path data does not start with a command");

    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toUpperCase();
    const ox = rel ? cur[0] : 0;
    const oy = rel ? cur[1] : 0;

    if (c === "M" || c === "L") {
      const [x, y] = nums(2);
      const p = [x + ox, y + oy];
      if (c === "M") {
        segs.push(["M", p]);
        start = p;
        cmd = rel ? "l" : "L"; // extra pairs after M are lineto
      } else {
        segs.push(["L", p]);
      }
      cur = p;
      lastC2 = lastQ = null;
    } else if (c === "H") {
      const [x] = nums(1);
      const p = [x + ox, cur[1]];
      segs.push(["L", p]);
      cur = p;
      lastC2 = lastQ = null;
    } else if (c === "V") {
      const [y] = nums(1);
      const p = [cur[0], y + oy];
      segs.push(["L", p]);
      cur = p;
      lastC2 = lastQ = null;
    } else if (c === "C") {
      const [x1, y1, x2, y2, x, y] = nums(6);
      const c1 = [x1 + ox, y1 + oy], c2 = [x2 + ox, y2 + oy], p = [x + ox, y + oy];
      segs.push(["C", c1, c2, p]);
      cur = p; lastC2 = c2; lastQ = null;
    } else if (c === "S") {
      const [x2, y2, x, y] = nums(4);
      const c1 = lastC2 ? [2 * cur[0] - lastC2[0], 2 * cur[1] - lastC2[1]] : cur;
      const c2 = [x2 + ox, y2 + oy], p = [x + ox, y + oy];
      segs.push(["C", c1, c2, p]);
      cur = p; lastC2 = c2; lastQ = null;
    } else if (c === "Q") {
      const [qx, qy, x, y] = nums(4);
      const q = [qx + ox, qy + oy], p = [x + ox, y + oy];
      segs.push(quadToCubic(cur, q, p));
      cur = p; lastQ = q; lastC2 = null;
    } else if (c === "T") {
      const [x, y] = nums(2);
      const q = lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
      const p = [x + ox, y + oy];
      segs.push(quadToCubic(cur, q, p));
      cur = p; lastQ = q; lastC2 = null;
    } else if (c === "A") {
      const v = nums(7); // arc approximated as a straight line to the endpoint
      const p = [v[5] + ox, v[6] + oy];
      segs.push(["L", p]);
      cur = p; lastC2 = lastQ = null;
    } else {
      throw new Error(`unsupported path command ${cmd}`);
    }
  }
  return segs;
}

function formatPath(segs, tx, ty, s) {
  const pt = (p) => [p[0] * s + tx, p[1] * s + ty];
  const f = (v) => v.toFixed(3);
  return segs
    .map((seg) => {
      if (seg[0] === "Z") return "Z";
      if (seg[0] === "M" || seg[0] === "L") {
        const [x, y] = pt(seg[1]);
        return `${seg[0]} ${f(x)} ${f(y)}`;
      }
      const [x1, y1] = pt(seg[1]), [x2, y2] = pt(seg[2]), [x, y] = pt(seg[3]);
      return `C ${f(x1)} ${f(y1)}, ${f(x2)} ${f(y2)}, ${f(x)} ${f(y)}`;
    })
    .join(" ");
}

function escapeXml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

export function buildProject(svg, canvas = 1080, fps = 60, durationMs = 2015) {
  const vb = parseViewBox(svg);
  const scale = canvas / Math.max(vb.w, vb.h);
  const ox = (canvas - vb.w * scale) / 2 - vb.x * scale;
  const oy = (canvas - vb.h * scale) / 2 - vb.y * scale;
  const center = canvas / 2;

  const shapes = [];
  let index = 0;
  const pathTags = svg.match(/<path\b[^>]*>/gi) || [];
  for (const tag of pathTags) {
    const a = attrsOf(tag);
    if (!a.d) continue;
    let op = a["fill-opacity"] !== undefined ? parseFloat(a["fill-opacity"]) : 1;
    if (Number.isNaN(op)) op = 1;
    const color = toArgb(fillOf(a), op);
    if (color === null) continue;
    const segs = parsePath(a.d);
    if (!segs.length) continue;

    const pathD = formatPath(segs, ox - center, oy - center, scale);
    const shapeId = 1797602366312000 + index;
    const label = escapeXml(a.id || `path ${index}`);
    shapes.push(
      `  <shape id="${shapeId}" label="${label}" startTime="0" endTime="${durationMs}" fillType="color" mediaFillMode="fill">\n` +
        `    <transform>\n` +
        `      <location value="${center.toFixed(6)},${center.toFixed(6)},0.000000" />\n` +
        `    </transform>\n` +
        `    <fillColor value="${color}" />\n` +
        `    <path d="${pathD}" />\n` +
        `  </shape>`
    );
    index++;
  }

  const header =
    `<?xml version='1.0' encoding='UTF-8' ?>\n` +
    `<scene title="converted trace" width="${canvas}" height="${canvas}" exportWidth="${canvas}" exportHeight="${canvas}" ` +
    `precompose="dynamicResolution" bgcolor="#ff000000" totalTime="${durationMs}" fps="${fps}" retime="freeze" retimeAdaptFPS="false">`;
  const body = shapes.join("\n");
  const xml = header + (body ? "\n" + body : "") + "\n</scene>";
  return { xml, count: index };
}
