import * as THREE from 'three';

/** Surface maps by body name. Sources and licenses are in src/assets/textures/README.md. */
export const SURFACES: Readonly<Record<string, string>> = {
  Sun: new URL('../assets/textures/sun.webp', import.meta.url).href,
  Mercury: new URL('../assets/textures/mercury.webp', import.meta.url).href,
  Venus: new URL('../assets/textures/venus.webp', import.meta.url).href,
  Earth: new URL('../assets/textures/earth.webp', import.meta.url).href,
  Mars: new URL('../assets/textures/mars.webp', import.meta.url).href,
  Jupiter: new URL('../assets/textures/jupiter.webp', import.meta.url).href,
  Saturn: new URL('../assets/textures/saturn.webp', import.meta.url).href,
  Uranus: new URL('../assets/textures/uranus.webp', import.meta.url).href,
  Neptune: new URL('../assets/textures/neptune.webp', import.meta.url).href,
};
export const RINGS = new URL('../assets/textures/saturn-rings.png', import.meta.url).href;

const loader = new THREE.TextureLoader();

/** Load an image and hand it over when it is ready. If it can't be loaded, `ready` is never called. */
export function loadTexture(url: string, ready: (texture: THREE.Texture) => void): void {
  loader.load(url, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    ready(texture);
  }, undefined, () => console.warn(`Could not load ${url}. The plain color stays.`));
}
