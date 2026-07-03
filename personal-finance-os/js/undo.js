/* ============================================================
   undo.js — unlimited undo/redo via before/after snapshots of
   the undoable data slices. store.commit() pushes entries here.
   ============================================================ */
(function (PF) {
  "use strict";

  const undoStack = [];
  const redoStack = [];
  const MAX = 500; // "unlimited" within reason — snapshots are small strings

  function push(entry) {
    undoStack.push(entry);
    if (undoStack.length > MAX) undoStack.shift();
    redoStack.length = 0;
    refreshButtons();
  }

  function undo() {
    const e = undoStack.pop();
    if (!e) return false;
    redoStack.push(e);
    PF.store.restoreSnapshot(e.before);
    PF.ui.toast(`↩️ Undid: ${e.label}`, {
      action: { label: "Redo", fn: redo },
    });
    refreshButtons();
    return true;
  }

  function redo() {
    const e = redoStack.pop();
    if (!e) return false;
    undoStack.push(e);
    PF.store.restoreSnapshot(e.after);
    PF.ui.toast(`↪️ Redid: ${e.label}`);
    refreshButtons();
    return true;
  }

  /** Restore state to just before undo entry at index i (History drawer). */
  function restoreTo(i) {
    let last = null;
    while (undoStack.length > i) {
      last = undoStack.pop();
      redoStack.push(last);
    }
    if (last) {
      PF.store.restoreSnapshot(last.before);
      PF.ui.toast(`⏪ Restored to before “${last.label}”`);
    }
    refreshButtons();
  }

  function refreshButtons() {
    const u = document.getElementById("btn-undo");
    const r = document.getElementById("btn-redo");
    if (u) u.disabled = undoStack.length === 0;
    if (r) r.disabled = redoStack.length === 0;
  }

  PF.undo = {
    push, undo, redo, restoreTo, refreshButtons,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    stack: () => undoStack,
  };
})(window.PF);
