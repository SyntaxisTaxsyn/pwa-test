const STORAGE_KEY = "track-puzzle-state-v1";
const HINT_BASE_PENALTY_SECONDS = 10;
const HINT_COOLDOWN_SECONDS = 10;

const ROW_CLUES = [5, 4, 5, 3, 2, 2, 2, 2];
const COLUMN_CLUES = [4, 1, 3, 1, 3, 4, 7, 2];
const DIRECTIONS = {
  N: { row: -1, col: 0, opposite: "S" },
  E: { row: 0, col: 1, opposite: "W" },
  S: { row: 1, col: 0, opposite: "N" },
  W: { row: 0, col: -1, opposite: "E" },
};

const PIECES = {
  h: { label: "Horizontal straight", edges: ["W", "E"], rotation: 0 },
  v: { label: "Vertical straight", edges: ["N", "S"], rotation: 90 },
  ne: { label: "North-east curve", edges: ["N", "E"], rotation: 0 },
  se: { label: "South-east curve", edges: ["E", "S"], rotation: 90 },
  sw: { label: "South-west curve", edges: ["S", "W"], rotation: 180 },
  nw: { label: "North-west curve", edges: ["W", "N"], rotation: 270 },
};

const START = { row: 5, col: 0, shape: "nw", external: "W", name: "Start" };
const FINISH = { row: 7, col: 6, shape: "se", external: "S", name: "End" };
const SOLUTION = [
  START,
  { row: 4, col: 0, shape: "v" },
  { row: 3, col: 0, shape: "v" },
  { row: 2, col: 0, shape: "ne" },
  { row: 2, col: 1, shape: "h" },
  { row: 2, col: 2, shape: "nw" },
  { row: 1, col: 2, shape: "v" },
  { row: 0, col: 2, shape: "se" },
  { row: 0, col: 3, shape: "h" },
  { row: 0, col: 4, shape: "h" },
  { row: 0, col: 5, shape: "h" },
  { row: 0, col: 6, shape: "sw" },
  { row: 1, col: 6, shape: "nw" },
  { row: 1, col: 5, shape: "h" },
  { row: 1, col: 4, shape: "se" },
  { row: 2, col: 4, shape: "ne" },
  { row: 2, col: 5, shape: "sw" },
  { row: 3, col: 5, shape: "ne" },
  { row: 3, col: 6, shape: "sw" },
  { row: 4, col: 6, shape: "v" },
  { row: 5, col: 6, shape: "v" },
  { row: 6, col: 6, shape: "ne" },
  { row: 6, col: 7, shape: "sw" },
  { row: 7, col: 7, shape: "nw" },
  FINISH,
];

const TOOL_LAYOUT = ["nw", "h", "ne", "block", "sw", "v", "se", "erase"];
const SOLUTION_BY_CELL = new Map(SOLUTION.map((piece) => [cellIndex(piece.row, piece.col), piece]));
const ENDPOINTS = new Map([
  [cellIndex(START.row, START.col), START],
  [cellIndex(FINISH.row, FINISH.col), FINISH],
]);
const TRACK_SVG = makeTrackSvg();

const gridElement = document.querySelector("#track-grid");
const columnCluesElement = document.querySelector("#column-clues");
const rowCluesElement = document.querySelector("#row-clues");
const rowCountsElement = document.querySelector("#row-counts");
const paletteElement = document.querySelector("#palette");
const messageElement = document.querySelector("#game-message");
const buildInfoElement = document.querySelector("#build-info");
const timerButton = document.querySelector("#timer-button");
const timerIcon = document.querySelector("#timer-icon");
const timerValue = document.querySelector("#timer-value");
const hintButton = document.querySelector("#hint-button");
const hintLabel = document.querySelector("#hint-label");
const hintDetail = document.querySelector("#hint-detail");
const rulesDialog = document.querySelector("#rules-dialog");
const winDialog = document.querySelector("#win-dialog");

let cells = createInitialBoard();
let activeTool = null;
let selectedCell = null;
let hintCell = null;
let hintKind = null;
let hintShape = null;
let hintCount = 0;
let penaltySeconds = 0;
let hintCooldownUntil = 0;
let elapsedBaseMs = 0;
let timerStartedAt = null;
let hasStarted = false;
let timerRunning = false;
let isSolved = false;

restoreGame();
renderAll();
updateTimerAndHint();
if (isSolved && !winDialog.open) winDialog.showModal();
setInterval(updateTimerAndHint, 250);

fetch("./build.json", { cache: "no-store" })
  .then((response) => response.ok ? response.json() : Promise.reject(new Error("Build information unavailable")))
  .then(({ build }) => {
    buildInfoElement.textContent = `Build ${build}`;
  })
  .catch(() => {
    buildInfoElement.textContent = "";
  });

document.querySelector("#rules-button").addEventListener("click", () => rulesDialog.showModal());
document.querySelector("#check-button").addEventListener("click", checkPuzzle);
document.querySelector("#hint-button").addEventListener("click", giveHint);
document.querySelector("#timer-button").addEventListener("click", toggleTimer);
document.querySelector("#reset-button").addEventListener("click", () => {
  if (!window.confirm("Reset the board, timer, and hints for this puzzle?")) return;
  resetGame();
  rulesDialog.close();
});
document.querySelector("#play-again-button").addEventListener("click", () => {
  winDialog.close();
  resetGame();
});
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => document.getElementById(button.dataset.close).close());
});

gridElement.addEventListener("click", (event) => {
  const cellButton = event.target.closest(".cell");
  if (!cellButton) return;
  selectCell(Number(cellButton.dataset.index));
});

paletteElement.addEventListener("click", (event) => {
  const toolButton = event.target.closest(".palette-button");
  if (!toolButton) return;
  selectTool(toolButton.dataset.tool);
});

window.addEventListener("pagehide", saveGame);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGame();
});

if ("serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js");
    } catch (error) {
      console.error("Service worker registration failed:", error);
    }
  });
}

function cellIndex(row, col) {
  return row * 8 + col;
}

function createInitialBoard() {
  const board = Array(64).fill(null);
  board[cellIndex(START.row, START.col)] = { kind: "track", shape: START.shape, fixed: true };
  board[cellIndex(FINISH.row, FINISH.col)] = { kind: "track", shape: FINISH.shape, fixed: true };
  return board;
}

function makeTrackSvg() {
  const horizontal = `
    <path class="sleeper" d="M0 50H100" />
    <path class="rail" d="M0 39H100" />
    <path class="rail" d="M0 61H100" />`;
  const curve = `
    <path class="sleeper" d="M50 0C50 27.6 72.4 50 100 50" />
    <path class="rail" d="M39 0C39 33.7 66.3 61 100 61" />
    <path class="rail" d="M61 0C61 21.5 78.5 39 100 39" />`;
  return { horizontal, curve };
}

function trackGraphic(shape, extraClass = "") {
  const piece = PIECES[shape];
  if (!piece) return "";
  const isCurve = piece.edges.length === 2 && !["h", "v"].includes(shape);
  const drawing = isCurve ? TRACK_SVG.curve : TRACK_SVG.horizontal;
  return `<svg class="track-art ${extraClass}" viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(${piece.rotation} 50 50)">${drawing}</g></svg>`;
}

function noEntryGraphic() {
  return `<svg class="marker-icon" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/><rect x="23" y="44" width="54" height="12" rx="2"/></svg>`;
}

function eraseGraphic() {
  return `<svg class="erase-icon" viewBox="0 0 100 100" aria-hidden="true"><path d="M9 50 34 20h57v60H34z"/><path d="m53 39 19 22m0-22L53 61"/></svg>`;
}

function renderAll() {
  renderClues();
  renderGrid();
  renderPalette();
  updateTimerAndHint();
}

function renderClues() {
  const rowCounts = Array(8).fill(0);
  const columnCounts = Array(8).fill(0);
  cells.forEach((cell, index) => {
    if (cell?.kind !== "track") return;
    const row = Math.floor(index / 8);
    const col = index % 8;
    rowCounts[row] += 1;
    columnCounts[col] += 1;
  });

  columnCluesElement.innerHTML = COLUMN_CLUES.map((target, col) => clueMarkup(target, columnCounts[col], `Column ${col + 1}`)).join("");
  rowCluesElement.innerHTML = "";
  rowCountsElement.innerHTML = ROW_CLUES.map((target, row) => clueMarkup(target, rowCounts[row], `Row ${row + 1}`)).join("");
}

function clueMarkup(target, current, label) {
  const className = current > target ? "is-over" : current === target ? "is-met" : "is-under";
  const status = current > target ? "over target" : current === target ? "matched" : "not yet matched";
  return `<span class="clue ${className}" aria-label="${label}: ${current} of ${target}, ${status}" title="${current} of ${target}">${target}</span>`;
}

function renderGrid() {
  const wrongCells = findWrongCells();
  gridElement.innerHTML = cells.map((cell, index) => {
    const row = Math.floor(index / 8);
    const col = index % 8;
    const endpoint = ENDPOINTS.get(index);
    const classes = ["cell"];
    if (endpoint?.name === "Start") classes.push("is-start");
    if (endpoint?.name === "End") classes.push("is-end");
    if (selectedCell === index) classes.push("is-selected");
    if (hintCell === index) classes.push("is-hint");
    if (wrongCells.has(index)) classes.push("is-wrong");
    if (cell?.kind === "block") classes.push("is-blocked");

    let content = "";
    if (cell?.kind === "track") content = trackGraphic(cell.shape);
    if (cell?.kind === "block") content = noEntryGraphic();
    if (!cell && hintCell === index && hintShape) content = trackGraphic(hintShape, "is-ghost");

    const pieceDescription = cell?.kind === "track"
      ? `${PIECES[cell.shape]?.label || "Track"}${cell.fixed ? `, fixed ${endpoint.name.toLowerCase()}` : ""}`
      : cell?.kind === "block" ? "marked no entry" : "empty";
    return `<button class="${classes.join(" ")}" type="button" role="gridcell" data-index="${index}" aria-label="Row ${row + 1}, column ${col + 1}, ${pieceDescription}" aria-selected="${selectedCell === index}" ${cell?.fixed ? "aria-disabled=\"true\"" : ""}>${content}</button>`;
  }).join("");
}

function renderPalette() {
  const labels = {
    nw: "North-west curve",
    h: "Horizontal straight",
    ne: "North-east curve",
    block: "No-entry marker",
    sw: "South-west curve",
    v: "Vertical straight",
    se: "South-east curve",
    erase: "Eraser",
  };
  paletteElement.innerHTML = TOOL_LAYOUT.map((tool) => {
    const icon = tool === "block" ? noEntryGraphic() : tool === "erase" ? eraseGraphic() : trackGraphic(tool);
    const active = activeTool === tool;
    return `<button class="palette-button${active ? " is-active" : ""}" type="button" data-tool="${tool}" aria-label="${labels[tool]}" aria-pressed="${active}"><span class="palette-label">${labels[tool]}</span>${icon}</button>`;
  }).join("");
}

function selectTool(tool) {
  if (isSolved) return;
  startOnInteraction();
  if (activeTool === tool && selectedCell === null) {
    activeTool = null;
    renderPalette();
    showMessage("Piece selection cleared. Tap a cell first, then choose a piece.", "");
    saveGame();
    return;
  }
  activeTool = tool;
  renderPalette();
  if (selectedCell !== null) {
    const target = selectedCell;
    applyTool(target, tool);
    return;
  }
  clearHint();
  const toolLabel = tool === "block" ? "no-entry marker" : tool === "erase" ? "eraser" : PIECES[tool].label.toLowerCase();
  showMessage(`Selected ${toolLabel}. Tap a cell to use it.`, "");
  saveGame();
}

function selectCell(index) {
  if (isSolved) return;
  startOnInteraction();
  selectedCell = index;
  clearHint();
  if (activeTool) {
    applyTool(index, activeTool);
    return;
  }
  renderGrid();
  showMessage(`Row ${Math.floor(index / 8) + 1}, column ${index % 8 + 1} selected. Choose a piece.`, "");
  saveGame();
}

function applyTool(index, tool) {
  const existing = cells[index];
  if (existing?.fixed) {
    selectedCell = null;
    showMessage("The green start and end pieces are fixed.", "error");
    renderGrid();
    return;
  }
  if (tool === "erase") {
    cells[index] = null;
  } else if (tool === "block") {
    if (existing?.kind === "track") {
      showMessage("Erase the track piece before marking this cell no-entry.", "error");
      renderGrid();
      return;
    }
    cells[index] = { kind: "block" };
  } else {
    if (existing?.kind === "block") {
      showMessage("This cell is marked no-entry. Erase the marker before placing track.", "error");
      renderGrid();
      return;
    }
    cells[index] = { kind: "track", shape: tool };
  }

  selectedCell = null;
  clearHint();
  renderAll();
  showMessage(tool === "erase" ? "Cell cleared." : tool === "block" ? "Cell marked no-entry." : `${PIECES[tool].label} placed.`, "");
  saveGame();
}

function startOnInteraction() {
  if (hasStarted || isSolved) return;
  hasStarted = true;
  timerRunning = true;
  timerStartedAt = Date.now();
  updateTimerAndHint();
  saveGame();
}

function toggleTimer() {
  if (isSolved) return;
  if (timerRunning) {
    elapsedBaseMs = getElapsedMs();
    timerRunning = false;
    timerStartedAt = null;
    showMessage("Timer paused.", "");
  } else {
    hasStarted = true;
    timerRunning = true;
    timerStartedAt = Date.now();
    showMessage("Timer running.", "");
  }
  updateTimerAndHint();
  saveGame();
}

function updateTimerAndHint() {
  const totalMs = getElapsedMs() + penaltySeconds * 1000;
  timerValue.textContent = formatTime(totalMs);
  timerIcon.textContent = timerRunning ? "Ⅱ" : "▶";
  timerButton.setAttribute("aria-label", timerRunning ? `Pause timer, current score time ${formatTime(totalMs)}` : `Start or resume timer, current score time ${formatTime(totalMs)}`);
  timerButton.disabled = isSolved;

  const remainingMs = Math.max(0, hintCooldownUntil - Date.now());
  const coolingDown = remainingMs > 0;
  hintButton.disabled = coolingDown || isSolved;
  hintLabel.textContent = coolingDown ? "Hint" : "Hint";
  hintDetail.textContent = coolingDown ? formatTime(remainingMs) : `+${HINT_BASE_PENALTY_SECONDS * (hintCount + 1)}s`;
}

function giveHint() {
  if (isSolved || Date.now() < hintCooldownUntil) return;
  startOnInteraction();

  const wrong = [...findWrongCells()].filter((index) => !cells[index]?.fixed).sort((a, b) => a - b);
  if (wrong.length) {
    hintCell = wrong[0];
    const expected = SOLUTION_BY_CELL.get(hintCell);
    if (expected) {
      hintKind = "wrong";
      hintShape = expected.shape;
      if (cells[hintCell]?.kind === "block") {
        activeTool = "erase";
        showMessage(`Hint: Erase the no-entry mark in row ${Math.floor(hintCell / 8) + 1}, column ${hintCell % 8 + 1}, then place a ${PIECES[expected.shape].label.toLowerCase()}.`, "hint");
      } else {
        activeTool = expected.shape;
        showMessage(`Hint: Row ${Math.floor(hintCell / 8) + 1}, column ${hintCell % 8 + 1} needs a ${PIECES[expected.shape].label.toLowerCase()}.`, "hint");
      }
    } else {
      hintKind = "remove";
      hintShape = null;
      activeTool = "erase";
      showMessage(`Hint: Remove the misplaced piece in row ${Math.floor(hintCell / 8) + 1}, column ${hintCell % 8 + 1}.`, "hint");
    }
  } else {
    const next = SOLUTION.find((piece) => {
      const index = cellIndex(piece.row, piece.col);
      const current = cells[index];
      return current?.kind !== "track" || current.shape !== piece.shape;
    });
    if (next) {
      hintCell = cellIndex(next.row, next.col);
      hintKind = "required";
      hintShape = next.shape;
      activeTool = next.shape;
      showMessage(`Hint: Place a ${PIECES[next.shape].label.toLowerCase()} in row ${next.row + 1}, column ${next.col + 1}.`, "hint");
    } else {
      showMessage("The required pieces are in place. Check the route connections.", "hint");
    }
  }

  hintCount += 1;
  penaltySeconds += HINT_BASE_PENALTY_SECONDS * hintCount;
  hintCooldownUntil = Date.now() + HINT_COOLDOWN_SECONDS * 1000;
  renderGrid();
  renderPalette();
  updateTimerAndHint();
  saveGame();
}

function checkPuzzle() {
  if (isSolved) return;
  startOnInteraction();
  if (!isValidSolution()) {
    showMessage("That solution is wrong.", "error");
    renderGrid();
    saveGame();
    return;
  }

  isSolved = true;
  elapsedBaseMs = getElapsedMs();
  timerRunning = false;
  timerStartedAt = null;
  selectedCell = null;
  clearHint();
  const scoreTime = elapsedBaseMs + penaltySeconds * 1000;
  document.querySelector("#final-time").textContent = `Final time: ${formatTime(scoreTime)}`;
  document.querySelector("#final-penalty").textContent = `Hint penalty: ${formatTime(penaltySeconds * 1000)}`;
  showMessage("Correct! Track complete.", "success");
  renderAll();
  saveGame();
  winDialog.showModal();
}

function isValidSolution() {
  const rowCounts = Array(8).fill(0);
  const columnCounts = Array(8).fill(0);
  const trackCells = [];
  const graph = new Map();

  cells.forEach((cell, index) => {
    if (!cell) return;
    if (cell.kind !== "track") return;
    const row = Math.floor(index / 8);
    const col = index % 8;
    rowCounts[row] += 1;
    columnCounts[col] += 1;
    trackCells.push(index);
    graph.set(index, new Set());
  });

  if (rowCounts.some((count, row) => count !== ROW_CLUES[row])) return false;
  if (columnCounts.some((count, col) => count !== COLUMN_CLUES[col])) return false;
  if (!ENDPOINTS.has(cellIndex(START.row, START.col)) || !ENDPOINTS.has(cellIndex(FINISH.row, FINISH.col))) return false;

  for (const index of trackCells) {
    const cell = cells[index];
    const endpoint = ENDPOINTS.get(index);
    const row = Math.floor(index / 8);
    const col = index % 8;
    const edges = PIECES[cell.shape]?.edges;
    if (!edges) return false;
    let internalConnections = 0;

    for (const direction of edges) {
      if (endpoint?.external === direction) continue;
      const delta = DIRECTIONS[direction];
      const nextRow = row + delta.row;
      const nextCol = col + delta.col;
      if (nextRow < 0 || nextRow > 7 || nextCol < 0 || nextCol > 7) return false;
      const nextIndex = cellIndex(nextRow, nextCol);
      const nextCell = cells[nextIndex];
      if (nextCell?.kind !== "track") return false;
      if (!PIECES[nextCell.shape]?.edges.includes(delta.opposite)) return false;
      graph.get(index).add(nextIndex);
      internalConnections += 1;
    }

    const expectedInternal = endpoint ? 1 : 2;
    if (internalConnections !== expectedInternal) return false;
  }

  const startIndex = cellIndex(START.row, START.col);
  const finishIndex = cellIndex(FINISH.row, FINISH.col);
  const visited = new Set([startIndex]);
  const queue = [startIndex];
  while (queue.length) {
    const current = queue.shift();
    for (const next of graph.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return visited.has(finishIndex) && visited.size === trackCells.length;
}

function findWrongCells() {
  const wrong = new Set();
  cells.forEach((cell, index) => {
    if (!cell || cell.fixed) return;
    const expected = SOLUTION_BY_CELL.get(index);
    if (cell.kind === "block") {
      if (expected) wrong.add(index);
      return;
    }
    if (!expected || cell.shape !== expected.shape) wrong.add(index);
  });

  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell?.kind !== "track") continue;
    const row = Math.floor(index / 8);
    const col = index % 8;
    for (const direction of ["E", "S"]) {
      const delta = DIRECTIONS[direction];
      const nextRow = row + delta.row;
      const nextCol = col + delta.col;
      if (nextRow > 7 || nextCol > 7) continue;
      const nextIndex = cellIndex(nextRow, nextCol);
      const nextCell = cells[nextIndex];
      if (nextCell?.kind !== "track") continue;
      const hasEdge = PIECES[cell.shape].edges.includes(direction);
      const hasReciprocal = PIECES[nextCell.shape].edges.includes(delta.opposite);
      if (hasEdge !== hasReciprocal) {
        const currentExpected = SOLUTION_BY_CELL.get(index);
        const nextExpected = SOLUTION_BY_CELL.get(nextIndex);
        const currentIsWrong = !currentExpected || currentExpected.shape !== cell.shape;
        const nextIsWrong = !nextExpected || nextExpected.shape !== nextCell.shape;
        if (currentIsWrong) wrong.add(index);
        if (nextIsWrong) wrong.add(nextIndex);
      }
    }
  }
  return wrong;
}

function clearHint() {
  hintCell = null;
  hintKind = null;
  hintShape = null;
}

function showMessage(message, tone) {
  messageElement.textContent = message;
  messageElement.className = `game-message${tone ? ` is-${tone}` : ""}`;
}

function getElapsedMs() {
  if (!timerRunning || timerStartedAt === null) return elapsedBaseMs;
  return elapsedBaseMs + Math.max(0, Date.now() - timerStartedAt);
}

function formatTime(milliseconds) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function saveGame() {
  const saved = {
    cells,
    activeTool,
    selectedCell,
    hintCell,
    hintKind,
    hintShape,
    hintCount,
    penaltySeconds,
    hintCooldownUntil,
    elapsedMs: getElapsedMs(),
    savedAt: Date.now(),
    hasStarted,
    timerRunning,
    isSolved,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch (error) {
    console.warn("Could not save this puzzle on the device.", error);
  }
}

function restoreGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved || !Array.isArray(saved.cells) || saved.cells.length !== 64) return;
    cells = saved.cells.map((cell, index) => {
      if (ENDPOINTS.has(index)) return createInitialBoard()[index];
      if (cell?.kind === "track" && PIECES[cell.shape]) return { kind: "track", shape: cell.shape };
      if (cell?.kind === "block") return { kind: "block" };
      return null;
    });
    activeTool = TOOL_LAYOUT.includes(saved.activeTool) ? saved.activeTool : null;
    selectedCell = Number.isInteger(saved.selectedCell) && saved.selectedCell >= 0 && saved.selectedCell < 64 ? saved.selectedCell : null;
    hintCell = Number.isInteger(saved.hintCell) && saved.hintCell >= 0 && saved.hintCell < 64 ? saved.hintCell : null;
    hintKind = saved.hintKind || null;
    hintShape = PIECES[saved.hintShape] ? saved.hintShape : null;
    hintCount = Math.max(0, Number(saved.hintCount) || 0);
    penaltySeconds = Math.max(0, Number(saved.penaltySeconds) || 0);
    hintCooldownUntil = Math.max(0, Number(saved.hintCooldownUntil) || 0);
    hasStarted = Boolean(saved.hasStarted);
    isSolved = Boolean(saved.isSolved);
    const backgroundTime = saved.timerRunning && !isSolved ? Math.max(0, Date.now() - (Number(saved.savedAt) || Date.now())) : 0;
    elapsedBaseMs = Math.max(0, Number(saved.elapsedMs) || 0) + backgroundTime;
    timerRunning = Boolean(saved.timerRunning) && !isSolved;
    timerStartedAt = timerRunning ? Date.now() : null;
    if (isSolved) {
      const scoreTime = elapsedBaseMs + penaltySeconds * 1000;
      document.querySelector("#final-time").textContent = `Final time: ${formatTime(scoreTime)}`;
      document.querySelector("#final-penalty").textContent = `Hint penalty: ${formatTime(penaltySeconds * 1000)}`;
    }
  } catch (error) {
    console.warn("Could not restore the saved puzzle.", error);
    cells = createInitialBoard();
  }
}

function resetGame() {
  cells = createInitialBoard();
  activeTool = null;
  selectedCell = null;
  clearHint();
  hintCount = 0;
  penaltySeconds = 0;
  hintCooldownUntil = 0;
  elapsedBaseMs = 0;
  timerStartedAt = null;
  hasStarted = false;
  timerRunning = false;
  isSolved = false;
  showMessage("Select a track piece, then tap a cell.", "");
  renderAll();
  saveGame();
}
