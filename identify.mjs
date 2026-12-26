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
async function scoreViews(image) {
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
    return { scores, votes, labels, views: 4 };
  } catch (e) {
    engine = undefined;
    throw e;
  }
}
let european;
async function loadEuropean() {
  const ort = await import("./flora/ort.wasm.min.mjs");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const read = async (file) => {
    const r = await fetch(new URL("./flora/" + file, import.meta.url), { credentials: "omit" });
    if (!r.ok) throw Error("Model unavailable");
    return r;
  };
  const rows = await (await read("euro-labels.json")).json();
  const parts = await Promise.all(
    [0, 1, 2, 3].map(async (i) => (await read("plant-" + i + ".bin")).arrayBuffer()),
  );
  const data = await new Blob(parts).arrayBuffer();
  const expected = (await (await read("euro-metadata.json")).json()).onnx_sha256;
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (actual !== expected || rows.length !== 7806) throw Error("Unexpected plant model");
  const session = await ort.InferenceSession.create(new Uint8Array(data), {
    executionProviders: ["wasm"],
  });
  return { ort, session, labels: rows.map((x) => x.species) };
}
async function europeanScore(image) {
  european ??= loadEuropean();
  const { ort, session, labels } = await european;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, 512, 512);
  const pixels = ctx.getImageData(0, 0, 512, 512).data;
  const X = new Float32Array(3 * 512 * 512);
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 512 * 512; i++)
      X[k * 512 * 512 + i] =
        (pixels[4 * i + k] / 255 - [0.485, 0.456, 0.406][k]) / [0.229, 0.224, 0.225][k];
  const { logits } = await session.run({
    pixel_values: new ort.Tensor("float32", X, [1, 3, 512, 512]),
  });
  const max = Math.max(...logits.data),
    scores = Float64Array.from(logits.data, (x) => Math.exp(x - max));
  const sum = scores.reduce((a, b) => a + b, 0);
  for (let i = 0; i < scores.length; i++) scores[i] /= sum;
  const votes = new Uint8Array(labels.length);
  votes[scores.indexOf(Math.max(...scores))] = 1;
  return { labels, scores, votes, views: 1 };
}
export async function identify(input, { region = "general" } = {}) {
  const images = Array.isArray(input) ? input : [input];
  if (!images.length || images.length > 3 || !["general", "europe"].includes(region))
    throw Error("Use one to three photos and a supported model");
  const eu = region === "europe";
  let aggregate;
  for (const image of images) {
    const r = await (eu
      ? europeanScore(image).catch((e) => {
          european = undefined;
          throw e;
        })
      : scoreViews(image));
    if (!aggregate) {
      aggregate = r;
      continue;
    }
    aggregate.views += r.views;
    for (let i = 0; i < r.scores.length; i++) {
      aggregate.scores[i] += r.scores[i];
      aggregate.votes[i] += r.votes[i];
    }
  }
  const { labels, scores, votes, views } = aggregate;
  const ranked = Array.from(scores, (x, i) => ({
    name: labels[i],
    score: x / images.length,
    agreeing_views: votes[i],
  })).sort((a, b) => b.score - a.score);
  const suggestions = ranked.filter((x) => x.score > 0 && x.name !== "None").slice(0, 5);
  return {
    model: eu ? "Pl@ntNet MobileNetV4 Conv Small · Pl@ntCLEF 2024" : "Google AIY Plants V1 v3",
    views,
    photos: images.length,
    uncertain:
      ranked[0].name === "None" ||
      ranked[0].score < 0.5 ||
      ranked[0].agreeing_views < Math.ceil(views * 0.75),
    suggestions,
  };
}
