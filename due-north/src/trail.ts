// The sums behind the mountain on the Home screen: where on the trail you are, and what the sky is doing.

export type Spot = [x: number, y: number];

function walk(points: Spot[], part: number): { spot: Spot; passed: Spot[] } {
  const steps = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = Math.min(1, Math.max(0, part)) * steps.reduce((sum, n) => sum + n, 0);
  for (let i = 0; i < steps.length; i++) {
    if (left <= steps[i]) {
      const [a, b] = [points[i], points[i + 1]], t = steps[i] ? left / steps[i] : 0;
      return { spot: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], passed: points.slice(0, i + 1) };
    }
    left -= steps[i];
  }
  return { spot: points.at(-1)!, passed: points.slice(0, -1) };
}

/** The spot a given part of the way along, from 0 at the start to 1 at the top. */
export const along = (points: Spot[], part: number): Spot => walk(points, part).spot;

/** The trail up to that spot, as an SVG path. */
export function pathTo(points: Spot[], part: number): string {
  const { spot, passed } = walk(points, part);
  return `M${[...passed, spot].map((p) => p.map((n) => Math.round(n * 10) / 10).join(" ")).join("L")}`;
}

export type Sky = "morning" | "day" | "evening" | "night";
export const skyAt = (hour: number): Sky => (hour >= 5 && hour < 9 ? "morning" : hour >= 9 && hour < 17 ? "day" : hour >= 17 && hour < 20 ? "evening" : "night");
