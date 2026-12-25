// atan2의 +π와 -π는 같은 방향이다. 경계를 지나도 회전량만 짧은 쪽으로 보간한다.
export function turnToward(current, target, fraction) {
  const full = 2 * Math.PI;
  let delta = (target - current) % full;
  if (delta > Math.PI) delta -= full;
  if (delta < -Math.PI) delta += full;
  return current + delta * fraction;
}
