// Google AIY Plants V1 v3. Pixels remain on the caller's device.
const assets = new URL("./vision/", import.meta.url);
let engine;
async function load() {
  const { FilesetResolver, ImageClassifier } = await import("./vision/bundle.mjs");
  const wasm = await FilesetResolver.forVisionTasks(assets.href.slice(0, -1));
  const r = await fetch(new URL("labels.txt", assets));
  if (!r.ok) throw Error("Could not load the local class list");
  const labels = (await r.text()).trim().split(/\r?\n/);
  if (labels.length !== 2102 || labels[2101] !== "None") throw Error("Label list mismatch");
  const classifier = await ImageClassifier.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: new URL("plant.tflite", assets).href },
    scoreThreshold: 0,
    maxResults: 64,
    runningMode: "IMAGE",
  });
  return { classifier, labels };
}
export async function identify(image) {
  try {
    engine ??= load();
    const { classifier, labels } = await engine;
    // Average the full frame, a reflection and two centered details.
    // A missing category in a view contributes zero.
    const scores = new Float64Array(labels.length);
    const votes = new Uint8Array(labels.length);
    const w = image.naturalWidth || image.videoWidth || image.width;
    const h = image.naturalHeight || image.videoHeight || image.height;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 384;
    const ctx = canvas.getContext("2d");
    for (const [ratio, flip] of [
      [1, false],
      [1, true],
      [0.85, false],
      [0.65, true],
    ]) {
      ctx.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? 384 : 0, 0);
      ctx.drawImage(
        image,
        (w * (1 - ratio)) / 2,
        (h * (1 - ratio)) / 2,
        w * ratio,
        h * ratio,
        0,
        0,
        384,
        384,
      );
      const top = classifier.classify(canvas).classifications[0].categories;
      if (top.length) votes[top[0].index]++;
      for (const c of top) scores[c.index] += c.score / 4;
    }
    const found = Array.from(scores, (score, index) => ({ score, index })).sort(
      (a, b) => b.score - a.score,
    );
    const suggestions = found
      .filter((c) => c.score > 0 && c.index >= 0 && c.index < 2101)
      .slice(0, 5)
      .map((c) => ({ name: labels[c.index], score: c.score, agreeing_views: votes[c.index] }));
    return {
      model: "Google AIY Plants V1 v3",
      uncertain:
        found[0]?.index === 2101 || votes[found[0].index] < 3 || !(suggestions[0]?.score >= 0.5),
      suggestions,
    };
  } catch (e) {
    engine = undefined;
    throw e;
  }
}
