import { cellToLatLng } from 'h3-js'

// Game map URL centred on a cell (MapViewer reads ?lat&lng&zoom on load)
export function mapUrlFor(h3Index, zoom = 12) {
  if (!h3Index) return null
  try {
    const [lat, lng] = cellToLatLng(h3Index)
    return `/map?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&zoom=${zoom}`
  } catch {
    return null
  }
}
