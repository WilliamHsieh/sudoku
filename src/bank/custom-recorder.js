import { withBankLock } from "./write-lock.js";
import { fromSnapshot, toSnapshot } from "../game/snapshot.js";
import { newGame } from "../game/game.js";

export const CUSTOM_SAVES_KEY = "sudoku-bank-custom-v1";
export const CUSTOM_LABEL = "Custom puzzle";
/** Custom boards have no rating or unlock evidence. They use the shared bank lock,
 * but never enter the rated attempt log.
 * @typedef {{attemptId:string, puzzle:string, snapshot:import('../game/snapshot.js').Snapshot, elapsed:number, updatedAt:number, completed:boolean, label?:string, createdAt?:number, unplayed?:true}} CustomSlot
 */
/** @param {import('./types.js').Storage} storage @returns {Record<string,CustomSlot>} */
function read(storage) {
  const text = storage.getItem(CUSTOM_SAVES_KEY);
  if (text === null) return {};
  const data = JSON.parse(text);
  if (
    data?.schema !== 1 ||
    !data.slots ||
    Array.isArray(data.slots) ||
    typeof data.slots !== "object"
  )
    throw new Error("Could not read custom saves.");
  for (const [id, slot] of Object.entries(data.slots)) {
    if (
      id !== slot.attemptId ||
      slot.puzzle !== slot.snapshot?.puzzle ||
      !Number.isSafeInteger(slot.elapsed) ||
      slot.elapsed < 0 ||
      !Number.isSafeInteger(slot.updatedAt) ||
      slot.updatedAt <= 0 ||
      typeof slot.completed !== "boolean" ||
      (slot.unplayed !== undefined &&
        (slot.unplayed !== true || slot.completed || slot.elapsed !== 0))
    )
      throw new Error("Invalid custom save.");
    fromSnapshot(slot.snapshot);
  }
  return data.slots;
}
/** @param {{storage?:import('./types.js').Storage,locks?:Pick<LockManager,'request'>|null}} [options] */
export function createCustomRecorder(options = {}) {
  const storage = options.storage ?? localStorage;
  const locks = options.locks === undefined ? navigator.locks : options.locks;
  let id = "";
  let label = CUSTOM_LABEL;
  let createdAt = 0;
  let expected = null;
  let last = "";
  let draining = null;
  let discarded = false;
  const jobs = [];
  function write(slots) {
    const text = JSON.stringify({ schema: 1, slots });
    storage.setItem(CUSTOM_SAVES_KEY, text);
    if (storage.getItem(CUSTOM_SAVES_KEY) !== text)
      throw new Error("Could not verify custom save.");
  }
  function drain() {
    if (!draining)
      draining = withBankLock(locks, () => {
        while (jobs.length) {
          const value = jobs[0];
          const slots = read(storage);
          const current = JSON.stringify(slots[id] ?? null);
          const next = JSON.stringify(value);
          if (current !== expected && current !== next)
            throw new Error("Custom game changed in another tab.");
          write({ ...slots, [id]: value });
          expected = next;
          jobs.shift();
        }
      })
        .catch(() => {})
        .finally(() => {
          draining = null;
        });
    return draining;
  }
  return {
    get label() {
      return label;
    },
    get attemptId() {
      return id;
    },
    /** @param {string} [attemptId] @param {string} [name] */
    async open(attemptId = crypto.randomUUID(), name = CUSTOM_LABEL) {
      return withBankLock(locks, () => {
        const slots = read(storage);
        id = attemptId;
        discarded = false;
        last = "";
        label = slots[id]?.label ?? name;
        createdAt = slots[id]?.createdAt ?? slots[id]?.updatedAt ?? Date.now();
        expected = JSON.stringify(slots[id] ?? null);
        return slots[id] ?? null;
      });
    },
    /** @param {import('../game/snapshot.js').Snapshot} snapshot @param {number} elapsed @param {boolean} completed @param {boolean} [unplayed] */
    save(snapshot, elapsed, completed, unplayed = false) {
      if (discarded) return;
      const content = JSON.stringify({ snapshot, elapsed, completed, unplayed });
      if (content === last) return;
      last = content;
      jobs.push({
        attemptId: id,
        label,
        puzzle: snapshot.puzzle,
        snapshot: structuredClone(snapshot),
        elapsed,
        completed,
        ...(unplayed ? { unplayed: /** @type {const} */ (true) } : {}),
        createdAt,
        updatedAt: Date.now(),
      });
      void drain();
    },
    async flush(strict = false) {
      await drain();
      if (jobs.length && strict) throw new Error("Could not save custom game. Please retry.");
      return { ok: !jobs.length };
    },
    /** Discard progress while retaining the board's original place in the Custom list.
     * @param {string} attemptId */
    async abandon(attemptId) {
      await this.flush(true);
      return withBankLock(locks, () => {
        const slots = read(storage);
        const slot = slots[attemptId];
        if (!slot || slot.unplayed) return true;
        if (slot.completed) return false;
        const opened = slot.createdAt ?? slot.updatedAt;
        const earlier = Object.values(slots).some(
          (s) =>
            s.puzzle === slot.puzzle &&
            ((s.createdAt ?? s.updatedAt) < opened ||
              ((s.createdAt ?? s.updatedAt) === opened && s.attemptId.localeCompare(attemptId) < 0))
        );
        if (earlier) delete slots[attemptId];
        else
          slots[attemptId] = {
            ...slot,
            snapshot: toSnapshot(newGame(slot.puzzle, { notesMode: "auto" })),
            createdAt: opened,
            updatedAt: opened,
            elapsed: 0,
            unplayed: true,
          };
        write(slots);
        if (id === attemptId) discarded = true;
        return true;
      });
    },
    async list() {
      return (await this.all()).filter((s) => !s.completed && !s.unplayed);
    },
    async all() {
      return withBankLock(locks, () =>
        Object.values(read(storage)).sort((a, b) => b.updatedAt - a.updatedAt)
      );
    },
  };
}
/** One record per board (its givens), numbered in first-opened order.
 * The first completion dates the solve. The latest completion supplies the saved time.
 * @param {CustomSlot[]} slots */
export function customPuzzles(slots) {
  const opened = (/** @type {CustomSlot} */ s) => s.createdAt ?? s.updatedAt;
  /** @type {Map<string, CustomSlot[]>} */
  const boards = new Map();
  for (const s of [...slots].sort(
    (a, b) => opened(a) - opened(b) || a.attemptId.localeCompare(b.attemptId)
  ))
    boards.set(s.puzzle, [...(boards.get(s.puzzle) ?? []), s]);
  return [...boards.values()].map((group, i) => {
    const solves = group.filter((s) => s.completed).sort((a, b) => a.updatedAt - b.updatedAt);
    const active = group
      .filter((s) => !s.completed && !s.unplayed)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    const label = group[0].label ?? CUSTOM_LABEL;
    const puzzleDate = /^(?:Daily|NYT) (\d{4}-\d{2}-\d{2}) · /.exec(label)?.[1] ?? null;
    const latest = solves.at(-1);
    const solveMs = latest ? latest.elapsed * 1000 : null;
    return {
      puzzle: { digits: group[0].puzzle },
      index: i + 1,
      name: label === CUSTOM_LABEL ? `Custom #${i + 1}` : label,
      label,
      source: label === CUSTOM_LABEL ? null : label.replace(/ \d{4}-\d{2}-\d{2} ·/, ""),
      puzzleDate,
      openedAt: opened(group[0]),
      playedAt: Math.max(...group.map((s) => s.updatedAt)),
      state: active ? (latest ? "replaying" : "in_progress") : latest ? "solved" : "unsolved",
      unplayedAttemptId: group.find((s) => s.unplayed)?.attemptId,
      solves,
      solvedAt: solves[0]?.updatedAt ?? null,
      solveMs,
      ...(active && latest ? { bestMs: solveMs } : {}),
      active: active
        ? {
            attemptId: active.attemptId,
            effectiveMs: active.elapsed * 1000,
            updatedAt: active.updatedAt,
            answers: active.snapshot.answers,
          }
        : null,
    };
  });
}
