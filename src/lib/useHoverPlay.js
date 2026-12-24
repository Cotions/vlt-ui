import { useCallback, useEffect, useRef, useState } from "react";

const HOVER_DELAY = 350;

// Plays the one card the pointer rests on: many live effects at once would be
// too heavy. start(id, load) shows what load() resolves to, as
// `playing` = { id, pack }.
export function useHoverPlay() {
  const [playing, setPlaying] = useState(null);
  const ref = useRef({ id: null, timer: 0 });

  const stop = useCallback(() => {
    clearTimeout(ref.current.timer);
    ref.current = { id: null, timer: 0 };
    setPlaying(null);
  }, []);
  const start = useCallback((id, load) => {
    if (ref.current.id === id) return;
    stop();
    const timer = setTimeout(async () => {
      try {
        const pack = await load();
        if (ref.current.id === id) setPlaying({ id, pack });
      } catch { /* opening the card reports it */ }
    }, HOVER_DELAY);
    ref.current = { id, timer };
  }, [stop]);
  useEffect(() => () => clearTimeout(ref.current.timer), []);

  return { playing, start, stop };
}
