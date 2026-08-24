import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MechanismDocument, Vec2 } from "@linkagelab/kinematics";

interface ThreePreviewProps {
  document: MechanismDocument;
  positions: Record<string, Vec2>;
  dark: boolean;
}

function colorForLink(value: string): THREE.Color {
  try {
    return new THREE.Color(value);
  } catch {
    return new THREE.Color("#0f9d91");
  }
}

export function ThreePreview({ document, positions, dark }: ThreePreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const positionsRef = useRef(positions);

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dark ? "#101923" : "#eef7f6");
    scene.fog = new THREE.Fog(scene.background, 700, 1_400);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2_000);
    camera.position.set(300, -360, 310);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0, 0);
    controls.update();

    const ambient = new THREE.HemisphereLight(dark ? 0xc7f9f1 : 0xffffff, dark ? 0x101923 : 0x9bb9b6, 2.2);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 3.4);
    key.position.set(-180, -260, 500);
    key.castShadow = true;
    scene.add(key);

    const grid = new THREE.GridHelper(900, 36, dark ? 0x35766f : 0x69bdb4, dark ? 0x213b3b : 0xb8dcd8);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -16;
    scene.add(grid);

    const linkMeshes: { mesh: THREE.Mesh; aId: string; bId: string; width: number }[] = [];
    const jointMeshes = new Map<string, THREE.Mesh>();
    for (const link of document.links) {
      for (let index = 1; index < link.jointIds.length; index += 1) {
        const aId = link.jointIds[index - 1];
        const bId = link.jointIds[index];
        if (!aId || !bId) continue;
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshStandardMaterial({
          color: colorForLink(link.color),
          metalness: 0.14,
          roughness: 0.48,
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        linkMeshes.push({ mesh, aId, bId, width: Math.max(8, link.thickness) });
      }
    }

    for (const joint of document.joints) {
      const geometry = new THREE.CylinderGeometry(7.5, 7.5, 20, 28);
      const material = new THREE.MeshStandardMaterial({ color: joint.grounded ? 0x64748b : 0xf7ffff, metalness: 0.45, roughness: 0.3 });
      const pin = new THREE.Mesh(geometry, material);
      pin.rotation.x = Math.PI / 2;
      pin.castShadow = true;
      scene.add(pin);
      jointMeshes.set(joint.id, pin);
    }

    const restPositions = new Map(document.joints.map((joint) => [joint.id, joint.position]));
    const updateMechanism = () => {
      const current = positionsRef.current;
      for (const item of linkMeshes) {
        const a = current[item.aId] ?? restPositions.get(item.aId);
        const b = current[item.bId] ?? restPositions.get(item.bId);
        if (!a || !b) continue;
        item.mesh.position.set((a.x + b.x) / 2, -(a.y + b.y) / 2, 0);
        item.mesh.rotation.z = -Math.atan2(b.y - a.y, b.x - a.x);
        item.mesh.scale.set(Math.hypot(b.x - a.x, b.y - a.y), item.width, 12);
      }
      for (const [jointId, mesh] of jointMeshes) {
        const point = current[jointId] ?? restPositions.get(jointId);
        if (point) mesh.position.set(point.x, -point.y, 3);
      }
    };

    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    let animationFrame = 0;
    const animate = () => {
      updateMechanism();
      controls.update();
      renderer.render(scene, camera);
      animationFrame = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [dark, document]);

  return <div ref={hostRef} className="three-preview" aria-label="Interactive 3D mechanism preview" />;
}
