import { paintPlanet, type PlanetSpec } from './paintPlanet';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; spec: PlanetSpec }>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  const maps = paintPlanet(e.data.spec);
  const buffers = [maps.color, maps.normal, maps.rough, maps.lights, maps.clouds]
    .filter((b) => b !== null)
    .map((b) => b.buffer as ArrayBuffer);
  scope.postMessage({ id: e.data.id, maps }, buffers);
};
