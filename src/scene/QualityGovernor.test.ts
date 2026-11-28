import { describe, expect, it } from 'vitest';
import { QualityGovernor } from './QualityGovernor';

/** Feed `seconds` of frames at a steady rate; returns how many times the governor said "slow". */
function run(governor: QualityGovernor, fps: number, seconds: number, watching = true): number {
  let verdicts = 0;
  for (let i = 0; i < fps * seconds; i++) if (governor.frame(1000 / fps, watching) === 'slow') verdicts++;
  return verdicts;
}

describe('QualityGovernor', () => {
  it('measures the frame rate', () => {
    const governor = new QualityGovernor();
    run(governor, 30, 2);
    expect(governor.fps).toBeGreaterThanOrEqual(29);
    expect(governor.fps).toBeLessThanOrEqual(31);
  });

  it('says nothing on a device that holds 60 fps', () => {
    expect(run(new QualityGovernor(), 60, 30)).toBe(0);
  });

  it('ignores a slow start: the first three seconds are warm-up', () => {
    const governor = new QualityGovernor();
    expect(run(governor, 20, 3)).toBe(0);
    expect(run(governor, 60, 20)).toBe(0);
  });

  it('calls a device slow after three more seconds under 42 fps', () => {
    const governor = new QualityGovernor();
    expect(run(governor, 30, 5)).toBe(0); // 3 s warm-up + 2 s: not yet
    expect(run(governor, 30, 2)).toBe(1); // 3 s of slow windows reached
  });

  it('forgives a short dip', () => {
    const governor = new QualityGovernor();
    run(governor, 60, 4);
    expect(run(governor, 20, 2)).toBe(0);
    expect(run(governor, 60, 2)).toBe(0);
    expect(run(governor, 20, 2)).toBe(0); // the earlier dip does not count towards this one
  });

  it('keeps measuring but gives no verdict when it is not being watched (Lite mode)', () => {
    const governor = new QualityGovernor();
    expect(run(governor, 15, 30, false)).toBe(0);
    expect(governor.fps).toBeLessThan(20);
  });
});
