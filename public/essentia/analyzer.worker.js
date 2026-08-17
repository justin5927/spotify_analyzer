/* Classic worker: Essentia.js runs off the main thread.
   Receives decoded mono samples, returns audio features. */
/* global importScripts, EssentiaWASM, Essentia */

// The shipped Essentia build is the DOM ("web") build: it reads
// document.currentScript / document.title to locate its .wasm file. Workers have
// no document, so shim the few properties it touches before loading it.
if (typeof self.document === "undefined") {
  self.document = {
    currentScript: { src: self.location.href },
    title: "",
  };
}

importScripts("/essentia/essentia-wasm.web.js", "/essentia/essentia.js-core.js");

let essentiaPromise = null;

function getEssentia() {
  if (!essentiaPromise) {
    essentiaPromise = EssentiaWASM({
      locateFile: (file) => `/essentia/${file}`,
    })
      .then((wasm) => new Essentia(wasm))
      .catch((error) => {
        essentiaPromise = null;
        throw error;
      });
  }
  return essentiaPromise;
}

function rms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(samples.length, 1));
}

self.onmessage = async (event) => {
  const { id, samples, sampleRate } = event.data;

  let essentia;
  try {
    essentia = await getEssentia();
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      fatal: true,
      error: `Essentia failed to start: ${String(error && error.message ? error.message : error)}`,
    });
    return;
  }

  try {
    const signal = essentia.arrayToVector(samples);

    let tempo = null;
    let tempoConfidence = null;
    try {
      const rhythm = essentia.RhythmExtractor2013(signal, 208, "multifeature", 40);
      tempo = Number.isFinite(rhythm.bpm) ? Math.round(rhythm.bpm * 10) / 10 : null;
      // Essentia reports confidence on a 0-5.32 scale; normalise to 0-1.
      tempoConfidence = Number.isFinite(rhythm.confidence)
        ? Math.min(1, rhythm.confidence / 5.32)
        : null;
    } catch (error) {
      console.warn("rhythm failed", error);
    }

    let songKey = null;
    try {
      const key = essentia.KeyExtractor(signal);
      if (key.key) songKey = `${key.key}${key.scale ? ` ${key.scale}` : ""}`;
    } catch (error) {
      console.warn("key failed", error);
    }

    let danceability = null;
    try {
      const dance = essentia.Danceability(signal, 8.8, 0.31, sampleRate);
      danceability = Number.isFinite(dance.danceability)
        ? Math.min(1, dance.danceability / 3)
        : null;
    } catch (error) {
      console.warn("danceability failed", error);
    }

    let spectralCentroid = null;
    try {
      const centroid = essentia.SpectralCentroidTime(signal, sampleRate);
      spectralCentroid = Number.isFinite(centroid.centroid) ? centroid.centroid : null;
    } catch (error) {
      console.warn("centroid failed", error);
    }

    const level = rms(samples);
    const loudness = level > 0 ? Math.round(20 * Math.log10(level) * 10) / 10 : null;
    const energy = Math.min(1, Math.round(level * 300) / 100);

    signal.delete?.();

    self.postMessage({
      id,
      ok: true,
      result: { tempo, tempoConfidence, songKey, energy, loudness, spectralCentroid, danceability },
    });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error && error.message ? error.message : error) });
  }
};
