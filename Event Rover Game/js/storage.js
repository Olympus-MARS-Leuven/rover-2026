// Safe localStorage wrapper: never throws, falls back to memory if storage is blocked.
const SaveData = (() => {
  const PREFIX = 'olympusMars.';
  const memory = {};

  function get(key, fallback) {
    try {
      const raw = window.localStorage.getItem(PREFIX + key);
      if (raw !== null) return JSON.parse(raw);
    } catch (e) { /* storage blocked or bad JSON */ }
    return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : fallback;
  }

  function set(key, value) {
    memory[key] = value;
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) { /* keep the in-memory copy */ }
  }

  return { get, set };
})();

// Persistent player-facing settings.
const Settings = {
  lang: SaveData.get('lang', 'en'),
  hard: SaveData.get('hard', false),     // hard mode: lidar only
  muted: SaveData.get('muted', false),

  save() {
    SaveData.set('lang', this.lang);
    SaveData.set('hard', this.hard);
    SaveData.set('muted', this.muted);
  },
};
