import type { Honour } from "@/lib/project-labels";

// Hand-typed: not on the LinkedIn snapshot. Newest win; parseHonours() output is appended after it.
export const LATEST_WIN: Honour = {
  place: "3rd",
  event: "YC Make Something Agents Want",
  when: "Nov 2026",
  at: "2026-11-01",
  text: "YC Make Something Agents Want - 3rd place",
};

export type Contribution = { repo: string; what: string; merged?: false; prs: { n: number; url: string }[] };

// PRs by i098 in repos i098 does not own, checked against GitHub on 2026-11-30.
// merged: false marks PRs GitHub shows closed but Meta's import bot landed upstream (pyrefly); not counted as GitHub-merged.
const pr = (repo: string, n: number) => ({ n, url: `https://github.com/${repo}/pull/${n}` });
export const OPEN_SOURCE: Contribution[] = [
  { repo: "meta/jscodeshift", what: "insertBefore/After on exported declarations", prs: [pr("meta/jscodeshift", 748)] },
  { repo: "NVIDIA/earth2studio", what: "Aurora 1.5 tp1h/sf1h double log untransform", prs: [pr("NVIDIA/earth2studio", 1245)] },
  { repo: "openai/codex-security", what: "yaml errors, non-ASCII paths, history counts", prs: [1613, 1791, 2751].map((n) => pr("openai/codex-security", n)) },
  { repo: "pyrefly-org/pyrefly", what: "errors-config docs, overloaded __new__ fix", merged: false, prs: [5195, 5465].map((n) => pr("pyrefly-org/pyrefly", n)) },
  { repo: "tursodatabase/turso", what: "query-planner fixes", prs: [9781, 9789, 9804].map((n) => pr("tursodatabase/turso", n)) },
  { repo: "tailwindlabs/tailwindcss", what: "Bun 1.4 for signed macOS binaries", prs: [pr("tailwindlabs/tailwindcss", 20578)] },
  { repo: "apple/container", what: "log following on an empty log", prs: [pr("apple/container", 2377)] },
];
