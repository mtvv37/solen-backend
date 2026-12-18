// Markdown tables for docs/TRAFFIC_THRESHOLD.md, from the JSON written by run-simulation.ts.
// Usage: node scripts/simulation-tables.mjs grid.json [hourly-v1.json hourly-v2.json]
// The numbers in the doc are pasted from this output, never typed by hand.

import { readFileSync } from "node:fs";

const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const pct = (x) => `${Math.round(x * 100)} %`;
const fmt = (n) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");
const day = (d) => (d === null ? "jamais" : `${Math.round(d)} j`);

function gridTables(grid) {
  const cells = grid.cells;
  const monthly = [...new Set(cells.map((c) => c.monthly))].sort((a, b) => a - b);
  const bases = [...new Set(cells.map((c) => c.base))].sort((a, b) => a - b);
  const find = (m, b, l) => cells.find((c) => c.monthly === m && c.base === b && Math.abs(c.lift - l) < 1e-9);
  const out = [];
  for (const lift of [0.2, 0.1, 0.05]) {
    out.push(`\n**Vraie hausse de ${Math.round(lift * 100)} %** : part des tests qui trouvent le gagnant en 28 jours (délai médian)\n`);
    out.push(`| Visiteurs du test / mois | ${bases.map((b) => `${pct(b)} de base`).join(" | ")} |`);
    out.push(`|---|${bases.map(() => "---").join("|")}|`);
    for (const m of monthly) {
      out.push(`| ${fmt(m)} | ${bases.map((b) => { const c = find(m, b, lift); return c ? `${pct(c.by28.winner)} (${day(c.medianWinnerDay)})` : "-"; }).join(" | ")} |`);
    }
  }
  out.push(`\n**Aucun effet réel** : part des tests qui concluent quand même, en 28 jours\n`);
  out.push(`| Visiteurs du test / mois | ${bases.map((b) => `${pct(b)} de base : faux gagnant / fausse alerte`).join(" | ")} |`);
  out.push(`|---|${bases.map(() => "---").join("|")}|`);
  for (const m of monthly) {
    out.push(`| ${fmt(m)} | ${bases.map((b) => { const c = find(m, b, 0); return c ? `${pct(c.by28.winner)} / ${pct(c.by28.harmful)}` : "-"; }).join(" | ")} |`);
  }
  out.push(`\n**Vraie baisse de 10 %** : part des tests arrêtés par le garde-fou en 28 jours\n`);
  out.push(`| Visiteurs du test / mois | ${bases.map((b) => `${pct(b)} de base`).join(" | ")} |`);
  out.push(`|---|${bases.map(() => "---").join("|")}|`);
  for (const m of monthly) {
    out.push(`| ${fmt(m)} | ${bases.map((b) => { const c = find(m, b, -0.1); return c ? pct(c.by28.harmful) : "-"; }).join(" | ")} |`);
  }
  out.push(`\n**Tests toujours en cours après 28 jours** (minimums de visiteurs ou de conversions pas atteints), aucun effet réel\n`);
  out.push(`| Visiteurs du test / mois | ${bases.map((b) => `${pct(b)} de base : à 28 j / à ${grid.horizonDays} j`).join(" | ")} |`);
  out.push(`|---|${bases.map(() => "---").join("|")}|`);
  for (const m of monthly) {
    out.push(`| ${fmt(m)} | ${bases.map((b) => { const c = find(m, b, 0); return c ? `${pct(c.by28.still_collecting)} / ${pct(c.byHorizon.still_collecting)}` : "-"; }).join(" | ")} |`);
  }
  return out.join("\n");
}

function hourlyTable(v1, v2) {
  const out = [];
  out.push(`| Visiteurs du test / mois | Vrai effet | Règle d'avant : gagnant / arrêt | Règle actuelle : gagnant / arrêt |`);
  out.push(`|---|---|---|---|`);
  const key = (c) => `${c.monthly}|${c.lift}`;
  const after = new Map(v2.cells.map((c) => [key(c), c]));
  const sorted = [...v1.cells].sort((a, b) => a.monthly - b.monthly || b.lift - a.lift);
  for (const c of sorted) {
    const n = after.get(key(c));
    const effect = c.lift === 0 ? "aucun" : `${c.lift > 0 ? "+" : ""}${Math.round(c.lift * 100)} %`;
    out.push(`| ${fmt(c.monthly)} | ${effect} | ${pct(c.by28.winner)} / ${pct(c.by28.harmful)} | ${n ? `${pct(n.by28.winner)} / ${pct(n.by28.harmful)}` : "-"} |`);
  }
  out.push(`\nTaux de conversion de base : ${pct(v1.cells[0].base)}. ${v1.runs} tests simulés par ligne et par règle, vérification ${v1.checkHours === 1 ? "toutes les heures" : `toutes les ${v1.checkHours} h`}.`);
  return out.join("\n");
}

const [gridPath, v1Path, v2Path] = process.argv.slice(2);
if (gridPath) console.log(gridTables(load(gridPath)));
if (v1Path && v2Path) console.log(`\n${hourlyTable(load(v1Path), load(v2Path))}`);
