/** postcodes.io: free, open UK data. */
const API = "https://api.postcodes.io/postcodes";

export interface Middle {
  postcode: string;
  lat: number;
  lng: number;
}

/** A whole postcode, with the spaces taken out. No postcode is the start of a longer one, so there's no need to wait for more typing. */
export const isPostcode = (code: string) => /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(code);

/** The middle of a postcode, which can be a few doors from the address. Null if there's no such postcode. */
export async function findPostcode(code: string): Promise<Middle | null> {
  const res = await fetch(`${API}/${encodeURIComponent(code)}`);
  if (!res.ok && res.status !== 404) throw new Error(`postcodes.io answered ${res.status}`);
  const { result } = await res.json();
  return typeof result?.latitude === "number" ? { postcode: result.postcode, lat: result.latitude, lng: result.longitude } : null;
}

/** The postcode closest to a spot, or "" if there isn't one within 2 km. */
export async function nearestPostcode(lat: number, lng: number): Promise<string> {
  const res = await fetch(`${API}?lat=${lat}&lon=${lng}&radius=2000&limit=1`);
  const { result } = await res.json();
  return result?.[0]?.postcode ?? "";
}
