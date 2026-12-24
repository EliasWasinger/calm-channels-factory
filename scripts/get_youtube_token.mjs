// One-time YouTube OAuth helper (Node 18+, no dependencies).
// Usage, from the repo folder in YOUR terminal:  node scripts/get_youtube_token.mjs path/to/client_secret.json
// It opens Google's consent page, then stores YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and
// YOUTUBE_REFRESH_TOKEN as GitHub Actions secrets through the gh CLI. Nothing secret is printed.
import fs from "node:fs";
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";

const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

const fail = (msg) => { console.error(`\nERROR: ${msg}\n`); process.exit(1); };

// The secrets go to the repository this script lives in, whatever folder it is run from.
const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let repo;
try {
  repo = execFileSync("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"],
    { cwd: repoDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
} catch (e) {
  const why = String(e.stderr || e.message);
  if (e.code === "ENOENT") fail("GitHub CLI (gh) is not installed or not in PATH.");
  if (/auth login|not logged/i.test(why)) fail("GitHub CLI is not signed in. Run:  gh auth login   and try again.");
  fail(`Could not find the GitHub repository of ${repoDir}: ${why.trim()}`);
}

const file = process.argv[2] || "client_secret.json";
if (!fs.existsSync(file)) fail(`File not found: ${path.resolve(file)}\nPass the full path of the client JSON you downloaded, in quotes if it has spaces.`);
let raw;
try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch { fail(`${file} is not valid JSON. Download the OAuth client JSON again.`); }
const client = raw.installed || raw.web;
if (!client?.client_id || !client?.client_secret) fail(`${file} is not an OAuth client JSON (expected an "installed" Desktop client).`);
if (raw.web) console.log("Note: this is a Web client. A Desktop client is recommended; if Google shows redirect_uri_mismatch, create a Desktop client.");
console.log(`Secrets will be saved in GitHub repository ${repo}.`);

function setSecret(name, value) {
  execFileSync("gh", ["secret", "set", name, "--repo", repo], { input: value, stdio: ["pipe", "inherit", "inherit"] });
}

const state = crypto.randomBytes(16).toString("hex");
const verifier = crypto.randomBytes(48).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/callback") { res.writeHead(404).end(); return; }
  if (url.searchParams.get("error")) {
    const err = url.searchParams.get("error");
    res.writeHead(400).end(`Google returned: ${err}. See the terminal.`); server.close();
    console.error(`\nERROR: Google returned "${err}".` + (err === "access_denied"
      ? " If the app is in Testing, add your Gmail AND the channel's brand-account address as test users, or publish the app to production." : ""));
    process.exitCode = 1; return;
  }
  if (url.searchParams.get("state") !== state || !url.searchParams.get("code")) {
    res.writeHead(400).end("Invalid OAuth response."); server.close(); process.exitCode = 1; return;
  }
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: url.searchParams.get("code"),
        client_id: client.client_id,
        client_secret: client.client_secret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    const token = await tokenRes.json();
    if (!token.refresh_token) throw new Error(`No refresh token returned (${token.error || tokenRes.status})`);
    setSecret("YOUTUBE_CLIENT_ID", client.client_id);
    setSecret("YOUTUBE_CLIENT_SECRET", client.client_secret);
    setSecret("YOUTUBE_REFRESH_TOKEN", token.refresh_token);
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("Done. You can close this tab.");
    console.log("Saved YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and YOUTUBE_REFRESH_TOKEN as GitHub secrets.");
    console.log("You can now delete the client_secret JSON file from your disk.");
  } catch (err) {
    res.writeHead(500).end("Failed, see the terminal.");
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});

let redirectUri;
server.listen(0, "127.0.0.1", () => {
  redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  console.log("Opening Google consent page. Sign in with the account that owns the new channel and pick that channel.");
  const opener = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", auth.toString()]]
    : process.platform === "darwin" ? ["open", [auth.toString()]] : ["xdg-open", [auth.toString()]];
  console.log(`If no browser opens, visit:
${auth}`);
  spawn(opener[0], opener[1], { stdio: "ignore", detached: true }).unref();
});
