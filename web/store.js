// What the browser keeps between visits. It stays in this browser on this device.

(function (root) {
  "use strict";

  const KEY = "cmy-decoy";
  const VERSION = 1;

  // A browser can refuse storage, in private windows for one. The page then runs without saving.
  function open() {
    try {
      const storage = root.localStorage;
      storage.setItem(KEY + "-check", "1");
      storage.removeItem(KEY + "-check");
      return storage;
    } catch (problem) {
      console.warn("This browser is not saving changes.", problem);
      return null;
    }
  }

  const storage = open();

  // The saved data, or null on a first visit. Data this page cannot read is dropped.
  function load() {
    if (!storage) return null;
    const text = storage.getItem(KEY);
    if (text === null) return null;
    try {
      const saved = JSON.parse(text);
      if (!saved || saved.version !== VERSION) throw new Error("saved as version " + (saved && saved.version) + ", and this page reads version " + VERSION);
      return saved;
    } catch (problem) {
      console.warn("Saved changes could not be read and were dropped.", problem);
      storage.removeItem(KEY);
      return null;
    }
  }

  // True when the data was kept.
  function save(data) {
    if (!storage) return false;
    try {
      storage.setItem(KEY, JSON.stringify(Object.assign({ version: VERSION }, data)));
      return true;
    } catch (problem) {
      console.warn("Changes could not be saved.", problem);
      return false;
    }
  }

  root.Store = { works: Boolean(storage), load, save };
})(typeof self !== "undefined" ? self : this);
