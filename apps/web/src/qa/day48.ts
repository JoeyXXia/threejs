import { DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Scene, SphereGeometry, WebGLRenderer, WebGLRenderTarget, type Texture } from 'three';

function fixture() {
  const renderer = new WebGLRenderer({ antialias: false });
  const canvas = renderer.domElement;
  document.body.append(canvas);
  renderer.setSize(48, 48);
  const target = new WebGLRenderTarget(48, 48);
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, .1, 10);
  camera.position.z = 3;
  const light = new DirectionalLight('#ffffff', 2);
  light.position.set(1, 1, 3);
  const shape = new SphereGeometry(.85, 12, 12);
  const material = new MeshStandardMaterial({ color: '#5b87b3', metalness: .4, roughness: .35 });
  let lut: { value: Texture | null } | undefined;
  material.onBeforeCompile = (shader) => { lut = shader.uniforms.dfgLUT; };
  scene.add(light, new HemisphereLight('#ffffff', '#ffffff', .7), new Mesh(shape, material));
  return {
    renderer,
    canvas,
    draw() {
      const rgba = new Uint8Array(4);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 24, 24, 1, 1, rgba);
      renderer.setRenderTarget(null);
      if (!lut?.value || !rgba.some((v, i) => i < 3 && v > 0)) throw new Error('The PBR fixture did not draw');
      return { rgba: [...rgba], lut: lut.value };
    },
    dispose() {
      shape.dispose();
      material.dispose();
      target.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

function event(canvas: HTMLCanvasElement, name: string, trigger: () => void) {
  return new Promise<void>((resolve, reject) => {
    const listener = () => { window.clearTimeout(deadline); resolve(); };
    const deadline = window.setTimeout(() => {
      canvas.removeEventListener(name, listener);
      reject(new Error('Did not observe ' + name));
    }, 5000);
    canvas.addEventListener(name, listener, { once: true });
    trigger();
  });
}

async function verify() {
  const a = fixture(), b = fixture();
  let stoppedA = false, releasedA = 0, releasedB = 0;
  try {
    const first = a.draw(), second = b.draw();
    if (first.lut === second.lut || first.lut.source !== second.lut.source) throw new Error('Expected independent textures with shared LUT data');
    first.lut.addEventListener('dispose', () => { releasedA++; });
    second.lut.addEventListener('dispose', () => { releasedB++; });
    a.dispose();
    stoppedA = true;
    const afterA = b.draw();
    if (afterA.lut !== second.lut || releasedA !== 1 || releasedB !== 0 || String(afterA.rgba) !== String(second.rgba)) {
      throw new Error('Disposing A changed renderer B');
    }
    await event(b.canvas, 'webglcontextlost', () => b.renderer.forceContextLoss());
    // Chrome only allows restore once dispatch of the loss event has completed.
    await new Promise((resolve) => window.setTimeout(resolve, 150));
    await event(b.canvas, 'webglcontextrestored', () => b.renderer.forceContextRestore());
    const restored = b.draw();
    if (restored.lut === second.lut || Number(releasedB) !== 1 || String(restored.rgba) !== String(second.rgba)) {
      throw new Error('Context restore did not replace only the old LUT');
    }
    return { samePixels: true, pixel: restored.rgba, releasedA, releasedOnRestore: releasedB };
  } finally {
    if (!stoppedA) a.dispose();
    b.dispose();
  }
}

Object.assign(window, { day48Verify: verify });
