import { test } from "node:test";
import assert from "node:assert/strict";
import { muxArgs } from "../export/render.js";

const plan = {
  total: 20,
  items: [
    { kind: "scene", start: 0, dur: 5, clip: "https://x/0.mp3" },
    { kind: "check", start: 5.25, dur: 8, clip: "https://x/1.mp3" },
    { kind: "outro", start: 15, dur: 5, clip: null },
  ],
};
const filter = (args) => args[args.indexOf("-filter_complex") + 1];

test("each voice clip starts at its item's start, as the lesson page plays it", () => {
  const f = filter(muxArgs(plan, { video: "v.mp4", out: "o.mp4" }));
  assert.match(f, /\[1:a\][^;]*adelay=0\|0\[v0\]/);
  assert.match(f, /\[2:a\][^;]*adelay=5250\|5250\[v1\]/);
});

test("voices keep full level and the music sits under them at the page's gain", () => {
  const f = filter(muxArgs(plan, { video: "v.mp4", music: "m.mp3", out: "o.mp4" }));
  assert.match(f, /amix=inputs=3:normalize=0/);
  assert.match(f, /volume=0\.14/);
});

test("the music fades out inside the video, ending with it", () => {
  const args = muxArgs(plan, { video: "v.mp4", music: "m.mp3", out: "o.mp4" });
  assert.match(filter(args), /afade=t=out:st=17\.500:d=2\.5/);
  assert.equal(args[args.indexOf("-t") + 1], "20");
});

test("a lesson without voice or music keeps its silent video", () => {
  const args = muxArgs({ total: 5, items: [{ kind: "scene", start: 0, dur: 5, clip: null }] }, { video: "v.mp4", out: "o.mp4" });
  assert.equal(args.includes("-filter_complex"), false);
  assert.deepEqual(args.slice(args.indexOf("-map"), args.indexOf("-map") + 2), ["-map", "0:v"]);
});

test("the looped music input is capped at the video length, so ffmpeg always ends", () => {
  const args = muxArgs(plan, { video: "v.mp4", music: "m.mp3", out: "o.mp4" });
  const i = args.indexOf("m.mp3");
  assert.deepEqual(args.slice(i - 5, i + 1), ["-stream_loop", "-1", "-t", "20", "-i", "m.mp3"]);
});

test("the audio padding is bounded, so the mix always ends (unbounded apad hung 9 of 25 runs)", () => {
  const f = filter(muxArgs(plan, { video: "v.mp4", music: "m.mp3", out: "o.mp4" }));
  assert.match(f, /apad=whole_dur=20,atrim=0:20\[a\]$/);
});
