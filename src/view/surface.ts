import * as THREE from 'three';
import { loadTexture } from './textures';

const FAINT = 6, CLEAR = 18; // pixels of drawn radius between which the plain dot turns into a real surface
const NIGHT = 0.07; // how much of the usual background light reaches the night side up close
const SUNLESS = 2; // extra background light when there is no Sun to light anything

/** Undoes the warm tint of the sunlight in view.ts (#fff4dd), because the maps already show sunlit colors. */
const UNTINT = 'vec3(1.0, 1.105, 1.383)';

type BodyMaterial = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

/**
 * A body's surface. Small on screen it is a plain, evenly lit dot in the body's own color, easy to find.
 * Closer up its map appears, if it has one, and its night side goes dark.
 */
export class Surface {
  readonly material: BodyMaterial;
  private readonly detail = { value: 0 };
  private readonly background = { value: 1 };
  private asked = false;

  constructor(color: THREE.ColorRepresentation, glows: boolean, private readonly url: string | undefined, private readonly changed: () => void) {
    const material: BodyMaterial = glows ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color });
    material.transparent = true; // it isn't, but this puts it in the same drawing order as the stars and lines
    material.onBeforeCompile = (shader) => {
      shader.uniforms.detail = this.detail;
      shader.uniforms.background = this.background;
      shader.fragmentShader = `uniform float detail;\nuniform float background;\n${shader.fragmentShader}`
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv).rgb${glows ? '' : ` * ${UNTINT}`}, detail);
        #endif`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= background;');
    };
    material.customProgramCacheKey = () => `surface-${glows}`;
    this.material = material;
  }

  /** Match the look to the size on screen. `lit` is whether there is a Sun. */
  update(pixels: number, onScreen: boolean, lit: boolean): void {
    const detail = THREE.MathUtils.smoothstep(pixels, FAINT, CLEAR);
    this.detail.value = detail;
    this.background.value = lit ? 1 + (NIGHT - 1) * detail : SUNLESS;
    if (detail > 0 && onScreen && !this.asked) this.load();
  }

  /** Whether the body has been seen up close, so that finer parts are worth loading. */
  get seen(): boolean {
    return this.asked;
  }

  private load(): void {
    this.asked = true;
    if (!this.url) return;
    loadTexture(this.url, (texture) => {
      this.material.map = texture;
      this.material.needsUpdate = true;
      this.changed();
    });
  }

  dispose(): void {
    this.material.map?.dispose();
    this.material.dispose();
  }
}
