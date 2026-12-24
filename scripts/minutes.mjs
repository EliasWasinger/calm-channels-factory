// GitHub minutes used by this repo this month (each job rounded up, as GitHub bills). Writes out/minutes.json, which goes into
// docs/status.json. Prints how many are left of this repo's share, and fails when a scheduled run would go over it.
//   node scripts/minutes.mjs [share=400]
import { execFileSync } from "node:child_process"; import fs from "node:fs";
const share = +(process.argv[2] || 400), repo = process.env.GITHUB_REPOSITORY, month = new Date().toISOString().slice(0, 7);
const gh = (...a) => execFileSync("gh", ["api", "--paginate", ...a], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
let used = 0; for (const id of gh(`repos/${repo}/actions/runs?created=>=${month}-01&per_page=100`, "-q", ".workflow_runs[].id")) for (const s of gh(`repos/${repo}/actions/runs/${id}/jobs`, "-q", '.jobs[]|select(.completed_at and .conclusion!="skipped")|((.completed_at|fromdate)-(.started_at|fromdate))')) used += Math.max(0, Math.ceil(s / 60));
fs.mkdirSync("out", { recursive: true }); fs.writeFileSync("out/minutes.json", JSON.stringify({ month, used, share })); console.log(`${used} of ${share} minutes used in ${month}`);
if (used > share - 15) { console.log("::error::this repo reached its share of the free minutes"); process.exit(1); }
