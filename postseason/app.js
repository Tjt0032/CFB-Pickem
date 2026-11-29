"use strict";

/* Two postseason pick'ems. Scores are computed here and never combined. */

const PLAYER_COLORS = {
  Tyler: "#5aa9ff",
  Tatum: "#ff6f61",
  Abigail: "#c792ff",
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function colorFor(name) {
  return PLAYER_COLORS[name] || "#f2c14e";
}

function playerSpan(name) {
  return `<span class="who" style="--pc:${colorFor(name)}"><i aria-hidden="true"></i>${esc(name)}</span>`;
}

function isDecided(game) {
  return game.winner != null && game.winner !== "";
}

function pctLabel(part, whole) {
  if (!whole) return "—";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function pointsLabel(value) {
  const n = Number(value) || 0;
  return `${n} pt${n === 1 ? "" : "s"}`;
}

function formatWhen(iso) {
  if (!iso) return "";
  const parts = String(iso).split("-").map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function kickoffLabel(value) {
  if (!value) return "";
  const text = String(value).trim();
  if (!text) return "";
  return /CT$/i.test(text) ? text : `${text} CT`;
}

function pctFromRate(value) {
  if (typeof value !== "number" || Number.isNaN(value)) return "";
  return `${(value * 100).toFixed(1)}%`;
}

function presentGame(game) {
  let left = game.away || null;
  let right = game.home || null;
  if (!left && !right && game.matchup) {
    const parts = String(game.matchup).split(/\s+vs\.?\s+/i);
    left = parts[0] || null;
    right = parts[1] || null;
  }
  return {
    left: left || "TBD",
    right: right || "TBD",
    hadSides: Boolean(game.away || game.home),
    date: game.date || null,
    kickoff: game.kickoffCT || game.kickoff || null,
    tv: game.tv || null,
    venue: game.venue || null,
    picks: game.picks || {},
    winner: isDecided(game) ? game.winner : null,
    points: Number(game.points) || 0,
    title: game.game || game.name || game.bowl || "",
    eyebrow: game.conference || game.round || game.bowl || "Bowl",
  };
}

function isTbd(side) {
  return !side || /^tbd\b/i.test(String(side).trim());
}

function decorate(rows, players, decidedCount) {
  const sorted = rows.slice().sort((a, b) => (
    b.points - a.points || players.indexOf(a.player) - players.indexOf(b.player)
  ));
  const top = sorted.length ? sorted[0].points : 0;
  const leaders = sorted.filter((row) => row.points === top).length;
  let lastPoints = null;
  let lastRank = 0;
  return sorted.map((row, index) => {
    const rank = row.points === lastPoints ? lastRank : index + 1;
    lastPoints = row.points;
    lastRank = rank;
    let status = "Trailing";
    if (decidedCount === 0) status = "Not started";
    else if (row.points === top && leaders > 1) status = "Tied";
    else if (row.points === top) status = "Leader";
    return { ...row, rank, behind: top - row.points, status };
  });
}

function scoreFlat(games, players) {
  const slate = games.filter((game) => game && typeof game === "object");
  const decided = slate.filter(isDecided);
  const rows = players.map((player) => {
    let points = 0;
    for (const game of decided) {
      if (game.picks && game.picks[player] === game.winner) points += 1;
    }
    return { player, points, correct: points, decided: decided.length, maxPossible: null };
  });
  return decorate(rows, players, decided.length);
}

function scoreBracket(games, players) {
  const slate = games.filter((game) => game && typeof game === "object");
  const decidedCount = slate.filter(isDecided).length;
  const rows = players.map((player) => {
    let points = 0;
    let correct = 0;
    let maxPossible = 0;
    for (const game of slate) {
      const value = Number(game.points) || 0;
      const hit = isDecided(game) && game.picks && game.picks[player] === game.winner;
      if (!isDecided(game)) maxPossible += value;
      if (hit) {
        points += value;
        correct += 1;
        maxPossible += value;
      }
    }
    return { player, points, correct, decided: decidedCount, maxPossible };
  });
  return decorate(rows, players, decidedCount);
}

function leaderboard(rows, mode) {
  const head = mode === "cfp"
    ? ["#", "Player", "Points", "Max Possible", "Correct Picks", "Behind", "Status"]
    : ["#", "Player", "Points", "Games Decided", "Win %", "Behind", "Status"];
  const headHtml = head.map((label, index) => `<div class="${index > 1 ? "lb-num" : ""}">${esc(label)}</div>`).join("");
  const body = rows.map((row) => {
    const third = mode === "cfp" ? row.maxPossible : row.decided;
    const fourth = mode === "cfp" ? row.correct : pctLabel(row.correct, row.decided);
    const behind = row.status === "Not started" || row.behind === 0 ? "—" : String(row.behind);
    const rank = row.status === "Not started" ? "—" : String(row.rank);
    const statusClass = row.status === "Leader" ? "leader" : row.status === "Tied" ? "tied" : "";
    return `
      <div class="lb-row${row.status === "Leader" ? " is-leader" : ""}">
        <div class="lb-rank labeled" data-label="Rank">${esc(rank)}</div>
        <div class="lb-player">${playerSpan(row.player)}</div>
        <div class="lb-num labeled" data-label="Points">${row.points}</div>
        <div class="lb-num labeled" data-label="${mode === "cfp" ? "Max Possible" : "Games Decided"}">${third}</div>
        <div class="lb-num labeled" data-label="${mode === "cfp" ? "Correct Picks" : "Win %"}">${fourth}</div>
        <div class="lb-num labeled" data-label="Behind">${esc(behind)}</div>
        <div class="status ${statusClass} labeled" data-label="Status">${esc(row.status)}</div>
      </div>`;
  }).join("");
  return `
    <div class="lb" aria-label="${mode === "cfp" ? "CFP bracket leaderboard" : "Championships and bowls leaderboard"}">
      <div class="lb-row lb-head">${headHtml}</div>
      ${body}
    </div>`;
}

function pickCells(view, players) {
  return players.map((player) => {
    const pick = view.picks ? view.picks[player] : null;
    let state = "pending";
    if (view.winner && pick === view.winner) state = "correct";
    else if (view.winner) state = "wrong";
    else if (pick) state = "in";
    return `
      <div class="pick ${state}" style="--pc:${colorFor(player)}">
        <span class="pname">${esc(player)}</span>
        <span class="pteam">${pick ? esc(pick) : "No pick yet"}</span>
      </div>`;
  }).join("");
}

function sideHtml(label, role, winner) {
  const tbd = isTbd(label);
  const won = winner && label === winner;
  return `
    <div class="side${tbd ? " is-tbd" : ""}${won ? " is-winner" : ""}">
      ${role ? `<span class="role">${esc(role)}</span>` : ""}
      <span>${esc(label)}</span>
    </div>`;
}

function metaLine(view) {
  return [formatWhen(view.date), kickoffLabel(view.kickoff), view.tv].filter(Boolean).map(esc).join(" · ");
}

function resultTag(view) {
  if (!view.winner) return `<span class="tag">Upcoming</span>`;
  return `<span class="tag final">Final · ${esc(view.winner)}</span>`;
}

function champCard(game, players) {
  const view = presentGame(game);
  const meta = metaLine(view);
  return `
    <article class="card game-card">
      <header>
        <div class="game-top">
          <p class="kicker">${esc(view.eyebrow)} · Championship</p>
          ${resultTag(view)}
        </div>
        ${meta ? `<p class="meta">${meta}</p>` : ""}
        ${view.venue ? `<p class="venue">${esc(view.venue)}</p>` : ""}
      </header>
      <div class="versus">
        ${sideHtml(view.left, view.hadSides ? "Away" : "", view.winner)}
        <span class="vs">vs</span>
        ${sideHtml(view.right, view.hadSides ? "Home" : "", view.winner)}
      </div>
      <div class="picks">${pickCells(view, players)}</div>
    </article>`;
}

function bowlCard(game, players) {
  const view = presentGame(game);
  const meta = metaLine(view);
  const title = view.title || `${view.left} vs ${view.right}`;
  return `
    <article class="card game-card">
      <header>
        <div class="game-top">
          <p class="kicker">${esc(view.eyebrow)}</p>
          ${resultTag(view)}
        </div>
        <h3>${esc(title)}</h3>
        ${meta ? `<p class="meta">${meta}</p>` : ""}
        ${view.venue ? `<p class="venue">${esc(view.venue)}</p>` : ""}
      </header>
      <div class="versus">
        ${sideHtml(view.left, view.hadSides ? "Away" : "", view.winner)}
        <span class="vs">vs</span>
        ${sideHtml(view.right, view.hadSides ? "Home" : "", view.winner)}
      </div>
      <div class="picks">${pickCells(view, players)}</div>
    </article>`;
}

function cfpCard(game, players) {
  const view = presentGame(game);
  const meta = metaLine(view);
  return `
    <article class="card game-card">
      <header>
        <div class="game-top">
          <p class="kicker">${esc(game.id || view.eyebrow)}</p>
          <span class="pts">${esc(pointsLabel(view.points))}</span>
        </div>
        <h3>${esc(view.title || game.round || "CFP game")}</h3>
        ${meta ? `<p class="meta">${meta}</p>` : ""}
        ${view.venue ? `<p class="venue">${esc(view.venue)}</p>` : ""}
      </header>
      <div class="versus">
        ${sideHtml(view.left, "", view.winner)}
        <span class="vs">vs</span>
        ${sideHtml(view.right, "", view.winner)}
      </div>
      <div class="game-top">${resultTag(view)}</div>
      <div class="picks">${pickCells(view, players)}</div>
    </article>`;
}

function groupRounds(games) {
  const order = [];
  const map = new Map();
  for (const game of games) {
    const round = game.round || "Other";
    if (!map.has(round)) {
      map.set(round, []);
      order.push(round);
    }
    map.get(round).push(game);
  }
  return order.map((round) => ({ round, games: map.get(round) }));
}

function bracketOpen(games) {
  return games.length > 0 && games.every((game) => {
    const view = presentGame(game);
    return isTbd(view.left) && isTbd(view.right);
  });
}

function regularSeasonNote(data) {
  const final = data.regularSeasonFinal;
  if (!final || !final.champion) {
    return "The regular-season pick'em is a separate board and is not added here.";
  }
  const champ = final.champion;
  const row = final[champ] || {};
  const pct = pctFromRate(row.pct);
  const record = row.correct != null && final.games
    ? `${row.correct}/${final.games}${pct ? ` (${pct})` : ""}`
    : "";
  return `Regular-season champion ${champ} finished ${record}. That race is closed. Nothing on this page changes it.`;
}

function renderBowls(data, players, active) {
  const block = data.pickems.conferenceChampionshipsAndBowls;
  const championships = Array.isArray(block.championships) ? block.championships : [];
  const bowls = Array.isArray(block.bowls) ? block.bowls : [];
  const rows = scoreFlat(championships.concat(bowls), players);
  const games = championships.length + bowls.length;
  const bowlBody = bowls.length
    ? `<div class="game-grid">${bowls.map((game) => bowlCard(game, players)).join("")}</div>`
    : `
      <article class="announce-card">
        <p class="kicker">Power 4 + Notre Dame</p>
        <h3>Bowl matchups announced Sunday, Dec 6 at 11:00 AM CT</h3>
        <p>Each bowl with a Power 4 team or Notre Dame scores 1 point on this board once the matchups are posted. CFP games stay on the bracket pick'em.</p>
      </article>`;
  return `
    <section id="panel-bowls" class="panel" role="tabpanel" aria-labelledby="tab-bowls" data-panel="bowls"${active === "bowls" ? "" : " hidden"}>
      <p class="kicker">Pick'em 1 · 1 point per game</p>
      <h2>${esc(block.name || "Conference Championships + Bowls")}</h2>
      <p class="lede">${esc(block.note || "Championships and bowls only. CFP games are not counted here.")}</p>
      <div class="score-key" aria-label="Scoring"><span>1 pt per game</span><span>${bowls.length ? `${games} games on the slate` : `${championships.length} championships · bowls not posted`}</span></div>
      <div class="card" style="margin-top:14px">
        <h3>Leaderboard</h3>
        ${leaderboard(rows, "bowls")}
        <p class="board-note">Points, games decided, and win % count only conference championships and bowls. A game counts once it has a winner.</p>
      </div>
      <div class="block">
        <h3>Conference Championships</h3>
        <p class="lede">Power 4. Kickoff times are Central.</p>
        <div class="game-grid champs">${championships.map((game) => champCard(game, players)).join("")}</div>
      </div>
      <div class="block">
        <h3>Bowl Games</h3>
        <p class="lede">Power 4 teams and Notre Dame. ${bowls.length ? `${bowls.length} on the board.` : "Matchups are not posted yet."}</p>
        ${bowlBody}
      </div>
    </section>`;
}

function renderCfp(data, players, active) {
  const block = data.pickems.cfpBracket;
  const games = Array.isArray(block.games) ? block.games : [];
  const rows = scoreBracket(games, players);
  const scoring = block.scoring || {};
  const keys = [
    ["First Round", scoring.firstRound],
    ["Quarterfinals", scoring.quarterfinals],
    ["Semifinals", scoring.semifinals],
    ["Championship", scoring.championship],
  ];
  const rounds = groupRounds(games);
  const openNote = bracketOpen(games)
    ? `
      <article class="announce-card" style="margin-top:14px">
        <p class="kicker">Selection Sunday</p>
        <h3>Bracket matchups are still TBD</h3>
        <p>${esc(block.selectionSunday || "Sunday, Dec 6, 11:00 AM CT")}. Every game below keeps a TBD slot until the teams are assigned. The full bracket is picked up front, and each round keeps its own point value.</p>
      </article>`
    : "";
  const columns = rounds.map((round) => {
    const value = round.games.length ? Number(round.games[0].points) || 0 : 0;
    return `
      <div class="round">
        <div class="round-head">
          <h3>${esc(round.round)}</h3>
          <span>${esc(pointsLabel(value))}</span>
        </div>
        ${round.games.map((game) => cfpCard(game, players)).join("")}
      </div>`;
  }).join("");
  return `
    <section id="panel-cfp" class="panel" role="tabpanel" aria-labelledby="tab-cfp" data-panel="cfp"${active === "cfp" ? "" : " hidden"}>
      <p class="kicker">Pick'em 2 · full bracket up front</p>
      <h2>${esc(block.name || "12-Team CFP Bracket")}</h2>
      <p class="lede">These playoff games only. Championship weekend and bowl points are not added here.</p>
      <div class="score-key" aria-label="CFP scoring">
        ${keys.map(([label, value]) => `<span>${esc(label)} · ${esc(pointsLabel(value))}</span>`).join("")}
        <span class="max">${esc(String(block.maxPoints || 22))} pts max</span>
      </div>
      <div class="card" style="margin-top:14px">
        <h3>Leaderboard</h3>
        ${leaderboard(rows, "cfp")}
        <p class="board-note">Points use the round values. Max possible is points already earned plus every game that does not have a winner yet. Correct picks are the unweighted count.</p>
      </div>
      ${openNote}
      <div class="bracket">${columns}</div>
    </section>`;
}

function renderPage(data) {
  const players = data.players.slice();
  const active = currentPanel();
  return `
    <header class="topbar wrap">
      <div class="brand">
        <p class="wordmark"><span aria-hidden="true">🏈</span> Family CFB Pick'em</p>
        <a class="back-link" href="../">← 2026 Regular Season Final</a>
      </div>
      <p class="season-pill">${esc(data.season)} Postseason</p>
    </header>
    <div class="wrap intro" id="pickems">
      <p class="kicker">View-only · two separate boards</p>
      <h1 class="page-title">Postseason Pick'em</h1>
      <p class="asof">${esc(data.asOf || "")}</p>
      <p class="sep-note">${esc(regularSeasonNote(data))} Scores below are never mixed with each other.</p>
    </div>
    <div class="tabbar">
      <div class="wrap">
        <div class="tabs" role="tablist" aria-label="Postseason pick'ems">
          <button type="button" class="tab" id="tab-bowls" role="tab" data-panel-tab="bowls" aria-selected="${active === "bowls" ? "true" : "false"}" aria-controls="panel-bowls" tabindex="${active === "bowls" ? "0" : "-1"}">Championships + Bowls</button>
          <button type="button" class="tab" id="tab-cfp" role="tab" data-panel-tab="cfp" aria-selected="${active === "cfp" ? "true" : "false"}" aria-controls="panel-cfp" tabindex="${active === "cfp" ? "0" : "-1"}">CFP Bracket</button>
        </div>
      </div>
    </div>
    <main class="wrap">
      ${renderBowls(data, players, active)}
      ${renderCfp(data, players, active)}
    </main>
    <footer class="site-footer wrap">
      <p>${esc(data.asOf || "")}</p>
      <p><a href="../">← 2026 Regular Season Final</a></p>
      <p>View-only family site</p>
    </footer>`;
}

function currentPanel() {
  if (typeof location === "undefined") return "bowls";
  const hash = String(location.hash || "").toLowerCase();
  if (hash.includes("cfp") || hash.includes("bracket")) return "cfp";
  return "bowls";
}

function selectPanel(name) {
  document.querySelectorAll("[data-panel-tab]").forEach((button) => {
    const on = button.dataset.panelTab === name;
    button.setAttribute("aria-selected", on ? "true" : "false");
    button.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.panel !== name;
  });
}

function bind() {
  const root = document.getElementById("app");
  root.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-panel-tab]");
    if (!tab) return;
    selectPanel(tab.dataset.panelTab);
  });
  root.addEventListener("keydown", (event) => {
    const tab = event.target.closest("[data-panel-tab]");
    if (!tab) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const tabs = [...root.querySelectorAll("[data-panel-tab]")];
    const index = tabs.indexOf(tab);
    const next = event.key === "ArrowRight" ? tabs[index + 1] : tabs[index - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
    selectPanel(next.dataset.panelTab);
  });
}

function renderFatal(message) {
  return `
    <main class="wrap">
      <section class="card error-card">
        <h1>The postseason board didn't load</h1>
        <p>${esc(message)}</p>
        <p class="board-note">Serve this folder so <code>data.json</code> can load next to this page, then refresh.</p>
      </section>
    </main>`;
}

async function boot() {
  const app = document.getElementById("app");
  try {
    const response = await fetch(`./data.json?v=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`data.json returned ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.players) || !data.pickems) {
      throw new Error("data.json is missing players or pickems");
    }
    if (!data.pickems.conferenceChampionshipsAndBowls || !data.pickems.cfpBracket) {
      throw new Error("data.json is missing a postseason pick'em");
    }
    document.title = `${data.season} Postseason Pick'em`;
    app.innerHTML = renderPage(data);
    app.dataset.ready = "1";
    const bowls = scoreFlat(
      (data.pickems.conferenceChampionshipsAndBowls.championships || []).concat(
        data.pickems.conferenceChampionshipsAndBowls.bowls || [],
      ),
      data.players,
    );
    const cfp = scoreBracket(data.pickems.cfpBracket.games || [], data.players);
    app.dataset.bowlPoints = bowls.map((row) => row.points).join(",");
    app.dataset.cfpMax = cfp.map((row) => row.maxPossible).join(",");
    bind();
  } catch (error) {
    console.error(error);
    app.innerHTML = renderFatal(error.message || "Could not read data.json");
  }
}

if (typeof document !== "undefined") boot();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    scoreFlat,
    scoreBracket,
    renderPage,
    presentGame,
    pctLabel,
  };
}
