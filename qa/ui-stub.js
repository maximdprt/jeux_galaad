// Minimal UI stand-in used only by qa/vite.stub.config.js to test the game core headless.
export class UI {
  constructor(root, handlers) {
    this.root = root;
    this.handlers = handlers;
    this.currentScreen = 'loading';
    this.log = [];
    const noop = () => {};
    this.hud = {
      update: (s) => { this.lastHud = s; },
      killfeed: (e) => this.log.push(['kill', e]),
      hitmarker: noop, damage: noop, toast: (t) => this.log.push(['toast', t]),
      bigMessage: (t) => this.log.push(['big', t]), scoreboard: noop,
      death: (d) => { this.lastDeath = d; },
    };
  }
  showScreen(n) { this.currentScreen = n; }
  setInGame() {} setLoading() {} setMaps() {} setSettings() {} setOnline() {} setLobby() {}
  showResults(r) { this.results = r; } setPointerHint() {} setTouchMode() {}
}
