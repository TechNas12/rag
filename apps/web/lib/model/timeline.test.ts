import { expect, test } from "vitest";
import { END, nearestStop, SENTENCES, shotAt, wordShown } from "./timeline";

const words = (text: string) => text.split(" ").length;

test("only one sentence is ever on screen", () => {
  for (let moment = 0; moment <= END; moment += 0.01) {
    const shown = SENTENCES.filter((s) => wordShown(s, 0, words(s.text), moment) > 0);
    expect(shown.length, `at ${moment.toFixed(2)}`).toBeLessThanOrEqual(1);
  }
});

test.each(SENTENCES)("“$text” can be read in full on its own floor", (sentence) => {
  const count = words(sentence.text);
  const whole = (moment: number) =>
    [...Array(count).keys()].every((i) => wordShown(sentence, i, count, moment) === 1);
  const readable = [];
  for (let moment = 0; moment <= END; moment += 0.01) if (whole(moment)) readable.push(moment);
  expect(readable.length / 100).toBeGreaterThan(0.3);
  for (const moment of readable) expect(Math.abs(shotAt(moment).floor - sentence.floor)).toBeLessThan(0.1);
});

test("the whole tower is shown only at the end", () => {
  expect(shotAt(0).all).toBe(0);
  expect(shotAt(6).all).toBe(0);
  expect(shotAt(END).all).toBe(1);
});

test("the camera never jumps", () => {
  for (let moment = 0.01; moment <= END; moment += 0.01) {
    const [a, b] = [shotAt(moment - 0.01), shotAt(moment)];
    expect(Math.abs(a.floor - b.floor) + Math.abs(a.all - b.all)).toBeLessThan(0.05);
  }
});

test("every reduced-motion stop shows the opening, a whole sentence or the tower", () => {
  for (let moment = 0; moment <= END; moment += 0.1) {
    const stop = nearestStop(moment);
    const readable = SENTENCES.some((s) => wordShown(s, words(s.text) - 1, words(s.text), stop) === 1);
    expect(readable || stop === 0 || shotAt(stop).all === 1, `stop ${stop}`).toBe(true);
  }
});
