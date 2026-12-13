// Top 10 storage (localStorage via SaveData, in memory if storage is blocked).
const Leaderboard = (() => {
  const LB = CONFIG.LEADERBOARD;

  function valid(e) {
    return e && typeof e.name === 'string' && Number.isFinite(e.score) && (e.mode === 'S' || e.mode === 'E');
  }

  let entries = (() => {
    const v = SaveData.get('leaderboard', []);
    return Array.isArray(v) ? v.filter(valid).sort((a, b) => b.score - a.score).slice(0, LB.SIZE) : [];
  })();

  function save() { SaveData.set('leaderboard', entries); }

  function list() { return entries; }

  function qualifies(score) {
    return score > 0 && (entries.length < LB.SIZE || score > entries[entries.length - 1].score);
  }

  function isBest(score) {
    return score > 0 && (entries.length === 0 || score > entries[0].score);
  }

  // Returns the 0-based rank of the new entry, or -1 if it did not make the list
  function add(name, score, mode) {
    const e = { name: String(name).slice(0, LB.NAME_LENGTH), score: Math.round(score), mode, time: Date.now() };
    entries.push(e);
    entries.sort((a, b) => b.score - a.score || a.time - b.time);
    entries = entries.slice(0, LB.SIZE);
    save();
    return entries.indexOf(e);
  }

  function reset() {
    entries = [];
    save();
  }

  return { list, qualifies, isBest, add, reset };
})();
