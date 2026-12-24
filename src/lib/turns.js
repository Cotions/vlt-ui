// A few at a time: starting every picture on screen at once would stall the page.
export function createTurns(max, timeout) {
  let running = 0;
  const waiting = [];

  function next() {
    while (running < max && waiting.length) {
      running += 1;
      waiting.shift()();
    }
  }

  // Calls start() when there is room. The returned function gives the turn back,
  // or leaves the line; it is also given back after `timeout` ms.
  return function takeTurn(start) {
    let timer = 0;
    let state = "waiting";
    const run = () => {
      state = "running";
      timer = setTimeout(done, timeout);
      start();
    };
    function done() {
      if (state === "running") {
        clearTimeout(timer);
        running -= 1;
      } else if (state === "waiting") {
        waiting.splice(waiting.indexOf(run), 1);
      }
      if (state !== "done") {
        state = "done";
        next();
      }
    }
    waiting.push(run);
    next();
    return done;
  };
}
