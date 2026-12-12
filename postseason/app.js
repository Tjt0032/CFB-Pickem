"use strict";

/* Two postseason pick'ems. Scores are computed here and never combined. */

const PLAYER_COLORS = {
  Tyler: "#5aa9ff",
  Tatum: "#ff6f61",
  Abigail: "#c792ff",
};

const ROUND_ORDER = ["First Round", "Quarterfinals", "Semifinals", "Championship"];

let pageData = null;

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
  return Boolean(game) && game.winner != null && game.winner !== "";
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

function displayDate(value) {
  if (!value) return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatWhen(text);
  if (text.includes(" or ")) {
    return text.split(" or ").map((part) => {
      const bit = part.trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(bit) ? formatWhen(bit) : bit;
    }).join(" or ");
  }
  return text;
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
  let left = game.away || game.teamA || null;
  let right = game.home || game.teamB || null;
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
    venue: game.venue || game.site || null,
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

function gamesById(games) {
  return Object.fromEntries(games.map((game) => [game.id, game]));
}

function sideInfo(game, which, byId) {
  const seed = game[`seed${which}`];
  const team = game[`team${which}`];
  if (team) {
    return {
      team,
      seed: seed || null,
      label: seed ? `${seed} ${team}` : team,
      bye: Boolean(seed && Number(seed) <= 4 && game.round === "Quarterfinals"),
    };
  }
  const feederId = game[`feeder${which}`];
  if (!feederId) return { team: null, seed: null, label: "TBD", bye: false };
  const feeder = byId[feederId];
  if (feeder && isDecided(feeder)) {
    return { team: feeder.winner, seed: null, label: feeder.winner, bye: false };
  }
  return { team: null, seed: null, label: `Winner of ${feederId}`, bye: false };
}

function eliminatedTeams(games) {
  const byId = gamesById(games);
  const out = new Set();
  for (const game of games) {
    if (!isDecided(game)) continue;
    for (const which of ["A", "B"]) {
      const side = sideInfo(game, which, byId);
      if (side.team && side.team !== game.winner) out.add(side.team);
    }
  }
  return out;
}

function pickFor(block, game, player) {
  const grid = block && block.picks && block.picks[player];
  if (grid && Object.prototype.hasOwnProperty.call(grid, game.id)) return grid[game.id] || null;
  const direct = game.picks && game.picks[player];
  return direct || null;
}

function pickState(pick, game, eliminated) {
  if (isDecided(game)) return pick && pick === game.winner ? "hit" : "miss";
  if (!pick) return "pending";
  if (eliminated && eliminated.has(pick)) return "miss";
  return "live";
}

function pickLabel(pick, state) {
  if (pick) return pick;
  return state === "miss" ? "No pick" : "Pick pending";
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
    if (decidedCount === 0 && row.points === 0) status = "Not started";
    else if (row.points === top && leaders > 1) status = "Tied";
    else if (row.points === top) status = "Leader";
    return { ...row, rank, behind: top - row.points, status };
  });
}

function scoreFlat(games, players) {
  const slate = (games || []).filter((game) => game && typeof game === "object");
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

function scoreBracket(blockOrGames, players) {
  const block = Array.isArray(blockOrGames) ? { games: blockOrGames, picks: {} } : (blockOrGames || {});
  const slate = (block.games || []).filter((game) => game && typeof game === "object");
  const eliminated = eliminatedTeams(slate);
  const decidedCount = slate.filter(isDecided).length;
  const rows = players.map((player) => {
    let points = 0;
    let correct = 0;
    let maxPossible = 0;
    for (const game of slate) {
      const value = Number(game.points) || 0;
      const pick = pickFor(block, game, player);
      const state = pickState(pick, game, eliminated);
      if (state === "hit") {
        points += value;
        correct += 1;
        maxPossible += value;
      } else if (!isDecided(game) && state !== "miss") {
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
        <span class="pteam">${pick ? esc(pick) : "Pick pending"}</span>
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
  return [displayDate(view.date), kickoffLabel(view.kickoff), view.tv].filter(Boolean).map(esc).join(" · ");
}

function resultTag(game) {
  if (!isDecided(game)) return `<span class="tag">Upcoming</span>`;
  const score = game.final ? esc(game.final) : esc(game.winner);
  return `<span class="tag final">Final · ${score}</span>`;
}

function champCard(game, players) {
  const view = presentGame(game);
  const meta = metaLine(view);
  return `
    <article class="card game-card">
      <header>
        <div class="game-top">
          <p class="kicker">${esc(view.eyebrow)} · Championship</p>
          ${resultTag(game)}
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
  const title = game.bowl || view.title || `${view.left} vs ${view.right}`;
  return `
    <article class="card game-card">
      <header>
        <div class="game-top">
          <p class="kicker">${esc(view.eyebrow)}</p>
          ${resultTag(game)}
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

function pendingBowls(items) {
  if (!items.length) return "";
  const rows = items.map((item) => {
    const when = [displayDate(item.date), kickoffLabel(item.kickoffCT), item.tv].filter(Boolean).map(esc).join(" · ");
    const teams = Array.isArray(item.confirmedTeams) ? item.confirmedTeams.filter(Boolean) : [];
    const teamLine = teams.length
      ? `${teams.map(esc).join(", ")} in · opponent TBA`
      : "Both teams TBA";
    return `
      <li>
        <span class="pending-name">${esc(item.bowl || "Bowl")}</span>
        ${when ? `<span class="meta">${when}</span>` : ""}
        ${item.site ? `<span class="meta">${esc(item.site)}</span>` : ""}
        <span class="pending-team">${teamLine}</span>
        ${item.note ? `<span class="meta">${esc(item.note)}</span>` : ""}
      </li>`;
  }).join("");
  return `<ul class="pending-bowls">${rows}</ul>`;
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
  const waiting = Array.isArray(block.bowlsPending) ? block.bowlsPending : [];
  const rows = scoreFlat(championships.concat(bowls), players);
  const games = championships.length + bowls.length;
  const bowlCards = bowls.length
    ? `<div class="game-grid bowls">${bowls.map((game) => bowlCard(game, players)).join("")}</div>`
    : "";
  const emptyNote = bowls.length
    ? ""
    : `<p class="board-note bowl-wait">Bowl matchups load once both teams are announced.</p>`;
  return `
    <section id="panel-bowls" class="panel" role="tabpanel" aria-labelledby="tab-bowls" data-panel="bowls"${active === "bowls" ? "" : " hidden"}>
      <p class="kicker">Pick'em 1 · 1 point per game</p>
      <h2>${esc(block.name || "Conference Championships + Bowls")}</h2>
      <p class="lede">${esc(block.note || "Championships and bowls only. CFP games are not counted here.")}</p>
      <div class="score-key" aria-label="Scoring"><span>1 pt per game</span><span>${bowls.length ? `${games} games on the slate` : `${championships.length} championships scored · bowls not posted`}</span></div>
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
        <p class="lede">Power 4 teams and Notre Dame. ${bowls.length ? `${bowls.length} on the board.` : "No full matchup is posted yet."}</p>
        ${emptyNote}
        ${bowlCards}
        ${waiting.length ? `<div class="card pending-card"><h3>One team announced</h3>${pendingBowls(waiting)}</div>` : ""}
      </div>
    </section>`;
}

function groupRounds(games) {
  const map = new Map(ROUND_ORDER.map((round) => [round, []]));
  const extra = [];
  for (const game of games) {
    const round = game.round || "Other";
    if (!map.has(round)) extra.push(round);
    if (!map.has(round)) map.set(round, []);
    map.get(round).push(game);
  }
  return ROUND_ORDER.concat(extra.filter((round, index) => extra.indexOf(round) === index))
    .filter((round) => map.get(round) && map.get(round).length)
    .map((round) => ({ round, games: map.get(round) }));
}

function sideLine(side, game, eliminated) {
  const classes = ["side-line"];
  if (side.team && eliminated.has(side.team)) classes.push("is-out");
  else if (isDecided(game) && side.team && side.team === game.winner) classes.push("is-win");
  const bye = side.bye ? `<span class="bye">Bye</span>` : "";
  return `<span class="${classes.join(" ")}"><span>${esc(side.label)}</span>${bye}</span>`;
}

function gameWhen(game) {
  return [displayDate(game.date), kickoffLabel(game.kickoffCT), game.tv].filter(Boolean).join(" · ");
}

function slotButton(game, player, block, byId, eliminated) {
  const left = sideInfo(game, "A", byId);
  const right = sideInfo(game, "B", byId);
  const pick = player ? pickFor(block, game, player) : null;
  const state = player ? pickState(pick, game, eliminated) : "pending";
  const pickText = pickLabel(pick, state);
  const tbd = game.bowlConfirmed === false ? `<span class="mini-tbd">TBD</span>` : "";
  const when = gameWhen(game);
  return `
    <button type="button" class="slot" data-game="${esc(game.id)}" style="--pc:${player ? colorFor(player) : "var(--gold)"}">
      <span class="slot-top"><span>${esc(game.id)} · ${esc(pointsLabel(game.points))}</span>${tbd}</span>
      ${game.game ? `<span class="slot-name">${esc(game.game)}</span>` : ""}
      ${when ? `<span class="meta">${esc(when)}</span>` : ""}
      ${sideLine(left, game, eliminated)}
      ${sideLine(right, game, eliminated)}
      <span class="slot-pick ${state}">${player ? `${esc(player)}: ` : ""}${esc(pickText)}</span>
    </button>`;
}

function personBracket(player, block, rounds, byId, eliminated) {
  const columns = rounds.map((round) => `
    <div class="round">
      <div class="round-head">
        <h3>${esc(round.round)}</h3>
        <span>${esc(pointsLabel(round.games[0] ? round.games[0].points : 0))} per game</span>
      </div>
      ${round.games.map((game) => slotButton(game, player, block, byId, eliminated)).join("")}
    </div>`).join("");
  return `
    <div class="person-board" data-person-view="${esc(player)}"${player === "Tyler" ? "" : " hidden"}>
      <div class="bracket-scroll">
        <div class="bracket-board">${columns}</div>
      </div>
    </div>`;
}

function compareView(block, players, rounds, byId, eliminated, rows) {
  const byPlayer = Object.fromEntries(rows.map((row) => [row.player, row]));
  const totals = players.map((player) => {
    const row = byPlayer[player];
    const champ = pickFor(block, { id: "FINAL", picks: {} }, player);
    return `
      <article class="card total-card" style="--pc:${colorFor(player)}">
        <p>${playerSpan(player)}</p>
        <p class="total-line"><span class="led">${row ? row.points : 0}</span> <span>pts</span></p>
        <p>${row ? row.maxPossible : 0} max possible · ${row ? row.correct : 0} correct</p>
        <p class="champ-pick">Champion: ${esc(pickLabel(champ, champ ? "live" : "pending"))}</p>
      </article>`;
  }).join("");
  const games = rounds.map((round) => round.games.map((game) => {
    const left = sideInfo(game, "A", byId);
    const right = sideInfo(game, "B", byId);
    const picks = players.map((player) => {
      const pick = pickFor(block, game, player);
      const state = pickState(pick, game, eliminated);
      return `
        <div class="compare-pick ${state}" style="--pc:${colorFor(player)}">
          <span class="pname">${esc(player)}</span>
          <span>${esc(pickLabel(pick, state))}</span>
        </div>`;
    }).join("");
    return `
      <article class="compare-game">
        <button type="button" class="slot compare-open" data-game="${esc(game.id)}">
          <span class="slot-top"><span>${esc(game.id)} · ${esc(round.round)} · ${esc(pointsLabel(game.points))}</span></span>
          ${game.game ? `<span class="slot-name">${esc(game.game)}</span>` : ""}
          ${gameWhen(game) ? `<span class="meta">${esc(gameWhen(game))}</span>` : ""}
          <span class="side-line">${esc(left.label)}</span>
          <span class="side-line">${esc(right.label)}</span>
          <span class="meta">${isDecided(game) ? `Winner ${esc(game.winner)}` : "No winner yet"}</span>
        </button>
        <div class="compare-picks">${picks}</div>
      </article>`;
  }).join("")).join("");
  return `
    <div class="person-board" data-person-view="compare" hidden>
      <div class="compare-totals">${totals}</div>
      <div class="compare-list">${games}</div>
    </div>`;
}

function byeStrip(seeds) {
  if (!seeds) return "";
  const items = [1, 2, 3, 4].filter((seed) => seeds[String(seed)] || seeds[seed]).map((seed) => {
    const team = seeds[String(seed)] || seeds[seed];
    return `<li><span class="seed">${seed}</span> ${esc(team)}</li>`;
  }).join("");
  if (!items) return "";
  return `
    <div class="bye-strip">
      <p class="kicker">Seeds 1–4 enter at the quarterfinals</p>
      <ul>${items}</ul>
    </div>`;
}

function unconfirmedList(items) {
  if (!items || !items.length) return "";
  return `
    <ul class="tbd-notes">
      ${items.map((item) => `<li><span class="mini-tbd">TBD</span> ${esc(item)}</li>`).join("")}
    </ul>`;
}

function renderCfp(data, players, active) {
  const block = data.pickems.cfpBracket;
  const games = Array.isArray(block.games) ? block.games : [];
  const rows = scoreBracket(block, players);
  const byId = gamesById(games);
  const eliminated = eliminatedTeams(games);
  const rounds = groupRounds(games);
  const scoring = block.scoring || {};
  const keys = [
    ["First Round", scoring.firstRound],
    ["Quarterfinals", scoring.quarterfinals],
    ["Semifinals", scoring.semifinals],
    ["Championship", scoring.championship],
  ];
  const lock = block.lockNote || "Picks lock at the first kickoff, Fri Dec 18, 7:00 PM CT.";
  const sources = [
    block.sourceUrl ? `<a href="${esc(block.sourceUrl)}" rel="noopener noreferrer">Official CFP rankings</a>` : "",
    block.scheduleSourceUrl ? `<a href="${esc(block.scheduleSourceUrl)}" rel="noopener noreferrer">CFP schedule</a>` : "",
  ].filter(Boolean).join(" · ");
  const personTabs = players.map((player, index) => `
    <button type="button" class="person-tab" role="tab" id="person-tab-${esc(player)}" data-person-tab="${esc(player)}" style="--pc:${colorFor(player)}" aria-selected="${index === 0 ? "true" : "false"}" tabindex="${index === 0 ? "0" : "-1"}">${esc(player)}</button>`).join("");
  const boards = players.map((player) => personBracket(player, block, rounds, byId, eliminated)).join("");
  return `
    <section id="panel-cfp" class="panel" role="tabpanel" aria-labelledby="tab-cfp" data-panel="cfp"${active === "cfp" ? "" : " hidden"}>
      <p class="kicker">Pick'em 2 · full bracket up front</p>
      <h2>${esc(block.name || "12-Team CFP Bracket")}</h2>
      <p class="lede">These playoff games only. Championship weekend and bowl points are not added here. Picks are entered in the sheet; this page only shows them.</p>
      <div class="score-key" aria-label="CFP scoring">
        ${keys.map(([label, value]) => `<span>${esc(label)} · ${esc(pointsLabel(value))} per game</span>`).join("")}
        <span class="max">${esc(String(block.maxPoints || 22))} pts max</span>
      </div>
      <p class="lock-note">${esc(lock)}</p>
      ${sources ? `<p class="source-line">${sources}</p>` : ""}
      ${unconfirmedList(block.unconfirmed)}
      <div class="card" style="margin-top:14px">
        <h3>Leaderboard</h3>
        ${leaderboard(rows, "cfp")}
        <p class="board-note">Points use the round values. Max possible keeps every undecided game unless that player's pick is already eliminated. Correct picks are the unweighted count.</p>
      </div>
      ${byeStrip(block.seeds)}
      <div class="person-switch">
        <div class="person-tabs" role="tablist" aria-label="Whose bracket">
          ${personTabs}
          <button type="button" class="person-tab" role="tab" id="person-tab-compare" data-person-tab="compare" aria-selected="false" tabindex="-1">Compare</button>
        </div>
      </div>
      ${boards}
      ${compareView(block, players, rounds, byId, eliminated, rows)}
    </section>`;
}

function gameDetailHtml(game, data) {
  const block = data.pickems.cfpBracket;
  const games = block.games || [];
  const byId = gamesById(games);
  const eliminated = eliminatedTeams(games);
  const players = data.players;
  const left = sideInfo(game, "A", byId);
  const right = sideInfo(game, "B", byId);
  const when = displayDate(game.date);
  const kick = kickoffLabel(game.kickoffCT) || "Time not posted";
  const picks = players.map((player) => {
    const pick = pickFor(block, game, player);
    const state = pickState(pick, game, eliminated);
    return `
      <div class="compare-pick ${state}" style="--pc:${colorFor(player)}">
        <span class="pname">${esc(player)}</span>
        <span>${esc(pickLabel(pick, state))}</span>
      </div>`;
  }).join("");
  return `
    <p class="kicker">${esc(game.id)} · ${esc(game.round)} · ${esc(pointsLabel(game.points))}</p>
    <h3>${esc(game.game || game.matchup || game.id)}</h3>
    <p class="detail-match">${esc(left.label)} <span class="vs">vs</span> ${esc(right.label)}</p>
    <dl class="detail-facts">
      <div><dt>Date</dt><dd>${when ? esc(when) : "Date not posted"}</dd></div>
      <div><dt>Time</dt><dd>${esc(kick)}</dd></div>
      <div><dt>Site</dt><dd>${game.site ? esc(game.site) : "Site not posted"}</dd></div>
      <div><dt>${game.round === "First Round" ? "Game" : "Bowl"}</dt><dd>${esc(game.game || "—")}${game.bowlConfirmed === false ? " · TBD" : ""}</dd></div>
      ${game.tv ? `<div><dt>TV</dt><dd>${esc(game.tv)}</dd></div>` : ""}
      ${game.feedsInto ? `<div><dt>Feeds into</dt><dd>${esc(game.feedsInto)}</dd></div>` : ""}
      <div><dt>Winner</dt><dd>${isDecided(game) ? esc(game.winner) : "Not played"}</dd></div>
    </dl>
    <div class="compare-picks">${picks}</div>`;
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
    <dialog id="game-detail" class="detail">
      <form method="dialog"><button type="submit" class="detail-close">Close</button></form>
      <div id="game-detail-body"></div>
    </dialog>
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

function selectPerson(name) {
  document.querySelectorAll("[data-person-tab]").forEach((button) => {
    const on = button.dataset.personTab === name;
    button.setAttribute("aria-selected", on ? "true" : "false");
    button.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll("[data-person-view]").forEach((panel) => {
    panel.hidden = panel.dataset.personView !== name;
  });
}

function openGame(id) {
  if (!pageData) return;
  const games = pageData.pickems.cfpBracket.games || [];
  const game = games.find((item) => item.id === id);
  const body = document.getElementById("game-detail-body");
  const dialog = document.getElementById("game-detail");
  if (!game || !body || !dialog) return;
  body.innerHTML = gameDetailHtml(game, pageData);
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  else dialog.hidden = false;
}

function moveTab(event, selector, attr) {
  const tab = event.target.closest(selector);
  if (!tab) return;
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const tabs = [...document.querySelectorAll(selector)];
  const index = tabs.indexOf(tab);
  const next = event.key === "ArrowRight" ? tabs[index + 1] : tabs[index - 1];
  if (!next) return;
  event.preventDefault();
  next.focus();
  if (attr === "data-panel-tab") selectPanel(next.dataset.panelTab);
  else selectPerson(next.dataset.personTab);
}

function bind() {
  const root = document.getElementById("app");
  root.addEventListener("click", (event) => {
    const panelTab = event.target.closest("[data-panel-tab]");
    if (panelTab) {
      selectPanel(panelTab.dataset.panelTab);
      return;
    }
    const personTab = event.target.closest("[data-person-tab]");
    if (personTab) {
      selectPerson(personTab.dataset.personTab);
      return;
    }
    const game = event.target.closest("[data-game]");
    if (game) openGame(game.dataset.game);
  });
  root.addEventListener("keydown", (event) => {
    if (event.target.closest("[data-panel-tab]")) moveTab(event, "[data-panel-tab]", "data-panel-tab");
    else if (event.target.closest("[data-person-tab]")) moveTab(event, "[data-person-tab]", "data-person-tab");
  });
  const dialog = document.getElementById("game-detail");
  if (dialog) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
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
    pageData = data;
    document.title = `${data.season} Postseason Pick'em`;
    app.innerHTML = renderPage(data);
    app.dataset.ready = "1";
    const bowls = scoreFlat(
      (data.pickems.conferenceChampionshipsAndBowls.championships || []).concat(
        data.pickems.conferenceChampionshipsAndBowls.bowls || [],
      ),
      data.players,
    );
    const cfp = scoreBracket(data.pickems.cfpBracket, data.players);
    app.dataset.bowlPoints = bowls.map((row) => `${row.player}:${row.points}`).join(",");
    app.dataset.cfpMax = cfp.map((row) => `${row.player}:${row.maxPossible}`).join(",");
    app.dataset.cfpPoints = cfp.map((row) => `${row.player}:${row.points}`).join(",");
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
    eliminatedTeams,
    pickState,
  };
}
