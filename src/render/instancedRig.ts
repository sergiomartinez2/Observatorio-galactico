import * as THREE from 'three';
import type { DetailedVesselRig } from './vesselMeshBuilder3D';

/** Many copies of a whole ship, with its lights and its exhausts, drawn as if it were a single piece. */
export class InstancedRig {
  readonly group = new THREE.Group();
  private parts: Array<{ mesh: THREE.InstancedMesh; source: THREE.Object3D }> = [];
  private matrix = new THREE.Matrix4();

  constructor(private rig: DetailedVesselRig, private count: number) {
    rig.group.updateMatrixWorld(true);
    rig.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = new THREE.InstancedMesh(o.geometry, o.material, count);
      mesh.frustumCulled = false;
      this.parts.push({ mesh, source: o });
      this.group.add(mesh);
    });
  }

  spin(dt: number): void {
    for (const s of this.rig.spinners) s.obj.rotation[s.axis] += dt * s.speed;
    this.rig.group.updateMatrixWorld(true);
  }

  set(index: number, placed: THREE.Matrix4): void {
    for (const p of this.parts) p.mesh.setMatrixAt(index, this.matrix.multiplyMatrices(placed, p.source.matrixWorld));
  }

  done(shown = this.count): void {
    for (const p of this.parts) {
      p.mesh.count = shown;
      p.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const p of this.parts) p.mesh.dispose();
  }
}
