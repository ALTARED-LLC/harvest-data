// Google AIY Plants V1 v3. Pixels remain on the caller's device.
const assets = new URL("./vision/", import.meta.url);
let engine;
async function load() {
  const { FilesetResolver, ImageClassifier } =
    await import("./vision/bundle.mjs");
  const wasm = await FilesetResolver.forVisionTasks(assets.href.slice(0, -1));
  const r = await fetch(new URL("labels.txt", assets));
  if (!r.ok) throw Error("Could not load the local class list");
  const labels = (await r.text()).trim().split(/\r?\n/);
  if (labels.length !== 2102 || labels[2101] !== "None")
    throw Error("Label list mismatch");
  const classifier = await ImageClassifier.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: new URL("plant.tflite", assets).href },
    scoreThreshold: 0,
    maxResults: 6,
    runningMode: "IMAGE",
  });
  return { classifier, labels };
}
export async function identify(image) {
  try {
    engine ??= load();
    const { classifier, labels } = await engine;
    const found = classifier.classify(image).classifications[0].categories;
    const suggestions = found
      .filter((c) => c.score > 0 && c.index >= 0 && c.index < 2101)
      .slice(0, 5)
      .map((c) => ({ name: labels[c.index], score: c.score }));
    return {
      model: "Google AIY Plants V1 v3",
      uncertain: found[0]?.index === 2101 || !(suggestions[0]?.score >= 0.5),
      suggestions,
    };
  } catch (e) {
    engine = undefined;
    throw e;
  }
}
