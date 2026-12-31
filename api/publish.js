// Vercel Edge Function: auto-publish a `.figcraft` file back to GitHub so Vercel auto-redeploys.
// Endpoint: POST /api/publish
// Body: { file: "projects/PAIISOL-Service-Hub-r49.figcraft", base64: "...", message?: "..." }
// Env required: GITHUB_TOKEN (fine-grained PAT or classic PAT with `contents:write` on arifariow/MyFigcraft)
// Optional env: GITHUB_REPO (default arifariow/MyFigcraft), GITHUB_BRANCH (default main), PUBLISH_SECRET (optional; if set, client must send `Authorization: Bearer <secret>`)
// Runtime: Edge (no npm deps)

export const config = { runtime: "edge" };

const ALLOWED_PREFIXES = ["projects/"];

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export default async function handler(request) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed (POST only)" }, 405);
  }
  const token = process.env.GITHUB_TOKEN || "";
  const repo = process.env.GITHUB_REPO || "arifariow/MyFigcraft";
  const branch = process.env.GITHUB_BRANCH || "main";
  const secret = process.env.PUBLISH_SECRET || "";

  if (!token) {
    return jsonResponse({ ok: false, error: "GITHUB_TOKEN belum di-set di environment Vercel" }, 500);
  }
  if (secret) {
    const auth = request.headers.get("authorization") || "";
    if (auth !== `Bearer ${secret}`) {
      return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
    }
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: "Body harus JSON" }, 400);
  }
  const file = String(body.file || "").replace(/^\/+/, "");
  const base64 = String(body.base64 || "");
  const message = String(body.message || `Auto-save: update ${file}`).slice(0, 200);

  if (!file || !ALLOWED_PREFIXES.some((p) => file.startsWith(p))) {
    return jsonResponse({ ok: false, error: "file harus di bawah projects/ (mis. projects/PAIISOL-Service-Hub-r49.figcraft)" }, 400);
  }
  if (!base64) {
    return jsonResponse({ ok: false, error: "base64 kosong" }, 400);
  }

  const apiBase = `https://api.github.com/repos/${repo}/contents/${encodeURIComponent(file).replace(/%2F/g, "/")}`;
  const headers = {
    Authorization: `token ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "myfigcraft-autosave",
  };

  try {
    // 1) Get current SHA (needed for update; 404 means create)
    let sha = null;
    const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.status === 200) {
      const meta = await getRes.json();
      sha = meta.sha || null;
    } else if (getRes.status !== 404) {
      const text = await getRes.text();
      return jsonResponse({ ok: false, error: `GitHub GET ${getRes.status}: ${text.slice(0, 200)}` }, 502);
    }

    // 2) Put new contents
    const putBody = { message, content: base64, branch };
    if (sha) putBody.sha = sha;
    const putRes = await fetch(apiBase, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(putBody),
    });
    if (!putRes.ok) {
      const text = await putRes.text();
      return jsonResponse({ ok: false, error: `GitHub PUT ${putRes.status}: ${text.slice(0, 300)}` }, 502);
    }
    const result = await putRes.json();
    return jsonResponse({
      ok: true,
      file,
      branch,
      sha: result?.content?.sha || null,
      commit: result?.commit?.sha || null,
      html_url: result?.content?.html_url || null,
    });
  } catch (e) {
    return jsonResponse({ ok: false, error: String(e?.message || e) }, 500);
  }
}
