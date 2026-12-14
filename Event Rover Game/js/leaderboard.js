// Top 10 storage (localStorage via SaveData, in memory if storage is blocked).
const Leaderboard = (() => {
  const LB = CONFIG.LEADERBOARD;

  function valid(e) {
    return e && typeof e.name === 'string' && Number.isFinite(e.score) && ['N', 'H', 'S', 'E'].includes(e.mode);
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

  // One line per name: a name already on the list keeps only its best score.
  // Returns the 0-based rank of that name's entry, or -1 if it is not on the list.
  function add(name, score, mode) {
    const e = { name: String(name).slice(0, LB.NAME_LENGTH), score: Math.round(score), mode, time: Date.now() };
    const old = entries.find((o) => o.name.trim().toUpperCase() === e.name.trim().toUpperCase());
    if (old && old.score >= e.score) return entries.indexOf(old);
    if (old) entries.splice(entries.indexOf(old), 1);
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
