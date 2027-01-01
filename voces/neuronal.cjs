// One neural voice, in a process of its own: a request per line in, a sound per line out, both in JSON.
// node neuronal.cjs <folder of the voice> <folder of the language> <threads>
const path = require('path');
const { createInterface } = require('readline');

const [folder, language, threads] = process.argv.slice(2);
const { OfflineTts } = require(path.join(__dirname, 'motor', 'node_modules', 'sherpa-onnx-node'));
const tts = new OfflineTts({
  model: {
    vits: { model: path.join(folder, 'voz.onnx'), tokens: path.join(folder, 'tokens.txt'), dataDir: language },
    numThreads: Number(threads),
    provider: 'cpu',
    debug: false,
  },
  maxNumSentences: 1,
});
const send = (answer) => process.stdout.write(`${JSON.stringify(answer)}\n`);
send({ lista: true });

createInterface({ input: process.stdin })
  .on('line', (line) => {
    try {
      const { texto, quien, ritmo } = JSON.parse(line);
      const { samples, sampleRate } = tts.generate({ text: texto, sid: quien, speed: ritmo, enableExternalBuffer: false });
      send({ hercios: sampleRate, sonido: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64') });
    } catch (e) {
      send({ error: String(e) });
    }
  })
  .on('close', () => process.exit(0));
