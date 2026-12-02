import { defaultParams, networkRack } from './GalleryBRep/network-rack.js';
export { defaultParams } from './GalleryBRep/network-rack.js';

export default function main(params = defaultParams) {
  return networkRack(params, 'single-column');
}
