/** Same allow-list and screen-time rules the learning apps already follow. */
export function childMayUseApp(input: {
  allowed: boolean;
  timeUp: boolean;
  bedtimeActive: boolean;
  writing: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (!input.allowed) {
    return { ok: false, error: 'This app is turned off for this explorer' };
  }
  if (input.writing && input.bedtimeActive) {
    return { ok: false, error: 'Bedtime' };
  }
  if (input.writing && input.timeUp) {
    return { ok: false, error: "Today's minutes are used up" };
  }
  return { ok: true };
}
