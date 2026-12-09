// PLACEHOLDER for the special room that has not been made yet. The command centre shows a live camera feed of it
// (the last security camera). For now it is a bare concrete cell with a sealed steel door and a failing light.
// To build the real room: replace the contents of makeSecureRoom() and keep returning { scene, camera, update(t) }.
import * as THREE from 'three';

export function makeSecureRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#030405');
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 40);
  camera.position.set(-2.9, 2.5, 2.1);

  const concrete = new THREE.MeshStandardMaterial({ color: '#58605f', roughness: 0.96 });
  const room = new THREE.Mesh(new THREE.BoxGeometry(7, 3.2, 5), concrete);
  room.material.side = THREE.BackSide;
  room.position.y = 1.6;
  scene.add(room);

  const tiles = document.createElement('canvas');
  tiles.width = tiles.height = 256;
  const g = tiles.getContext('2d');
  g.fillStyle = '#3d4443'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#272c2b'; g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const floorTex = new THREE.CanvasTexture(tiles);
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(3.5, 2.5);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  scene.add(floor);

  // sealed steel door in the far wall
  const steel = new THREE.MeshStandardMaterial({ color: '#4d5558', roughness: 0.4, metalness: 0.85 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.14), steel);
  door.position.set(1.2, 1.2, -2.43);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 20), steel);
  wheel.position.set(1.2, 1.2, -2.33);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.6, 0.1), new THREE.MeshStandardMaterial({ color: '#202527', roughness: 0.7, metalness: 0.5 }));
  frame.position.set(1.2, 1.3, -2.46);
  scene.add(frame, door, wheel);

  // a cold, flickering tube and a small red status light over the door
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.12), new THREE.MeshBasicMaterial({ color: '#dff3ff' }));
  tube.position.set(0, 3.1, 0);
  const lamp = new THREE.PointLight('#bfe6ff', 16, 14, 1.4);
  lamp.position.set(0, 2.9, 0);
  const alarm = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff2a14' }));
  alarm.position.set(1.2, 2.6, -2.34);
  const red = new THREE.PointLight('#ff2a14', 0.6, 4, 1.5);
  red.position.set(1.2, 2.5, -2.1);
  scene.add(tube, lamp, alarm, red, new THREE.AmbientLight('#7f9aa0', 0.9));

  const grate = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), new THREE.MeshStandardMaterial({ color: '#101313', roughness: 0.9 }));
  grate.rotation.x = -Math.PI / 2;
  grate.position.set(-0.5, 0.02, 0.6);
  scene.add(grate);

  const look = new THREE.Vector3();
  return {
    scene, camera,
    update(t) {
      // the camera drifts slowly over the room; the tube stutters
      const a = -0.55 + Math.sin(t * 0.25) * 0.35;
      look.set(1.2 + Math.sin(a) * 3, 1.3, -2.4 + Math.cos(a) * 0.5);
      camera.lookAt(look);
      const flick = Math.sin(t * 31) * Math.sin(t * 7.3) > 0.55 ? 0.25 : 1;
      lamp.intensity = 16 * flick;
      tube.material.color.set(flick < 1 ? '#5a6a70' : '#dff3ff');
      const blink = (t % 1.2) < 0.4;
      alarm.material.color.set(blink ? '#ff2a14' : '#3a0805');
      red.intensity = blink ? 0.8 : 0;
    },
  };
}
