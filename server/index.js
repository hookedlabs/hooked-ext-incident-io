/*
 * The extension's lifecycle (all optional). hooked calls start() when the extension is switched
 * on, stop() when it is switched off, updated or removed: stop() must undo what start() did
 * (timers, watchers, child processes). available() hides the extension where it cannot run.
 */
import { createStore } from './store.js';

let timer = null;

export default {
  start(ctx) {
    ctx.log('started');
    // The count next to the page: how many notes there are.
    ctx.setBadge?.({ count: createStore(ctx.hookedDir).read().length });
    // Background work goes here. Keep it cheap: it runs inside hooked.
    timer = setInterval(() => {}, 60_000);
    timer.unref();
  },
  stop() {
    clearInterval(timer);
    timer = null;
  },
  available() {
    return true;
  },
};
