// Vercel Serverless Function (Node runtime — most compatible): auto-publish a `.figcraft` file back to GitHub.
// Endpoint: POST /api/publish
// Body: { file: "projects/PAIISOL-Service-Hub-r49.figcraft", base64: "...", message?: "..." }
// Env required: GITHUB_TOKEN (fine-grained/classic PAT with contents:write)
// Optional env: GITHUB_REPO (default arifariow/MyFigcraft), GITHUB_BRANCH (default main), PUBLISH_SECRET

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed (POST only)" });
    return;
  }
  const token = process.env.GITHUB_TOKEN || "";
  const repo = process.env.GITHUB_REPO || "arifariow/MyFigcraftShows";
  const branch = process.env.GITHUB_BRANCH || "main";
  const secret = process.env.PUBLISH_SECRET || "";

  if (!token) {
    res.status(500).json({ ok: false, error: "GITHUB_TOKEN belum di-set di environment Vercel" });
    return;
  }
  if (secret) {
    const auth = req.headers["authorization"] || "";
    if (auth !== `Bearer ${secret}`) {
      res.status(401).json({ ok: false, error: "Unauthorized" });
      return;
    }
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  if (!body || typeof body !== "object") {
    res.status(400).json({ ok: false, error: "Body harus JSON" });
    return;
  }
  const file = String(body.file || "").replace(/^\/+/, "");
  const base64 = String(body.base64 || "");
  const message = String(body.message || `Auto-save: update ${file}`).slice(0, 200);

  if (!file || !file.startsWith("projects/")) {
    res.status(400).json({ ok: false, error: "file harus di bawah projects/ (mis. projects/PAIISOL-Service-Hub-r49.figcraft)" });
    return;
  }
  if (!base64) {
    res.status(400).json({ ok: false, error: "base64 kosong" });
    return;
  }

  const apiBase = `https://api.github.com/repos/${repo}/contents/${file.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Authorization: `token ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "myfigcraft-autosave",
  };

  try {
    let sha = null;
    const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.status === 200) {
      const meta = await getRes.json();
      sha = meta.sha || null;
    } else if (getRes.status !== 404) {
      const text = await getRes.text();
      res.status(502).json({ ok: false, error: `GitHub GET ${getRes.status}: ${text.slice(0, 200)}` });
      return;
    }

    const putBody = { message, content: base64, branch };
    if (sha) putBody.sha = sha;
    const putRes = await fetch(apiBase, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(putBody),
    });
    if (!putRes.ok) {
      const text = await putRes.text();
      res.status(502).json({ ok: false, error: `GitHub PUT ${putRes.status}: ${text.slice(0, 300)}` });
      return;
    }
    const result = await putRes.json();
    res.status(200).json({
      ok: true,
      file,
      branch,
      sha: (result.content && result.content.sha) || null,
      commit: (result.commit && result.commit.sha) || null,
      html_url: (result.content && result.content.html_url) || null,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  }
};
