import { buildProject } from "../lib/am.js";

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_EXT = ["png", "jpg", "jpeg", "webp"];
const VECTORIZER_URL = "https://api.vectorizer.ai/api/v1/vectorize";

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function onRequestPost({ request, env }) {
  try {
    const form = await request.formData();
    const file = form.get("image");
    if (!file || typeof file === "string") {
      return json({ error: "Upload a PNG, JPG or WEBP image." }, 400);
    }
    const ext = (file.name || "").split(".").pop().toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      return json({ error: "Upload a PNG, JPG or WEBP image." }, 400);
    }
    if (file.size > MAX_BYTES) {
      return json({ error: "Image is too large (max 15 MB)." }, 413);
    }
    if (!env.VECTORIZER_API_ID || !env.VECTORIZER_API_SECRET) {
      return json({ error: "Server is missing Vectorizer.AI credentials." }, 500);
    }

    const canvas = parseInt(form.get("canvas"), 10) || 1080;
    const fps = parseInt(form.get("fps"), 10) || 60;

    const upstream = new FormData();
    upstream.append("image", file, file.name);
    upstream.append("output.file_format", "svg");

    const auth = "Basic " + btoa(`${env.VECTORIZER_API_ID}:${env.VECTORIZER_API_SECRET}`);
    const r = await fetch(VECTORIZER_URL, {
      method: "POST",
      headers: { Authorization: auth },
      body: upstream,
    });
    if (!r.ok) {
      const detail = (await r.text()).slice(0, 300);
      return json({ error: `Vectorizer.AI error ${r.status}: ${detail}` }, 502);
    }

    const svg = await r.text();
    const { xml, count } = buildProject(svg, canvas, fps);
    return json({ svg, xml, paths: count });
  } catch (e) {
    return json({ error: `Conversion failed: ${e.message}` }, 500);
  }
}
