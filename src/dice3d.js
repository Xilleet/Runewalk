// ============================================================
// dice3d.js — 3D-кубики с физикой на локальных Three.js + cannon-es
// ============================================================

import * as THREE from "../vendor/three.module.min.js";
import * as CANNON from "../vendor/cannon-es.js";

// Индексы граней THREE.BoxGeometry: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
// Противоположные грани в сумме дают 7: (3/4, 1/6, 2/5)
const FACE_VALUES = [3, 4, 1, 6, 2, 5];
const FACE_NORMALS = {
  1: new THREE.Vector3(0, 1, 0),
  2: new THREE.Vector3(0, 0, 1),
  3: new THREE.Vector3(1, 0, 0),
  4: new THREE.Vector3(-1, 0, 0),
  5: new THREE.Vector3(0, 0, -1),
  6: new THREE.Vector3(0, -1, 0),
};

const PIPS = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

let ctx3d = null;
let raf = 0;
let activeTimer = 0;
let safetyTimer = 0;
let activeMeshes = [];
let activeResolve = null;

function cleanup3d(result = false) {
  cancelAnimationFrame(raf);
  clearTimeout(activeTimer);
  clearTimeout(safetyTimer);
  if (ctx3d && activeMeshes.length) {
    for (const m of activeMeshes) ctx3d.scene.remove(m);
  }
  activeMeshes = [];
  if (activeResolve) {
    const res = activeResolve;
    activeResolve = null;
    res(result);
  }
}

function makeFaceMaterial(val) {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext("2d");

  // Кость / пергамент с золотистой окантовкой
  g.fillStyle = "#efe5cf";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#b99242";
  g.lineWidth = 10;
  g.strokeRect(8, 8, 240, 240);

  g.fillStyle = val === 1 ? "#b83c35" : "#1b1d24";
  for (const [px, py] of PIPS[val]) {
    g.beginPath();
    g.arc(px * 256, py * 256, val === 1 ? 26 : 21, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.35,
    metalness: 0.08,
  });
}

function init3d() {
  if (ctx3d) return ctx3d;
  const container = document.getElementById("dice3d-box");
  if (!container) return null;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    38,
    window.innerWidth / window.innerHeight,
    0.5,
    60,
  );
  camera.position.set(0, 14.5, 6.2);
  camera.lookAt(0, 0, 0.4);

  scene.add(new THREE.AmbientLight(0xfff4e0, 0.75));
  const dir = new THREE.DirectionalLight(0xfff0d0, 1.35);
  dir.position.set(5, 16, 6);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.camera.near = 2;
  dir.shadow.camera.far = 35;
  dir.shadow.camera.left = -8;
  dir.shadow.camera.right = 8;
  dir.shadow.camera.top = 6;
  dir.shadow.camera.bottom = -6;
  scene.add(dir);

  // Невидимый стол только для теней
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShadowMaterial({ opacity: 0.45 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const materials = FACE_VALUES.map(makeFaceMaterial);
  const geometry = new THREE.BoxGeometry(1.15, 1.15, 1.15);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  ctx3d = { renderer, scene, camera, materials, geometry };
  return ctx3d;
}

function simulateThrow(count) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -28, 0) });
  const diceMat = new CANNON.Material("dice");
  const floorMat = new CANNON.Material("floor");
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceMat, floorMat, {
      friction: 0.38,
      restitution: 0.42,
    }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceMat, diceMat, {
      friction: 0.3,
      restitution: 0.5,
    }),
  );

  // Пол и невидимые бортики, чтобы кости не улетали за экран
  const addPlane = (pos, quat) => {
    const b = new CANNON.Body({
      mass: 0,
      material: floorMat,
      shape: new CANNON.Plane(),
    });
    b.position.set(...pos);
    if (quat) b.quaternion.setFromEuler(...quat);
    world.addBody(b);
  };
  addPlane([0, 0, 0], [-Math.PI / 2, 0, 0]);
  addPlane([-5.4, 0, 0], [0, Math.PI / 2, 0]);
  addPlane([5.4, 0, 0], [0, -Math.PI / 2, 0]);
  addPlane([0, 0, -3.2], [0, 0, 0]);
  addPlane([0, 0, 3.6], [0, Math.PI, 0]);

  const shape = new CANNON.Box(new CANNON.Vec3(0.575, 0.575, 0.575));
  const bodies = [];
  for (let i = 0; i < count; i++) {
    const b = new CANNON.Body({
      mass: 1,
      shape,
      material: diceMat,
      linearDamping: 0.15,
      angularDamping: 0.18,
    });
    const spread = (i - (count - 1) / 2) * 1.45;
    b.position.set(spread + (Math.random() - 0.5) * 0.5, 4.6 + i * 0.45, 3.1);
    b.velocity.set(
      (Math.random() - 0.5) * 3.5 - spread * 0.4,
      -2 - Math.random() * 2,
      -6.2 - Math.random() * 2.5,
    );
    b.angularVelocity.set(
      (Math.random() - 0.5) * 18,
      (Math.random() - 0.5) * 18,
      (Math.random() - 0.5) * 18,
    );
    world.addBody(b);
    bodies.push(b);
  }

  const frames = [];
  let calm = 0;
  for (let f = 0; f < 150; f++) {
    world.step(1 / 60);
    frames.push(
      bodies.map((b) => ({
        p: [b.position.x, b.position.y, b.position.z],
        q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w],
      })),
    );
    const moving = bodies.some(
      (b) =>
        b.velocity.lengthSquared() > 0.015 ||
        b.angularVelocity.lengthSquared() > 0.03,
    );
    calm = moving ? 0 : calm + 1;
    if (calm > 14 && f > 45) break;
  }
  return frames;
}

export function roll3dDice(values) {
  const overlay = document.getElementById("dice3d-overlay");
  if (!overlay || !values?.length) return Promise.resolve(false);

  cleanup3d(false);

  return new Promise((resolve) => {
    try {
      const c = init3d();
      if (!c) {
        resolve(false);
        return;
      }

      activeResolve = resolve;
      overlay.classList.remove("dice3d-hidden");

      const frames = simulateThrow(values.length);
      const last = frames[frames.length - 1];

      // Подбираем поворот каждого меша так, чтобы наверху оказалась нужная грань values[i]
      const meshes = values.map((val, i) => {
        const qEnd = new THREE.Quaternion(...last[i].q);
        let bestDot = -Infinity;
        let naturalNormal = FACE_NORMALS[1];
        for (const n of Object.values(FACE_NORMALS)) {
          const w = n.clone().applyQuaternion(qEnd);
          if (w.y > bestDot) {
            bestDot = w.y;
            naturalNormal = n;
          }
        }
        const qOffset = new THREE.Quaternion().setFromUnitVectors(
          FACE_NORMALS[val],
          naturalNormal,
        );
        const mesh = new THREE.Mesh(c.geometry, c.materials);
        mesh.castShadow = true;
        mesh.userData.qOffset = qOffset;
        c.scene.add(mesh);
        return mesh;
      });

      activeMeshes = meshes;
      let start = null;
      safetyTimer = setTimeout(() => {
        overlay.classList.add("dice3d-hidden");
        cleanup3d(true);
      }, 4500);

      const step = (now) => {
        try {
          if (start === null) start = now;
          const f = Math.max(
            0,
            Math.min(
              frames.length - 1,
              Math.floor(((now - start) / 1000) * 60),
            ),
          );
          const frame = frames[f];
          for (let i = 0; i < meshes.length; i++) {
            const m = meshes[i];
            m.position.set(...frame[i].p);
            m.quaternion.set(...frame[i].q).multiply(m.userData.qOffset);
          }
          c.renderer.render(c.scene, c.camera);

          if (f < frames.length - 1) {
            raf = requestAnimationFrame(step);
          } else {
            activeTimer = setTimeout(() => {
              overlay.classList.add("dice3d-hidden");
              activeTimer = setTimeout(() => cleanup3d(true), 220);
            }, 600);
          }
        } catch (err) {
          console.error("dice3d step error:", err);
          overlay.classList.add("dice3d-hidden");
          cleanup3d(false);
        }
      };
      raf = requestAnimationFrame(step);
    } catch (err) {
      console.error("dice3d error:", err);
      overlay.classList.add("dice3d-hidden");
      cleanup3d(false);
    }
  });
}

export function hide3dDice() {
  cleanup3d(false);
  const overlay = document.getElementById("dice3d-overlay");
  if (overlay) overlay.classList.add("dice3d-hidden");
}

export function skip3dDice() {
  const overlay = document.getElementById("dice3d-overlay");
  if (overlay) overlay.classList.add("dice3d-hidden");
  cleanup3d(true);
}
