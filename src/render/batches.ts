import * as THREE from 'three';

/*
 * Drawing thousands of small objects one by one is what slows the map down, so everything that
 * repeats is written into shared buffers every frame and drawn in a single call.
 *
 * Usage: begin(), push() once per visible object, end().
 */

/** Coloured vertices for dots or line segments. */
export interface VertexBatch {
  object: THREE.Points | THREE.LineSegments;
  begin(): void;
  push(x: number, y: number, z: number, color: THREE.Color, alpha: number): void;
  end(): void;
}

function uploadFirst(attr: THREE.BufferAttribute, items: number): void {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, items * attr.itemSize);
  attr.needsUpdate = true;
}

export function createVertexBatch(
  make: (geo: THREE.BufferGeometry) => THREE.Points | THREE.LineSegments
): VertexBatch {
  let capacity = 0;
  let count = 0;
  let pos = new Float32Array(0);
  let col = new Uint8Array(0);
  const object = make(new THREE.BufferGeometry());
  object.frustumCulled = false;

  const grow = () => {
    capacity = Math.max(256, capacity * 2);
    const nextPos = new Float32Array(capacity * 3);
    const nextCol = new Uint8Array(capacity * 4);
    nextPos.set(pos);
    nextCol.set(col);
    pos = nextPos;
    col = nextCol;
    object.geometry.dispose();
    object.geometry = new THREE.BufferGeometry();
    object.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    object.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4, true).setUsage(THREE.DynamicDrawUsage));
  };
  grow();

  return {
    object,
    begin() {
      count = 0;
    },
    push(x, y, z, color, alpha) {
      if (count === capacity) grow();
      const p = count * 3;
      pos[p] = x;
      pos[p + 1] = y;
      pos[p + 2] = z;
      const c = count * 4;
      col[c] = color.r * 255;
      col[c + 1] = color.g * 255;
      col[c + 2] = color.b * 255;
      col[c + 3] = alpha * 255;
      count++;
    },
    end() {
      object.visible = count > 0;
      object.geometry.setDrawRange(0, count);
      uploadFirst(object.geometry.getAttribute('position') as THREE.BufferAttribute, count);
      uploadFirst(object.geometry.getAttribute('color') as THREE.BufferAttribute, count);
    },
  };
}

/** Copies of one shape, each with its own place, size, colour and (optionally) turn and opacity. */
export interface InstanceBatch {
  object: THREE.Group;
  begin(): void;
  push(position: THREE.Vector3, scale: number, color: THREE.Color, alpha?: number, turn?: THREE.Quaternion): void;
  end(): void;
  dispose(): void;
}

const _matrix = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _noTurn = new THREE.Quaternion();

export function createInstanceBatch(geometry: THREE.BufferGeometry, material: THREE.Material): InstanceBatch {
  const object = new THREE.Group();
  let capacity = 0;
  let count = 0;
  let mesh: THREE.InstancedMesh | null = null;
  let alphas = new THREE.InstancedBufferAttribute(new Float32Array(0), 1);

  const grow = () => {
    capacity = Math.max(64, capacity * 2);
    const next = new THREE.InstancedMesh(geometry, material, capacity);
    next.frustumCulled = false;
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    next.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const nextAlphas = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    nextAlphas.setUsage(THREE.DynamicDrawUsage);
    if (mesh) {
      (next.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
      (next.instanceColor.array as Float32Array).set(mesh.instanceColor!.array);
      (nextAlphas.array as Float32Array).set(alphas.array);
      object.remove(mesh);
      mesh.dispose();
      geometry.dispose();
    }
    geometry.setAttribute('instanceAlpha', nextAlphas);
    alphas = nextAlphas;
    mesh = next;
    object.add(next);
  };

  return {
    object,
    begin() {
      count = 0;
    },
    push(position, scale, color, alpha = 1, turn = _noTurn) {
      if (count === capacity) grow();
      mesh!.setMatrixAt(count, _matrix.compose(position, turn, _scale.setScalar(scale)));
      mesh!.setColorAt(count, color);
      alphas.array[count] = alpha;
      count++;
    },
    end() {
      if (!mesh) return;
      mesh.visible = count > 0;
      mesh.count = count;
      uploadFirst(mesh.instanceMatrix, count);
      uploadFirst(mesh.instanceColor!, count);
      uploadFirst(alphas, count);
    },
    dispose() {
      mesh?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Lets every copy have its own opacity; with `faceCamera`, flat shapes always look at the viewer. */
export function withInstanceAlpha<M extends THREE.Material>(material: M, faceCamera = false): M {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vInstanceAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceAlpha = instanceAlpha;');
    if (faceCamera) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 );
        mvPosition.xy += transformed.xy * length( instanceMatrix[ 0 ].xyz );
        gl_Position = projectionMatrix * mvPosition;`
      );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceAlpha;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInstanceAlpha;');
  };
  material.customProgramCacheKey = () => `instance-alpha-${faceCamera}`;
  return material;
}
