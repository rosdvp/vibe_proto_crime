import { CHARACTER_STATS } from "../config.ts";
import type { CharacterStats } from "../types.ts";
import { icon } from "./icons.ts";

interface Point {
  x: number;
  y: number;
}

interface BallTrajectory {
  path: string;
  keyPoints: string;
  keyTimes: string;
  collisions: number;
  finalOffset: Point;
}

interface RadarAnimation {
  outcome: "success" | "failure";
  roll: number;
  complete: boolean;
}

const CENTER = { x: 120, y: 112 };
const RADIUS = 78;
const RADAR_VIEWBOX_HEIGHT = 224;
const RADAR_RENDERED_HEIGHT = 212;
const RADAR_LABEL_GAP = 8;
const RADAR_ICON_HALF_SIZE = 10;
const DURATION = 5;
const DAMPING = 1.15;

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const multiply = (value: Point, scalar: number): Point => ({ x: value.x * scalar, y: value.y * scalar });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const length = (value: Point) => Math.hypot(value.x, value.y);
const normalize = (value: Point): Point => {
  const currentLength = length(value) || 1;
  return { x: value.x / currentLength, y: value.y / currentLength };
};
const distance = (a: Point, b: Point) => length(subtract(a, b));

const radarPoint = (index: number, value: number, maximum: number, radius: number): Point => {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / CHARACTER_STATS.length;
  const currentDistance = (value / maximum) * radius;
  return {
    x: CENTER.x + Math.cos(angle) * currentDistance,
    y: CENTER.y + Math.sin(angle) * currentDistance,
  };
};

export const radarPolygonPoints = (
  stats: CharacterStats,
  maximum: number,
  radius = RADIUS,
): Point[] => {
  const activePoints = CHARACTER_STATS.flatMap((stat, index) => {
    const value = stats[stat.id] ?? 0;
    return value > 0
      ? [{ axisIndex: index, point: radarPoint(index, value, maximum, radius) }]
      : [];
  });

  if (activePoints.length !== 3) {
    return activePoints.map(({ point }) => point);
  }

  let largestGapAfter = 0;
  let largestGap = -1;
  activePoints.forEach(({ axisIndex }, activeIndex) => {
    const nextAxisIndex =
      activePoints[(activeIndex + 1) % activePoints.length]!.axisIndex;
    const clockwiseGap =
      (nextAxisIndex - axisIndex + CHARACTER_STATS.length) % CHARACTER_STATS.length;
    if (clockwiseGap > largestGap) {
      largestGap = clockwiseGap;
      largestGapAfter = activeIndex;
    }
  });

  return activePoints.flatMap(({ point }, activeIndex) =>
    activeIndex === largestGapAfter ? [point, CENTER] : [point],
  );
};

const polygonString = (stats: CharacterStats, maximum: number, radius: number) =>
  radarPolygonPoints(stats, maximum, radius)
    .map((current) => `${current.x},${current.y}`)
    .join(" ");

export const isPointInsideRadarPolygon = (current: Point, polygon: Point[]) => {
  if (polygon.length < 3) return false;
  let inside = false;
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const a = polygon[index]!;
    const b = polygon[previous]!;
    if (
      a.y > current.y !== b.y > current.y &&
      current.x <
        ((b.x - a.x) * (current.y - a.y)) / (b.y - a.y || 1) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
};

const seededRandom = (input: number) => {
  let seed = Math.max(1, Math.floor(input * 2147483646));
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
};

const samplePoint = (
  polygon: Point[],
  teamPolygon: Point[],
  success: boolean,
  random: () => number,
) => {
  const xs = polygon.map((entry) => entry.x);
  const ys = polygon.map((entry) => entry.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  for (let attempt = 0; attempt < 5000; attempt += 1) {
    const candidate = {
      x: minX + random() * (maxX - minX),
      y: minY + random() * (maxY - minY),
    };
    if (
      isPointInsideRadarPolygon(candidate, polygon) &&
      isPointInsideRadarPolygon(candidate, teamPolygon) === success
    ) {
      return candidate;
    }
  }
  return success ? CENTER : polygon[0]!;
};

const raySegmentIntersection = (
  origin: Point,
  direction: Point,
  a: Point,
  b: Point,
) => {
  const edge = subtract(b, a);
  const denominator = cross(direction, edge);
  if (Math.abs(denominator) < 0.000001) return undefined;
  const delta = subtract(a, origin);
  const rayDistance = cross(delta, edge) / denominator;
  const edgePosition = cross(delta, direction) / denominator;
  if (
    rayDistance <= 0.015 ||
    edgePosition < -0.0001 ||
    edgePosition > 1.0001
  ) {
    return undefined;
  }
  return { rayDistance, edge };
};

const reflectFromEdge = (direction: Point, edge: Point) => {
  const edgeDirection = normalize(edge);
  return normalize(
    subtract(multiply(edgeDirection, 2 * dot(direction, edgeDirection)), direction),
  );
};

const traceBounces = (
  polygon: Point[],
  direction: Point,
  travelDistance: number,
) => {
  const entryProbe = add(CENTER, multiply(direction, 0.35));
  if (!isPointInsideRadarPolygon(entryProbe, polygon)) return undefined;

  const points: Point[] = [CENTER];
  let current = add(CENTER, multiply(direction, 0.02));
  let heading = direction;
  let remaining = travelDistance;
  let collisions = 0;

  for (let step = 0; step < 96 && remaining > 0.01; step += 1) {
    let nearest: { rayDistance: number; edge: Point } | undefined;
    for (let index = 0; index < polygon.length; index += 1) {
      const hit = raySegmentIntersection(
        current,
        heading,
        polygon[index]!,
        polygon[(index + 1) % polygon.length]!,
      );
      if (hit && (!nearest || hit.rayDistance < nearest.rayDistance)) {
        nearest = hit;
      }
    }

    if (!nearest || nearest.rayDistance >= remaining) {
      points.push(add(current, multiply(heading, remaining)));
      remaining = 0;
      break;
    }

    const hitPoint = add(current, multiply(heading, nearest.rayDistance));
    points.push(hitPoint);
    remaining -= nearest.rayDistance;
    heading = reflectFromEdge(heading, nearest.edge);
    current = add(hitPoint, multiply(heading, 0.02));
    collisions += 1;
  }

  return {
    points,
    collisions,
    finalPoint: points[points.length - 1]!,
    distance: travelDistance - remaining,
  };
};

export const createRadarTrajectory = (
  requirementPolygon: Point[],
  teamPolygon: Point[],
  outcome: "success" | "failure",
  seed: number,
): BallTrajectory => {
  const random = seededRandom(seed);
  const success = outcome === "success";
  const target = samplePoint(requirementPolygon, teamPolygon, success, random);
  const perimeter = requirementPolygon.reduce(
    (sum, current, index) =>
      sum + distance(current, requirementPolygon[(index + 1) % requirementPolygon.length]!),
    0,
  );
  let best: ReturnType<typeof traceBounces> | undefined;
  let bestScore = Number.POSITIVE_INFINITY;

  const considerInitialConditions = (angle: number, travelDistance: number) => {
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const trajectory = traceBounces(requirementPolygon, direction, travelDistance);
    if (!trajectory || trajectory.collisions < 3) return;
    const inTargetRegion =
      isPointInsideRadarPolygon(trajectory.finalPoint, teamPolygon) === success;
    if (!inTargetRegion) return;
    const score =
      distance(trajectory.finalPoint, target) +
      Math.abs(trajectory.collisions - 4) * 0.35;
    if (score < bestScore) {
      best = trajectory;
      bestScore = score;
    }
  };

  const considerStopsAlongRoute = (angle: number) => {
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const route = traceBounces(requirementPolygon, direction, perimeter * 9);
    if (!route || route.collisions < 3) return;

    let traveled = 0;
    let routeDistance: number | undefined;
    let routeScore = Number.POSITIVE_INFINITY;
    for (
      let segmentIndex = 0;
      segmentIndex < route.points.length - 1;
      segmentIndex += 1
    ) {
      const from = route.points[segmentIndex]!;
      const to = route.points[segmentIndex + 1]!;
      const segmentLength = distance(from, to);
      if (segmentIndex >= 3) {
        for (let sample = 1; sample <= 32; sample += 1) {
          const position = sample / 33;
          const candidatePoint = add(
            from,
            multiply(subtract(to, from), position),
          );
          if (
            isPointInsideRadarPolygon(candidatePoint, teamPolygon) !== success
          ) {
            continue;
          }
          const score =
            distance(candidatePoint, target) +
            Math.abs(segmentIndex - 4) * 0.35;
          if (score < routeScore) {
            routeScore = score;
            routeDistance = traveled + segmentLength * position;
          }
        }
      }
      traveled += segmentLength;
    }
    if (routeDistance !== undefined) {
      considerInitialConditions(angle, routeDistance);
    }
  };

  for (let attempt = 0; attempt < 2400; attempt += 1) {
    const angle = random() * Math.PI * 2;
    considerInitialConditions(angle, perimeter * (0.9 + random() * 3.9));
    if (bestScore < 1.25) break;
  }

  if (!best || bestScore > 3) {
    for (let angleIndex = 0; angleIndex < 360; angleIndex += 1) {
      considerStopsAlongRoute((angleIndex / 360) * Math.PI * 2);
      if (bestScore < 0.8) break;
    }
  }

  if (!best) {
    for (let angleIndex = 0; angleIndex < 360 && !best; angleIndex += 1) {
      const direction = {
        x: Math.cos((angleIndex / 360) * Math.PI * 2),
        y: Math.sin((angleIndex / 360) * Math.PI * 2),
      };
      const candidate = traceBounces(
        requirementPolygon,
        direction,
        perimeter * 3.2,
      );
      if (candidate && candidate.collisions >= 3) best = candidate;
    }
  }

  const points = best?.points ?? [CENTER];
  const cumulative = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulative.push(
      cumulative[index - 1]! + distance(points[index - 1]!, points[index]!),
    );
  }
  const sampleCount = 72;
  const originalSlowdownStart = DURATION - 1;
  const visibleSlowdownDuration = 0.5;
  const activeMovementDuration = DURATION - visibleSlowdownDuration;
  const sourceTimeAt = (time: number) =>
    time <= activeMovementDuration
      ? (time / activeMovementDuration) * originalSlowdownStart
      : originalSlowdownStart +
        ((time - activeMovementDuration) / visibleSlowdownDuration) *
          (DURATION - originalSlowdownStart);
  const dampedDistanceAt = (time: number) =>
    (1 - Math.exp(-DAMPING * sourceTimeAt(time))) /
    (1 - Math.exp(-DAMPING * DURATION));
  const keyPoints = Array.from({ length: sampleCount + 1 }, (_, index) =>
    dampedDistanceAt((index / sampleCount) * DURATION).toFixed(5),
  ).join(";");
  const keyTimes = Array.from({ length: sampleCount + 1 }, (_, index) =>
    (index / sampleCount).toFixed(5),
  ).join(";");
  const path = points
    .map(
      (current, index) =>
        `${index === 0 ? "M" : "L"} ${(current.x - CENTER.x).toFixed(2)} ${(current.y - CENTER.y).toFixed(2)}`,
    )
    .join(" ");

  return {
    path,
    keyPoints,
    keyTimes,
    collisions: best?.collisions ?? 0,
    finalOffset: subtract(points[points.length - 1]!, CENTER),
  };
};

export function renderRequiredTaskRadar(
  requirements: CharacterStats,
  team: CharacterStats,
  animation?: RadarAnimation,
  options: { className?: string; renderedHeight?: number; labelGap?: number } = {},
): string {
  const renderedHeight = options.renderedHeight ?? RADAR_RENDERED_HEIGHT;
  const labelGap = options.labelGap ?? RADAR_LABEL_GAP;
  const highest = Math.max(
    5,
    ...CHARACTER_STATS.map((stat) =>
      Math.max(requirements[stat.id] ?? 0, team[stat.id] ?? 0),
    ),
  );
  const requirementPolygon = radarPolygonPoints(requirements, highest, RADIUS);
  const teamPolygon = radarPolygonPoints(team, highest, RADIUS);
  const grid = [0.2, 0.4, 0.6, 0.8, 1]
    .map((step) => {
      const values = Object.fromEntries(
        CHARACTER_STATS.map((stat) => [stat.id, highest * step]),
      ) as CharacterStats;
      return `<polygon points="${polygonString(values, highest, RADIUS)}" class="required-radar__grid"></polygon>`;
    })
    .join("");
  const axes = CHARACTER_STATS.map((_, index) => {
    const end = radarPoint(index, highest, highest, RADIUS);
    return `<line x1="${CENTER.x}" y1="${CENTER.y}" x2="${end.x}" y2="${end.y}" class="required-radar__axis"></line>`;
  }).join("");
  const labels = CHARACTER_STATS.map((stat, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / CHARACTER_STATS.length;
    const renderedScale = renderedHeight / RADAR_VIEWBOX_HEIGHT;
    const iconExtent = RADAR_ICON_HALF_SIZE * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
    const labelRadius = RADIUS + (labelGap + iconExtent) / renderedScale;
    const point = radarPoint(index, highest, highest, labelRadius);
    const leftOffset = ((point.x - CENTER.x) / RADAR_VIEWBOX_HEIGHT) * renderedHeight;
    const top = (point.y / RADAR_VIEWBOX_HEIGHT) * renderedHeight;
    return `<span class="required-radar__label" style="left:calc(50% + ${leftOffset}px);top:${top}px;color:${stat.color}" title="${stat.name}">${icon(stat.icon)}</span>`;
  }).join("");

  let ball = "";
  if (animation) {
    const trajectory = createRadarTrajectory(
      requirementPolygon,
      teamPolygon,
      animation.outcome,
      animation.roll,
    );
    ball = animation.complete
      ? `<circle cx="${CENTER.x + trajectory.finalOffset.x}" cy="${CENTER.y + trajectory.finalOffset.y}" r="5" class="required-radar__ball" data-collisions="${trajectory.collisions}"></circle>`
      : `<circle cx="${CENTER.x}" cy="${CENTER.y}" r="5" class="required-radar__ball" data-collisions="${trajectory.collisions}"><animateMotion begin="indefinite" dur="${DURATION}s" path="${trajectory.path}" keyPoints="${trajectory.keyPoints}" keyTimes="${trajectory.keyTimes}" calcMode="linear" fill="freeze"></animateMotion></circle>`;
  }

  return `<div class="required-radar ${options.className || ""}" style="--radar-height:${renderedHeight}px" role="img" aria-label="Паутинка характеристик">
    <svg viewBox="0 0 240 224" aria-hidden="true">
      ${grid}${axes}
      ${requirementPolygon.length >= 3 ? `<polygon points="${polygonString(requirements, highest, RADIUS)}" class="required-radar__requirements"></polygon>` : ""}
      ${teamPolygon.length >= 3 ? `<polygon points="${polygonString(team, highest, RADIUS)}" class="required-radar__team"></polygon>` : ""}
      ${ball}
    </svg>
    ${labels}
  </div>`;
}
