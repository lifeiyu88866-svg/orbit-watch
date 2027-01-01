import { buildCityIndex, citiesFromDocument, type CityFile } from './cities';

interface CitiesRequest {
  id: number;
  url: string;
}

self.onmessage = async (event: MessageEvent<CitiesRequest>) => {
  const { id, url } = event.data;
  try {
    const resolved = new URL(url, self.location.origin).href;
    const response = await fetch(resolved);
    if (!response.ok) throw new Error(`City catalog HTTP ${response.status}`);
    const doc = (await response.json()) as CityFile;
    const parsed = citiesFromDocument(doc);
    const index = buildCityIndex(parsed.cities, { retrieved: parsed.retrieved, url: parsed.url });
    self.postMessage({ id, ok: true, index });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'city index failed',
    });
  }
};
