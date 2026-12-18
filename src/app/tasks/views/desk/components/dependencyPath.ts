interface Point {
  x: number;
  y: number;
}

export interface VerticalRange {
  top: number;
  bottom: number;
}

interface Route {
  y: number;
  distance: number;
  turns: number;
  path: string;
}

export function dependencyPath(
  from: Point,
  to: Point,
  gutters: number[],
  obstacles: VerticalRange[][],
  limits: VerticalRange,
) {
  const heights = [...new Set([from.y, to.y, limits.top, limits.bottom, ...obstacles.flatMap(column =>
    column.flatMap(card => [card.top, card.bottom])
  )])].filter(y => y >= limits.top && y <= limits.bottom);
  let routes: Route[] = [{ y: from.y, distance: 0, turns: 0, path: `M ${from.x} ${from.y}` }];

  // Horizontal travel is fixed by the column order. Minimize vertical travel through the available gaps.
  for (const [index, x] of gutters.entries()) {
    const column = obstacles[index];
    const exits = column
      ? heights.filter(y => column.every(card => y <= card.top || y >= card.bottom))
      : [to.y];
    routes = exits.flatMap(y => {
      let best: Route | undefined;
      for (const route of routes) {
        const distance = route.distance + Math.abs(route.y - y);
        const turns = route.turns + Number(route.y !== y);
        if (!best || distance < best.distance || (distance === best.distance && turns < best.turns)) {
          best = { y, distance, turns, path: `${route.path} H ${x}${route.y !== y ? ` V ${y}` : ''}` };
        }
      }
      return best ? [best] : [];
    });
  }

  return routes[0] ? `${routes[0].path} H ${to.x}` : undefined;
}
