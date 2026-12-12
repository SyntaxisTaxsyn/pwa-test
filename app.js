const STORAGE_KEY = "track-puzzle-state-v1";
const HINT_BASE_PENALTY_SECONDS = 10;
const HINT_COOLDOWN_SECONDS = 10;
const TRAIN_IMAGE_WIDTH_PERCENT = 16;
const TRAIN_IMAGE_HEIGHT_PERCENT = TRAIN_IMAGE_WIDTH_PERCENT * 112 / 198;
const TRAIN_SPRITE_FRAME_COUNT = 24;
const TRAIN_WHEEL_SPEED_FACTOR = 0.5;
const TRAIN_WHEEL_CIRCUMFERENCE_CELLS = 2 * Math.PI * (TRAIN_IMAGE_WIDTH_PERCENT / 100) * (22 / 198) * 8;
// Pivot the sprite at the midpoint of its wheel contact line in icons/TrainWheelSprite.png.
const TRAIN_TRACK_ANCHOR_X = 74 / 198;
const TRAIN_TRACK_ANCHOR_Y = 105 / 112;
const TRAIN_CHIMNEY_X = 165 / 198;
const TRAIN_CHIMNEY_Y = 4 / 112;
const CHUFF_INTERVAL_MS = 420;
const SMOKE_TILT_RADIANS = 12 * Math.PI / 180;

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

const INITIAL_START = { row: 5, col: 0, shape: "nw", external: "W", name: "Start" };
const INITIAL_FINISH = { row: 7, col: 6, shape: "se", external: "S", name: "End" };
const INITIAL_SOLUTION = [
  INITIAL_START,
  { row: 4, col: 0, shape: "v" },
  { row: 3, col: 0, shape: "v" },
  { row: 2, col: 0, shape: "se" },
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
  INITIAL_FINISH,
];
let START = INITIAL_START;
let FINISH = INITIAL_FINISH;
let SOLUTION = INITIAL_SOLUTION;
let activePuzzleSeed = getSeedFromUrl() || createRandomSeed();

const TOOL_LAYOUT = ["nw", "h", "ne", "block", "sw", "v", "se", "erase"];
let ENDPOINTS = new Map([
  [cellIndex(START.row, START.col), START],
  [cellIndex(FINISH.row, FINISH.col), FINISH],
]);
let ANCHORS = [];
let PUZZLE = generatePuzzleForSeed(activePuzzleSeed);
START = PUZZLE.start;
FINISH = PUZZLE.finish;
SOLUTION = PUZZLE.solution;
ENDPOINTS = new Map([[cellIndex(START.row, START.col), START], [cellIndex(FINISH.row, FINISH.col), FINISH]]);
ANCHORS = PUZZLE.anchors;
let ROW_CLUES = PUZZLE.rowClues;
let COLUMN_CLUES = PUZZLE.columnClues;
let SOLUTION_BY_CELL = new Map(PUZZLE.solution.map((piece) => [cellIndex(piece.row, piece.col), piece]));
const TRACK_SVG = makeTrackSvg();

const gridElement = document.querySelector("#track-grid");
const smokeLayerElement = document.querySelector("#smoke-layer");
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
const checkButton = document.querySelector("#check-button");
const rulesDialog = document.querySelector("#rules-dialog");
const winDialog = document.querySelector("#win-dialog");
const shareDialog = document.querySelector("#share-dialog");
const qrCodeElement = document.querySelector("#qr-code");
const shareSeedElement = document.querySelector("#share-seed");

let cells = createInitialBoard(START, FINISH, ANCHORS);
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
let checkInProgress = false;
let smokeIntervalId = null;
let nextSmokeGradientId = 0;

if (getSeedFromUrl()) resetGame();
else restoreGame();
renderAll();
updateTimerAndHint();
if (isSolved && !winDialog.open) winDialog.showModal();
setInterval(updateTimerAndHint, 250);

const APP_BUILD_ID = document.querySelector('meta[name="app-build"]')?.content || "";
fetch(`./build.json?build=${encodeURIComponent(APP_BUILD_ID)}`, { cache: "no-store" })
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
document.querySelector("#show-solution-button").addEventListener("click", showSolution);
document.querySelector("#clear-board-button").addEventListener("click", resetGame);
document.querySelector("#reset-button").addEventListener("click", () => {
  if (checkInProgress) return;
  if (!window.confirm("Reset the board, timer, and hints for this puzzle?")) return;
  resetGame();
  rulesDialog.close();
});
document.querySelector("#new-puzzle-button").addEventListener("click", generateNewPuzzle);
document.querySelector("#play-again-button").addEventListener("click", () => {
  generateNewPuzzle();
});
document.querySelector("#share-button").addEventListener("click", openShareDialog);
document.querySelector("#native-share-button").addEventListener("click", sharePuzzleLink);
document.querySelector("#copy-link-button").addEventListener("click", copyPuzzleLink);
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => document.getElementById(button.dataset.close).close());
});

gridElement.addEventListener("click", (event) => {
  if (checkInProgress) return;
  const cellButton = event.target.closest(".cell");
  if (!cellButton) return;
  selectCell(Number(cellButton.dataset.index));
});

paletteElement.addEventListener("click", (event) => {
  if (checkInProgress) return;
  const toolButton = event.target.closest(".palette-button");
  if (!toolButton) return;
  selectTool(toolButton.dataset.tool);
});

window.addEventListener("pagehide", saveGame);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGame();
});

function cellIndex(row, col) {
  return row * 8 + col;
}

function createInitialBoard(start = START, finish = FINISH, anchors = ANCHORS) {
  const board = Array(64).fill(null);
  board[cellIndex(start.row, start.col)] = { kind: "track", shape: start.shape, fixed: true };
  board[cellIndex(finish.row, finish.col)] = { kind: "track", shape: finish.shape, fixed: true };
  for (const anchor of anchors) {
    board[cellIndex(anchor.row, anchor.col)] = { kind: "track", shape: anchor.shape, fixed: true, anchor: true };
  }
  return board;
}

function chooseRandomAnchors(route, start, finish, existingBoard = null, random = Math.random) {
  const endpoints = new Set([cellIndex(start.row, start.col), cellIndex(finish.row, finish.col)]);
  const eligible = route.filter((piece) => {
    const index = cellIndex(piece.row, piece.col);
    if (endpoints.has(index)) return false;
    if (!existingBoard) return true;
    const existing = existingBoard[index];
    return !existing || (existing.kind === "track" && existing.shape === piece.shape);
  });
  for (let index = eligible.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [eligible[index], eligible[swapIndex]] = [eligible[swapIndex], eligible[index]];
  }
  const count = Math.min(eligible.length, 1 + Math.floor(random() * 3));
  return eligible.slice(0, count).map(({ row, col, shape }) => ({ row, col, shape }));
}

function isOutwardEndpoint(endpoint) {
  const delta = DIRECTIONS[endpoint.external];
  return Boolean(delta)
    && (endpoint.row + delta.row < 0 || endpoint.row + delta.row > 7
      || endpoint.col + delta.col < 0 || endpoint.col + delta.col > 7);
}

function puzzleEndpoint(row, col, external, internal, name) {
  const shape = Object.entries(PIECES).find(([, piece]) =>
    piece.edges.includes(external) && piece.edges.includes(internal))?.[0];
  return shape ? { row, col, external, internal, shape, name } : null;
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
    if (cell?.anchor) classes.push("is-anchor");
    if (selectedCell === index) classes.push("is-selected");
    if (hintCell === index) classes.push("is-hint");
    if (wrongCells.has(index)) classes.push("is-wrong");
    if (cell?.kind === "block") classes.push("is-blocked");

    let content = "";
    if (cell?.kind === "track") content = trackGraphic(cell.shape);
    if (cell?.kind === "block") content = noEntryGraphic();
    if (!cell && hintCell === index && hintShape) content = trackGraphic(hintShape, "is-ghost");

    const fixedDescription = endpoint ? `, fixed ${endpoint.name.toLowerCase()}` : cell?.anchor ? ", fixed anchor piece" : "";
    const pieceDescription = cell?.kind === "track"
      ? `${PIECES[cell.shape]?.label || "Track"}${cell.fixed ? fixedDescription : ""}`
      : cell?.kind === "block" ? "marked no entry" : "empty";
    return `<button class="${classes.join(" ")}" type="button" role="gridcell" data-index="${index}" aria-label="Row ${row + 1}, column ${col + 1}, ${pieceDescription}" aria-selected="${selectedCell === index}" ${cell?.fixed ? "aria-disabled=\"true\"" : ""}>${content}</button>`;
  }).join("") + '<div class="train-runner" id="train-runner" aria-hidden="true" hidden></div>';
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
  if (isSolved || checkInProgress) return;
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
  if (isSolved || checkInProgress) return;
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
    showMessage("The green endpoints and grey anchor pieces are fixed.", "error");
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
  if (isSolved || checkInProgress || timerRunning) return;
  hasStarted = true;
  timerRunning = true;
  timerStartedAt = Date.now();
  updateTimerAndHint();
  saveGame();
}

function toggleTimer() {
  if (isSolved || checkInProgress) return;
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
  timerButton.disabled = isSolved || checkInProgress;
  checkButton.disabled = isSolved || checkInProgress;

  const remainingMs = Math.max(0, hintCooldownUntil - Date.now());
  const coolingDown = remainingMs > 0;
  hintButton.disabled = coolingDown || isSolved || checkInProgress;
  hintLabel.textContent = coolingDown ? "Hint" : "Hint";
  hintDetail.textContent = coolingDown ? formatTime(remainingMs) : `+${HINT_BASE_PENALTY_SECONDS * (hintCount + 1)}s`;
}

function giveHint() {
  if (isSolved || checkInProgress || Date.now() < hintCooldownUntil) return;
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

async function checkPuzzle() {
  if (isSolved || checkInProgress) return;
  startOnInteraction();
  elapsedBaseMs = getElapsedMs();
  timerRunning = false;
  timerStartedAt = null;
  checkInProgress = true;
  checkButton.disabled = true;
  timerButton.disabled = true;
  hintButton.disabled = true;
  gridElement.setAttribute("aria-busy", "true");
  showMessage("The train is testing your track…", "");
  renderGrid();

  let solved = false;
  try {
    const runner = gridElement.querySelector("#train-runner");
    const trace = traceTrainRoute();
    await animateTrain(runner, trace.points, { crash: !trace.reachedEnd });
    solved = trace.reachedEnd && isValidSolution();

    if (solved) {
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
    } else {
      const clueState = getClueState();
      const message = clueState.underfilled && !clueState.overfilled
        ? "The puzzle is incomplete. Fill the remaining track cells before checking."
        : "That solution is wrong.";
      showMessage(message, "error");
    }
  } catch (error) {
    console.warn("Could not animate the train along the track.", error);
    showMessage("That solution is wrong.", "error");
  } finally {
    stopSmokeEmission();
    checkInProgress = false;
    checkButton.disabled = isSolved;
    gridElement.removeAttribute("aria-busy");
    renderAll();
    saveGame();
    if (solved) winDialog.showModal();
  }
}

function traceTrainRoute() {
  const points = [];
  const visited = new Set();
  let index = cellIndex(START.row, START.col);
  let entry = START.external;
  const initialPort = edgePort(entry);
  const initialDelta = DIRECTIONS[entry];
  points.push({
    x: START.col + initialPort.x + initialDelta.col * 0.72,
    y: START.row + initialPort.y + initialDelta.row * 0.72,
    angle: headingAngle(oppositeDirection(entry)),
  });

  for (let steps = 0; steps < cells.length; steps += 1) {
    if (visited.has(index)) return { points, cellsVisited: visited.size, reachedEnd: false };
    visited.add(index);

    const cell = cells[index];
    const edges = cell?.kind === "track" ? PIECES[cell.shape]?.edges : null;
    if (!edges?.includes(entry)) return { points, cellsVisited: visited.size, reachedEnd: false };
    const exit = edges.find((edge) => edge !== entry);
    if (!exit) return { points, cellsVisited: visited.size, reachedEnd: false };

    appendCellTrace(points, Math.floor(index / 8), index % 8, entry, exit);
    const endpoint = ENDPOINTS.get(index);
    if (endpoint?.name === "End" && exit === endpoint.external) {
      const port = edgePort(exit);
      const delta = DIRECTIONS[exit];
      points.push({
        x: endpoint.col + port.x + delta.col * 0.72,
        y: endpoint.row + port.y + delta.row * 0.72,
        angle: headingAngle(exit),
      });
      return { points, cellsVisited: visited.size, reachedEnd: true };
    }

    const row = Math.floor(index / 8);
    const col = index % 8;
    const delta = DIRECTIONS[exit];
    const nextRow = row + delta.row;
    const nextCol = col + delta.col;
    if (nextRow < 0 || nextRow > 7 || nextCol < 0 || nextCol > 7) {
      return { points, cellsVisited: visited.size, reachedEnd: false };
    }

    const nextIndex = cellIndex(nextRow, nextCol);
    const nextCell = cells[nextIndex];
    if (nextCell?.kind !== "track" || !PIECES[nextCell.shape]?.edges.includes(delta.opposite)) {
      return { points, cellsVisited: visited.size, reachedEnd: false };
    }
    index = nextIndex;
    entry = delta.opposite;
  }
  return { points, cellsVisited: visited.size, reachedEnd: false };
}

function appendCellTrace(points, row, col, entry, exit) {
  const start = edgePort(entry);
  const end = edgePort(exit);
  const startAngle = portAngle(entry);
  const endAngle = portAngle(exit);
  const isCurve = Math.abs(startAngle - endAngle) % 180 !== 0;
  const samples = 10;

  for (let step = 0; step <= samples; step += 1) {
    if (step === 0 && points.length) continue;
    const t = step / samples;
    let x;
    let y;
    let angle;

    if (isCurve) {
      const handle = 0.337;
      const incoming = DIRECTIONS[oppositeDirection(entry)];
      const outgoing = DIRECTIONS[exit];
      const p0 = start;
      const p1 = { x: p0.x + incoming.col * handle, y: p0.y + incoming.row * handle };
      const p3 = end;
      const p2 = { x: p3.x - outgoing.col * handle, y: p3.y - outgoing.row * handle };
      const oneMinus = 1 - t;
      x = oneMinus ** 3 * p0.x + 3 * oneMinus ** 2 * t * p1.x + 3 * oneMinus * t ** 2 * p2.x + t ** 3 * p3.x;
      y = oneMinus ** 3 * p0.y + 3 * oneMinus ** 2 * t * p1.y + 3 * oneMinus * t ** 2 * p2.y + t ** 3 * p3.y;
      const dx = 3 * oneMinus ** 2 * (p1.x - p0.x) + 6 * oneMinus * t * (p2.x - p1.x) + 3 * t ** 2 * (p3.x - p2.x);
      const dy = 3 * oneMinus ** 2 * (p1.y - p0.y) + 6 * oneMinus * t * (p2.y - p1.y) + 3 * t ** 2 * (p3.y - p2.y);
      angle = Math.atan2(dy, dx) * 180 / Math.PI;
    } else {
      x = start.x + (end.x - start.x) * t;
      y = start.y + (end.y - start.y) * t;
      angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
    }

    points.push({ x: col + x, y: row + y, angle });
  }
}

function edgePort(direction) {
  return {
    N: { x: 0.5, y: 0 },
    E: { x: 1, y: 0.5 },
    S: { x: 0.5, y: 1 },
    W: { x: 0, y: 0.5 },
  }[direction];
}

function portAngle(direction) {
  return { N: -90, E: 0, S: 90, W: 180 }[direction];
}

function headingAngle(direction) {
  return { N: -90, E: 0, S: 90, W: 180 }[direction];
}

function oppositeDirection(direction) {
  return DIRECTIONS[direction]?.opposite;
}

async function animateTrain(runner, points, { crash = false } = {}) {
  if (!runner || !points.length) return;
  runner.getAnimations().forEach((animation) => animation.cancel());
  runner.style.backgroundImage = 'url("./icons/TrainWheelSprite.png")';
  runner.style.backgroundSize = `${TRAIN_SPRITE_FRAME_COUNT * 100}% 100%`;
  runner.style.backgroundPosition = "0% 0%";
  runner.style.opacity = "1";
  runner.hidden = false;

  let previousAngle = points[0].angle;
  const adjusted = points.map((point, index) => {
    let angle = point.angle;
    if (index) {
      while (angle - previousAngle > 180) angle -= 360;
      while (angle - previousAngle < -180) angle += 360;
    }
    previousAngle = angle;
    return { ...point, angle };
  });
  const distances = [0];
  for (let i = 1; i < adjusted.length; i += 1) {
    const dx = adjusted[i].x - adjusted[i - 1].x;
    const dy = adjusted[i].y - adjusted[i - 1].y;
    distances.push(distances.at(-1) + Math.hypot(dx, dy));
  }
  const totalDistance = distances.at(-1) || 1;
  const imageAnchorLeft = TRAIN_IMAGE_WIDTH_PERCENT * TRAIN_TRACK_ANCHOR_X;
  const imageAnchorTop = TRAIN_IMAGE_HEIGHT_PERCENT * TRAIN_TRACK_ANCHOR_Y;
  const keyframes = adjusted.map((point, index) => ({
    left: `calc(${point.x / 8 * 100}% - ${imageAnchorLeft}%)`,
    top: `calc(${point.y / 8 * 100}% - ${imageAnchorTop}%)`,
    transform: `rotate(${point.angle}deg)`,
    offset: distances[index] / totalDistance,
  }));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reducedMotion ? 1 : Math.max(650, totalDistance * 440);
  const animation = runner.animate(keyframes, { duration, easing: "linear", fill: "forwards" });
  let spriteFrameRequest = 0;
  if (!reducedMotion) {
    const updateWheelFrame = () => {
      const elapsed = Math.max(0, Number(animation.currentTime) || 0);
      const travelled = Math.min(totalDistance, elapsed / duration * totalDistance);
      const rotationSteps = Math.floor(
        travelled / TRAIN_WHEEL_CIRCUMFERENCE_CELLS * TRAIN_SPRITE_FRAME_COUNT * TRAIN_WHEEL_SPEED_FACTOR,
      );
      const frame = (TRAIN_SPRITE_FRAME_COUNT - (rotationSteps % TRAIN_SPRITE_FRAME_COUNT))
        % TRAIN_SPRITE_FRAME_COUNT;
      runner.style.backgroundPosition = `${frame / (TRAIN_SPRITE_FRAME_COUNT - 1) * 100}% 0%`;
      if (animation.playState === "running") spriteFrameRequest = requestAnimationFrame(updateWheelFrame);
    };
    spriteFrameRequest = requestAnimationFrame(updateWheelFrame);
  }
  startSmokeEmission(runner);
  try {
    await animation.finished;
  } finally {
    if (spriteFrameRequest) cancelAnimationFrame(spriteFrameRequest);
  }
  if (crash) await animateTrainCrash(runner, adjusted.at(-1).angle);
}

async function animateTrainCrash(runner, trackAngle) {
  stopSmokeEmission();
  runner.style.backgroundImage = 'url("./icons/TrainRed.png")';
  runner.style.backgroundSize = "100% 100%";
  runner.style.backgroundPosition = "0% 0%";
  const crashAngle = trackAngle + 15;
  const crashAnimation = runner.animate([
    { transform: `rotate(${trackAngle}deg)`, opacity: 1, offset: 0 },
    { transform: `rotate(${crashAngle}deg)`, opacity: 1, offset: 0.16 },
    { transform: `rotate(${crashAngle}deg)`, opacity: 1, offset: 0.72 },
    { transform: `rotate(${crashAngle}deg)`, opacity: 0, offset: 1 },
  ], { duration: 2700, easing: "ease-out", fill: "forwards" });
  await crashAnimation.finished;
  runner.hidden = true;
}

function startSmokeEmission(runner) {
  stopSmokeEmission();
  smokeLayerElement?.replaceChildren();
  if (!runner || !smokeLayerElement || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  emitSmokePuff(runner);
  smokeIntervalId = window.setInterval(() => emitSmokePuff(runner), CHUFF_INTERVAL_MS);
}

function stopSmokeEmission() {
  if (smokeIntervalId === null) return;
  window.clearInterval(smokeIntervalId);
  smokeIntervalId = null;
}

function emitSmokePuff(runner) {
  if (!runner.isConnected || !smokeLayerElement) return;
  const origin = getChimneyPosition(runner);
  const size = 15 + Math.random() * 7;
  const puff = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  puff.setAttribute("viewBox", "0 0 100 100");
  puff.setAttribute("aria-hidden", "true");
  puff.classList.add("smoke-puff");
  puff.style.left = `${origin.x - size / 2}px`;
  puff.style.top = `${origin.y - size / 2}px`;
  puff.style.width = `${size}px`;
  puff.style.height = `${size}px`;
  puff.style.filter = `blur(${0.7 + Math.random() * 0.6}px)`;
  addSmokeCloud(puff);
  smokeLayerElement.append(puff);

  const rise = Math.max(32, origin.y + size / 2 + 18);
  const drift = -Math.tan(SMOKE_TILT_RADIANS) * rise + (Math.random() - 0.5) * 18;
  const expansion = 3.1 + Math.random() * 0.9;
  const duration = Math.max(1300, rise / 145 * 1000);
  const puffAnimation = puff.animate([
    { offset: 0, opacity: 0.9, transform: "translate(0, 0) scale(0.38)" },
    { offset: 0.62, opacity: 0.56, transform: `translate(${drift * 0.62}px, ${-rise * 0.62}px) scale(2.05)` },
    { offset: 1, opacity: 0, transform: `translate(${drift}px, ${-rise}px) scale(${expansion})` },
  ], { duration, easing: "linear", fill: "forwards" });
  puffAnimation.finished.then(() => puff.remove(), () => puff.remove());
}

function addSmokeCloud(svg) {
  const namespace = "http://www.w3.org/2000/svg";
  const gradientId = `smoke-gradient-${nextSmokeGradientId++}`;
  const defs = document.createElementNS(namespace, "defs");
  const gradient = document.createElementNS(namespace, "radialGradient");
  gradient.id = gradientId;
  gradient.innerHTML = '<stop offset="0%" stop-color="#111" stop-opacity="0.88"/><stop offset="48%" stop-color="#111" stop-opacity="0.68"/><stop offset="78%" stop-color="#111" stop-opacity="0.24"/><stop offset="100%" stop-color="#111" stop-opacity="0"/>';
  defs.append(gradient);
  svg.append(defs);

  const lobeCount = 4 + Math.floor(Math.random() * 3);
  for (let index = 0; index < lobeCount; index += 1) {
    const lobe = document.createElementNS(namespace, "ellipse");
    const radiusX = 19 + Math.random() * 17;
    const radiusY = 18 + Math.random() * 18;
    lobe.setAttribute("cx", `${29 + Math.random() * 42}`);
    lobe.setAttribute("cy", `${29 + Math.random() * 42}`);
    lobe.setAttribute("rx", `${radiusX}`);
    lobe.setAttribute("ry", `${radiusY}`);
    lobe.setAttribute("fill", `url(#${gradientId})`);
    svg.append(lobe);
  }
}

function getChimneyPosition(runner) {
  const style = window.getComputedStyle(runner);
  const left = Number.parseFloat(style.left) || runner.offsetLeft;
  const top = Number.parseFloat(style.top) || runner.offsetTop;
  const width = runner.offsetWidth;
  const height = runner.offsetHeight;
  const [originX = 0, originY = 0] = style.transformOrigin.split(/\s+/).map(Number.parseFloat);
  let a = 1;
  let b = 0;
  let c = 0;
  let d = 1;
  const matrix2d = style.transform.match(/^matrix\(([^)]+)\)$/);
  const matrix3d = style.transform.match(/^matrix3d\(([^)]+)\)$/);
  if (matrix2d) {
    [a, b, c, d] = matrix2d[1].split(",").slice(0, 4).map(Number);
  } else if (matrix3d) {
    const values = matrix3d[1].split(",").map(Number);
    [a, b, c, d] = [values[0], values[1], values[4], values[5]];
  }

  const chimneyX = width * TRAIN_CHIMNEY_X;
  const chimneyY = height * TRAIN_CHIMNEY_Y;
  const localX = originX + a * (chimneyX - originX) + c * (chimneyY - originY);
  const localY = originY + b * (chimneyX - originX) + d * (chimneyY - originY);
  const gridRect = gridElement.getBoundingClientRect();
  return {
    x: gridRect.left + gridElement.clientLeft + left + localX,
    y: gridRect.top + gridElement.clientTop + top + localY,
  };
}

function getClueState(board = cells) {
  const rowCounts = Array(8).fill(0);
  const columnCounts = Array(8).fill(0);
  board.forEach((cell, index) => {
    if (cell?.kind !== "track") return;
    rowCounts[Math.floor(index / 8)] += 1;
    columnCounts[index % 8] += 1;
  });
  return {
    underfilled: rowCounts.some((count, row) => count < ROW_CLUES[row])
      || columnCounts.some((count, column) => count < COLUMN_CLUES[column]),
    overfilled: rowCounts.some((count, row) => count > ROW_CLUES[row])
      || columnCounts.some((count, column) => count > COLUMN_CLUES[column]),
  };
}

function isValidSolution(board = cells, rowClues = ROW_CLUES, columnClues = COLUMN_CLUES, endpoints = ENDPOINTS, start = START, finish = FINISH, anchors = ANCHORS) {
  const rowCounts = Array(8).fill(0);
  const columnCounts = Array(8).fill(0);
  const trackCells = [];
  const graph = new Map();

  board.forEach((cell, index) => {
    if (!cell) return;
    if (cell.kind !== "track") return;
    const row = Math.floor(index / 8);
    const col = index % 8;
    rowCounts[row] += 1;
    columnCounts[col] += 1;
    trackCells.push(index);
    graph.set(index, new Set());
  });

  if (rowCounts.some((count, row) => count !== rowClues[row])) return false;
  if (columnCounts.some((count, col) => count !== columnClues[col])) return false;
  if (!endpoints.has(cellIndex(start.row, start.col)) || !endpoints.has(cellIndex(finish.row, finish.col))) return false;
  if (!isOutwardEndpoint(start) || !isOutwardEndpoint(finish)) return false;
  if (anchors.some((anchor) => {
    const index = cellIndex(anchor.row, anchor.col);
    return endpoints.has(index) || board[index]?.kind !== "track"
      || board[index]?.shape !== anchor.shape || !board[index]?.fixed;
  })) return false;

  for (const index of trackCells) {
    const cell = board[index];
    const endpoint = endpoints.get(index);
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
      const nextCell = board[nextIndex];
      if (nextCell?.kind !== "track") return false;
      if (!PIECES[nextCell.shape]?.edges.includes(delta.opposite)) return false;
      graph.get(index).add(nextIndex);
      internalConnections += 1;
    }

    const expectedInternal = endpoint ? 1 : 2;
    if (internalConnections !== expectedInternal) return false;
  }

  const startIndex = cellIndex(start.row, start.col);
  const finishIndex = cellIndex(finish.row, finish.col);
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

function generatePuzzleFromRoute(route, start = START, finish = FINISH, anchors = [], maxSearchNodes = Infinity) {
  if (!Array.isArray(anchors) || anchors.length > 3) throw new Error("Puzzle may contain at most three anchor pieces.");
  const solution = route.map((piece) => ({ ...piece }));
  const rowClues = Array(8).fill(0);
  const columnClues = Array(8).fill(0);
  const occupied = new Set();
  const endpoints = new Map([[cellIndex(start.row, start.col), start], [cellIndex(finish.row, finish.col), finish]]);
  const anchorsByCell = new Map(anchors.map((anchor) => [cellIndex(anchor.row, anchor.col), anchor]));
  const anchorIndices = new Set();
  for (const anchor of anchors) {
    const index = cellIndex(anchor.row, anchor.col);
    if (!Number.isInteger(anchor.row) || !Number.isInteger(anchor.col)
      || anchor.row < 0 || anchor.row > 7 || anchor.col < 0 || anchor.col > 7
      || !PIECES[anchor.shape] || endpoints.has(index) || anchorIndices.has(index)) {
      throw new Error("Puzzle contains an invalid or duplicate anchor piece.");
    }
    anchorIndices.add(index);
  }
  const board = createInitialBoard(start, finish, anchors);

  for (const piece of solution) {
    if (!Number.isInteger(piece.row) || !Number.isInteger(piece.col)
      || piece.row < 0 || piece.row > 7 || piece.col < 0 || piece.col > 7
      || !PIECES[piece.shape]) {
      throw new Error("Puzzle route contains an invalid cell or track piece.");
    }
    const index = cellIndex(piece.row, piece.col);
    if (occupied.has(index)) throw new Error("Puzzle route visits a cell more than once.");
    const anchor = anchorsByCell.get(index);
    if (anchor && anchor.shape !== piece.shape) throw new Error("Anchor piece does not match the puzzle route.");
    occupied.add(index);
    rowClues[piece.row] += 1;
    columnClues[piece.col] += 1;
    board[index] = { kind: "track", shape: piece.shape, ...(endpoints.has(index) || anchor ? { fixed: true } : {}), ...(anchor ? { anchor: true } : {}) };
  }

  if (cellIndex(solution[0]?.row, solution[0]?.col) !== cellIndex(start.row, start.col)
    || cellIndex(solution.at(-1)?.row, solution.at(-1)?.col) !== cellIndex(finish.row, finish.col)
    || !isValidSolution(board, rowClues, columnClues, endpoints, start, finish, anchors)) {
    throw new Error("Puzzle route does not form a valid track solution.");
  }

  const solutionCount = countPuzzleSolutions(rowClues, columnClues, 2, start, finish, anchors, maxSearchNodes);
  if (solutionCount !== 1) {
    throw new Error(`Puzzle must have exactly one solution; found ${solutionCount >= 2 ? "multiple" : "none"}.`);
  }
  return { solution, rowClues, columnClues, solutionCount, start, finish, anchors: anchors.map((anchor) => ({ ...anchor })) };
}

function countPuzzleSolutions(rowClues, columnClues, limit = 2, start = START, finish = FINISH, anchors = [], maxSearchNodes = Infinity) {
  if (rowClues.length !== 8 || columnClues.length !== 8
    || rowClues.some((count) => !Number.isInteger(count) || count < 0 || count > 8)
    || columnClues.some((count) => !Number.isInteger(count) || count < 0 || count > 8)) return 0;
  const total = rowClues.reduce((sum, count) => sum + count, 0);
  if (total !== columnClues.reduce((sum, count) => sum + count, 0)
    || total < 2 || total > 64
    || rowClues[start.row] < 1 || rowClues[finish.row] < 1
    || columnClues[start.col] < 1 || columnClues[finish.col] < 1) return 0;

  const countsByRow = Array(8).fill(0);
  const countsByColumn = Array(8).fill(0);
  const anchorsByCell = new Map(anchors.map((anchor) => [cellIndex(anchor.row, anchor.col), anchor]));
  const endpointIndices = new Set([cellIndex(start.row, start.col), cellIndex(finish.row, finish.col)]);
  const anchorIndices = new Set();
  if (anchors.length > 3 || anchors.some((anchor) => {
    const index = cellIndex(anchor.row, anchor.col);
    const invalid = !Number.isInteger(anchor.row) || !Number.isInteger(anchor.col)
      || anchor.row < 0 || anchor.row > 7 || anchor.col < 0 || anchor.col > 7
      || !PIECES[anchor.shape] || endpointIndices.has(index) || anchorIndices.has(index);
    anchorIndices.add(index);
    return invalid;
  })) return 0;
  const path = [cellIndex(start.row, start.col)];
  const visited = new Set(path);
  countsByRow[start.row] += 1;
  countsByColumn[start.col] += 1;
  const startInternal = PIECES[start.shape].edges.find((edge) => edge !== start.external);
  const finishInternal = PIECES[finish.shape].edges.find((edge) => edge !== finish.external);
  const finishApproach = DIRECTIONS[finishInternal].opposite;
  let solutions = 0;
  let searchNodes = 0;
  let searchLimitReached = false;

  function hasClueRoom() {
    for (let row = 0; row < 8; row += 1) {
      let open = 0;
      for (let col = 0; col < 8; col += 1) if (!visited.has(cellIndex(row, col))) open += 1;
      if (countsByRow[row] > rowClues[row] || countsByRow[row] + open < rowClues[row]) return false;
    }
    for (let col = 0; col < 8; col += 1) {
      let open = 0;
      for (let row = 0; row < 8; row += 1) if (!visited.has(cellIndex(row, col))) open += 1;
      if (countsByColumn[col] > columnClues[col] || countsByColumn[col] + open < columnClues[col]) return false;
    }
    return true;
  }

  function buildBoard() {
    const candidate = createInitialBoard(start, finish, anchors);
    for (let index = 0; index < path.length; index += 1) {
      const cell = path[index];
      const row = Math.floor(cell / 8);
      const col = cell % 8;
      const edges = [];
      if (index === 0) edges.push(start.external);
      else edges.push(directionBetween(cell, path[index - 1]));
      if (index === path.length - 1) edges.push(finish.external);
      else edges.push(directionBetween(cell, path[index + 1]));
      const shape = Object.entries(PIECES).find(([, piece]) => edges.every((edge) => piece.edges.includes(edge)) && piece.edges.every((edge) => edges.includes(edge)))?.[0];
      if (!shape) return null;
      if ((index === 0 && shape !== start.shape) || (index === path.length - 1 && shape !== finish.shape)) return null;
      const anchor = anchorsByCell.get(cell);
      if (anchor && anchor.shape !== shape) return null;
      candidate[cell] = { kind: "track", shape, ...(cell === cellIndex(start.row, start.col) || cell === cellIndex(finish.row, finish.col) || anchor ? { fixed: true } : {}), ...(anchor ? { anchor: true } : {}) };
    }
    return candidate;
  }

  function search(current) {
    if (solutions >= limit || searchLimitReached) return;
    searchNodes += 1;
    if (searchNodes > maxSearchNodes) {
      searchLimitReached = true;
      return;
    }
    if (current === cellIndex(finish.row, finish.col)) {
      if (countsByRow.every((count, row) => count === rowClues[row])
        && countsByColumn.every((count, col) => count === columnClues[col])
        && anchors.every((anchor) => visited.has(cellIndex(anchor.row, anchor.col)))) {
        const candidate = buildBoard();
        const endpointMap = new Map([[cellIndex(start.row, start.col), start], [cellIndex(finish.row, finish.col), finish]]);
        if (candidate && isValidSolution(candidate, rowClues, columnClues, endpointMap, start, finish, anchors)) solutions += 1;
      }
      return;
    }
    if (path.length >= total || !hasClueRoom()) return;

    const row = Math.floor(current / 8);
    const col = current % 8;
    const directions = Object.keys(DIRECTIONS);
    for (const direction of directions) {
      if (path.length === 1 && direction !== startInternal) continue;
      const delta = DIRECTIONS[direction];
      const nextRow = row + delta.row;
      const nextCol = col + delta.col;
      if (nextRow < 0 || nextRow > 7 || nextCol < 0 || nextCol > 7) continue;
      const next = cellIndex(nextRow, nextCol);
      if (visited.has(next)) continue;
      if (next === cellIndex(finish.row, finish.col) && direction !== finishApproach) continue;
      if (next !== cellIndex(finish.row, finish.col) && path.length + 1 >= total) continue;

      path.push(next);
      visited.add(next);
      countsByRow[nextRow] += 1;
      countsByColumn[nextCol] += 1;
      if (hasClueRoom()) search(next);
      countsByRow[nextRow] -= 1;
      countsByColumn[nextCol] -= 1;
      visited.delete(next);
      path.pop();
      if (solutions >= limit) return;
    }
  }

  search(path[0]);
  return searchLimitReached ? limit : solutions;
}

function generateRandomPuzzleCandidate(random = Math.random) {
  const boundary = [];
  for (let i = 1; i < 7; i += 1) boundary.push({ row: 0, col: i }, { row: 7, col: i }, { row: i, col: 0 }, { row: i, col: 7 });

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const startCell = boundary[Math.floor(random() * boundary.length)];
    let finishCell = boundary[Math.floor(random() * boundary.length)];
    while (cellIndex(finishCell.row, finishCell.col) === cellIndex(startCell.row, startCell.col)) {
      finishCell = boundary[Math.floor(random() * boundary.length)];
    }
    const externalFor = ({ row, col }) => row === 0 ? "N" : row === 7 ? "S" : col === 0 ? "W" : "E";
    const startExternal = externalFor(startCell);
    const finishExternal = externalFor(finishCell);
    const startIndex = cellIndex(startCell.row, startCell.col);
    const finishIndex = cellIndex(finishCell.row, finishCell.col);
    const path = [startIndex];
    const visited = new Set(path);
    let current = startIndex;

    for (let step = 0; step < 63; step += 1) {
      if (path.length >= 17 && current !== startIndex) {
        const options = Object.keys(DIRECTIONS).filter((direction) => {
          const delta = DIRECTIONS[direction];
          const row = Math.floor(current / 8) + delta.row;
          const col = (current % 8) + delta.col;
          return row >= 0 && row < 8 && col >= 0 && col < 8
            && cellIndex(row, col) === finishIndex;
        });
        if (options.length && random() < 0.38) {
          path.push(finishIndex);
          break;
        }
      }

      const choices = Object.keys(DIRECTIONS).filter((direction) => {
        const delta = DIRECTIONS[direction];
        const row = Math.floor(current / 8) + delta.row;
        const col = (current % 8) + delta.col;
        if (row < 0 || row > 7 || col < 0 || col > 7) return false;
        const next = cellIndex(row, col);
        return !visited.has(next) && (next !== finishIndex || path.length >= 16);
      });
      if (!choices.length) break;
      const direction = choices[Math.floor(random() * choices.length)];
      const delta = DIRECTIONS[direction];
      current = cellIndex(Math.floor(current / 8) + delta.row, (current % 8) + delta.col);
      path.push(current);
      visited.add(current);
      if (current === finishIndex) break;
    }
    if (path.at(-1) !== finishIndex || path.length < 17 || path.length > 34) continue;

    const startInternal = directionBetween(path[0], path[1]);
    const finishInternal = directionBetween(path.at(-1), path.at(-2));
    const start = puzzleEndpoint(startCell.row, startCell.col, startExternal, startInternal, "Start");
    const finish = puzzleEndpoint(finishCell.row, finishCell.col, finishExternal, finishInternal, "End");
    if (!start || !finish) continue;
    const route = path.map((index, position) => {
      const row = Math.floor(index / 8);
      const col = index % 8;
      const edges = [];
      if (position === 0) edges.push(start.external);
      else edges.push(directionBetween(index, path[position - 1]));
      if (position === path.length - 1) edges.push(finish.external);
      else edges.push(directionBetween(index, path[position + 1]));
      const shape = Object.entries(PIECES).find(([, piece]) =>
        piece.edges.length === edges.length && edges.every((edge) => piece.edges.includes(edge)))?.[0];
      return { row, col, shape };
    });
    try {
      const anchors = chooseRandomAnchors(route, start, finish, null, random);
      return generatePuzzleFromRoute(route, start, finish, anchors, 12000);
    } catch (error) {
      // Most random routes have ambiguous clues; keep trying until one is unique.
    }
  }
  return null;
}

function transformPuzzle(puzzle, transformIndex) {
  const reflect = transformIndex >= 4;
  const turns = transformIndex % 4;
  const point = (row, col) => {
    if (reflect) col = 7 - col;
    for (let turn = 0; turn < turns; turn += 1) [row, col] = [col, 7 - row];
    return { row, col };
  };
  const direction = (name) => {
    let { row, col } = DIRECTIONS[name];
    if (reflect) col = -col;
    for (let turn = 0; turn < turns; turn += 1) [row, col] = [col, -row];
    return Object.entries(DIRECTIONS).find(([, delta]) => delta.row === row && delta.col === col)?.[0];
  };
  const startPoint = point(puzzle.start.row, puzzle.start.col);
  const finishPoint = point(puzzle.finish.row, puzzle.finish.col);
  const start = { ...puzzle.start, ...startPoint, external: direction(puzzle.start.external), name: "Start" };
  const finish = { ...puzzle.finish, ...finishPoint, external: direction(puzzle.finish.external), name: "End" };
  const routeCells = puzzle.solution.map((piece) => point(piece.row, piece.col));
  const route = routeCells.map((cell, index) => {
    const edges = [];
    if (index === 0) edges.push(start.external);
    else edges.push(directionBetweenPoints(cell, routeCells[index - 1]));
    if (index === routeCells.length - 1) edges.push(finish.external);
    else edges.push(directionBetweenPoints(cell, routeCells[index + 1]));
    const shape = Object.entries(PIECES).find(([, piece]) => piece.edges.every((edge) => edges.includes(edge)) && edges.every((edge) => piece.edges.includes(edge)))?.[0];
    return { ...cell, shape };
  });
  const anchors = (puzzle.anchors || []).map((anchor) => {
    const position = point(anchor.row, anchor.col);
    const transformedPiece = route.find((piece) => piece.row === position.row && piece.col === position.col);
    return { ...position, shape: transformedPiece?.shape || anchor.shape };
  });
  start.shape = route[0].shape;
  finish.shape = route.at(-1).shape;
  return { route, start, finish, anchors };
}

function installPuzzle(route, start, finish, anchors = [], puzzle = generatePuzzleFromRoute(route, start, finish, anchors)) {
  START = { ...start };
  FINISH = { ...finish };
  ANCHORS = puzzle.anchors.map((anchor) => ({ ...anchor }));
  SOLUTION = puzzle.solution.map((piece) => ({ ...piece }));
  ENDPOINTS = new Map([[cellIndex(START.row, START.col), START], [cellIndex(FINISH.row, FINISH.col), FINISH]]);
  PUZZLE = puzzle;
  ROW_CLUES = puzzle.rowClues;
  COLUMN_CLUES = puzzle.columnClues;
  SOLUTION_BY_CELL = new Map(puzzle.solution.map((piece) => [cellIndex(piece.row, piece.col), piece]));
}

function generateNewPuzzle() {
  if (checkInProgress) return;
  const replace = !isSolved && (hasStarted || cells.some((cell, index) => cell && !ENDPOINTS.has(index)));
  if (replace && !window.confirm("Start a new puzzle? Your progress on this puzzle will be cleared.")) return;

  activePuzzleSeed = createRandomSeed();
  installSeededPuzzle(activePuzzleSeed);
  resetGame();
  rulesDialog.close();
  showMessage("A new puzzle is ready. Start by connecting the green endpoints.", "");
  saveGame();
}

function getSeedFromUrl() {
  const seed = new URLSearchParams(window.location.search).get("seed");
  return seed && /^[a-zA-Z0-9_-]{1,40}$/.test(seed) ? seed : null;
}

function createSeededRandom(seed) {
  let state = 2166136261;
  for (const character of seed) {
    state ^= character.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function generatePuzzleForSeed(seed) {
  const random = createSeededRandom(seed);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const candidate = generateRandomPuzzleCandidate(random);
    if (candidate) return candidate;
  }
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const transformed = transformPuzzle(
      { solution: INITIAL_SOLUTION, start: INITIAL_START, finish: INITIAL_FINISH, anchors: [] },
      1 + Math.floor(random() * 7),
    );
    const anchors = chooseRandomAnchors(transformed.route, transformed.start, transformed.finish, null, random);
    try {
      return generatePuzzleFromRoute(transformed.route, transformed.start, transformed.finish, anchors);
    } catch (error) {
      // Keep the seed deterministic while trying other anchor placements.
    }
  }
  throw new Error("Could not generate a uniquely solvable puzzle for this seed.");
}

function installSeededPuzzle(seed) {
  const puzzle = generatePuzzleForSeed(seed);
  installPuzzle(puzzle.solution, puzzle.start, puzzle.finish, puzzle.anchors, puzzle);
}

function createRandomSeed() {
  const words = new Uint32Array(2);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(words);
  else { words[0] = Math.random() * 0xFFFFFFFF; words[1] = Math.random() * 0xFFFFFFFF; }
  return [...words].map((word) => word.toString(36)).join("");
}

function puzzleShareUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("seed", activePuzzleSeed || (activePuzzleSeed = createRandomSeed()));
  return url.href;
}

function openShareDialog() {
  if (!activePuzzleSeed) {
    activePuzzleSeed = createRandomSeed();
    installSeededPuzzle(activePuzzleSeed);
    resetGame();
    showMessage("A shareable seeded puzzle is ready.", "");
  }
  const link = puzzleShareUrl();
  shareSeedElement.textContent = `Puzzle seed: ${activePuzzleSeed}`;
  const imageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=${encodeURIComponent(link)}`;
  qrCodeElement.innerHTML = `<img src="${imageUrl}" alt="QR code linking to this puzzle" width="240" height="240">`;
  shareDialog.showModal();
}

async function sharePuzzleLink() {
  const url = puzzleShareUrl();
  if (!navigator.share) return copyPuzzleLink();
  try {
    await navigator.share({ title: "Track Puzzle", text: "Play this track puzzle", url });
  } catch (error) {
    if (error.name !== "AbortError") showMessage("Could not open the share sheet. You can copy the link instead.", "error");
  }
}

async function copyPuzzleLink() {
  const url = puzzleShareUrl();
  try {
    await navigator.clipboard.writeText(url);
    showMessage("Puzzle link copied.", "success");
  } catch {
    window.prompt("Copy this puzzle link:", url);
  }
}

function directionBetween(from, to) {
  const rowDelta = Math.floor(to / 8) - Math.floor(from / 8);
  const colDelta = (to % 8) - (from % 8);
  return Object.entries(DIRECTIONS).find(([, delta]) => delta.row === rowDelta && delta.col === colDelta)?.[0];
}

function directionBetweenPoints(from, to) {
  const rowDelta = to.row - from.row;
  const colDelta = to.col - from.col;
  return Object.entries(DIRECTIONS).find(([, delta]) => delta.row === rowDelta && delta.col === colDelta)?.[0];
}

function findWrongCells() {
  const wrong = new Set();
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
        if (!cell.fixed) wrong.add(index);
        if (!nextCell.fixed) wrong.add(nextIndex);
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
    seed: activePuzzleSeed,
    puzzle: { start: START, finish: FINISH, solution: SOLUTION, anchors: ANCHORS },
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
    activePuzzleSeed = typeof saved.seed === "string" ? saved.seed : null;
    if (saved.puzzle?.start && saved.puzzle?.finish && Array.isArray(saved.puzzle.solution)) {
      const savedAnchors = Array.isArray(saved.puzzle.anchors)
        ? saved.puzzle.anchors
        : chooseRandomAnchors(saved.puzzle.solution, saved.puzzle.start, saved.puzzle.finish, saved.cells);
      const restoredPuzzle = generatePuzzleFromRoute(saved.puzzle.solution, saved.puzzle.start, saved.puzzle.finish, savedAnchors);
      installPuzzle(restoredPuzzle.solution, restoredPuzzle.start, restoredPuzzle.finish, restoredPuzzle.anchors, restoredPuzzle);
    }
    const fixedPieces = createInitialBoard();
    cells = saved.cells.map((cell, index) => {
      if (fixedPieces[index]?.fixed) return fixedPieces[index];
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
  if (checkInProgress) return;
  if (winDialog.open) winDialog.close();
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

function showSolution() {
  if (checkInProgress) return;
  cells = createInitialBoard();
  for (const piece of SOLUTION) {
    cells[cellIndex(piece.row, piece.col)] = {
      kind: "track",
      shape: piece.shape,
      ...(ENDPOINTS.has(cellIndex(piece.row, piece.col)) ? { fixed: true }
        : ANCHORS.some((anchor) => cellIndex(anchor.row, anchor.col) === cellIndex(piece.row, piece.col)) ? { fixed: true, anchor: true } : {}),
    };
  }
  activeTool = null;
  selectedCell = null;
  clearHint();
  isSolved = false;
  showMessage("Solution displayed. Press Check to confirm it.", "");
  renderAll();
  saveGame();
}
