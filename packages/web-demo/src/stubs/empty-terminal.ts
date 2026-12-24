/**
 * Defense-in-depth stub replacing @xterm/xterm and @xterm/addon-fit in @xploreos/web-demo.
 * Guarantees zero bytes of PTY/terminal runtime ship in packages/web-demo/dist/.
 */
export class Terminal {
  cols = 80;
  rows = 24;
  loadAddon(): void {}
  open(): void {}
  write(): void {}
  writeln(): void {}
  focus(): void {}
  clear(): void {}
  dispose(): void {}
  onData(): { dispose: () => void } {
    return { dispose: () => {} };
  }
  onResize(): { dispose: () => void } {
    return { dispose: () => {} };
  }
}

export class FitAddon {
  fit(): void {}
  dispose(): void {}
}

export default { Terminal, FitAddon };
