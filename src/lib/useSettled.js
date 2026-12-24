import { useEffect, useState } from "react";

// The value once it has stopped changing: some effects restart when their
// colours change, so they should not follow every step of a colour picker.
export function useSettled(value, ms) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (settled === value) return undefined;
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [settled, value, ms]);
  return settled;
}
