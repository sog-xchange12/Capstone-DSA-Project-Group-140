export function createClock({ now = () => new Date() } = {}) {
  return Object.freeze({
    now: () => new Date(now()),
  });
}
