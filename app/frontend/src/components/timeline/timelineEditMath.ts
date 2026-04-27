const MIN_DURATION = 0.1;

export interface TrimBoundsInput {
  startTimelineIn: number;
  startTimelineOut: number;
  startSourceIn: number;
  startSourceOut: number;
  speed: number;
  minTimeline: number;
}

function safeSpeed(speed: number): number {
  return Math.max(speed, 0.001);
}

export function clampLeftTrimTimelineIn(value: number, input: TrimBoundsInput): number {
  const minFromSource = input.startTimelineIn - input.startSourceIn / safeSpeed(input.speed);
  const minTimelineIn = Math.max(input.minTimeline, minFromSource);
  const maxTimelineIn = input.startTimelineOut - MIN_DURATION;
  return Math.min(Math.max(value, minTimelineIn), maxTimelineIn);
}

export function clampRightTrimTimelineOut(value: number, input: TrimBoundsInput): number {
  const minTimelineOut = input.startTimelineIn + MIN_DURATION;
  const maxTimelineOut = input.startTimelineOut;
  return Math.max(Math.min(value, maxTimelineOut), minTimelineOut);
}

export function sourceInForLeftTrim(timelineIn: number, input: TrimBoundsInput): number {
  const delta = (timelineIn - input.startTimelineIn) * safeSpeed(input.speed);
  return Math.max(0, input.startSourceIn + delta);
}

export function sourceOutForRightTrim(timelineOut: number, input: TrimBoundsInput): number {
  const delta = (timelineOut - input.startTimelineOut) * safeSpeed(input.speed);
  return Math.min(input.startSourceOut, Math.max(input.startSourceIn + MIN_DURATION, input.startSourceOut + delta));
}
