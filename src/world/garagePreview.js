// A small standalone 3D viewer for the garage: shows the active rider on the
// active bike, lit & shadowed, wheels spinning and legs pedalling as in-game.
// Drag to rotate; it auto-spins when idle.

import * as THREE from 'three';
import { buildAvatar } from './avatar.js';
import { loadBody } from './body.js';
import { getState } from '../state.js';
import { resolveQuality } from './quality.js';
import { applyAnisotropy, maxAnisotropyFor } from './gfx.js';
import { circle } from './poly.js';
import { PaintMaterial, Picture } from './paint.js';

export class GaragePreview {
  constructor(container) {
    this.container = container;
    this.q = resolveQuality(getState().settings);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.q.pixelRatioCap));
    this.renderer.shadowMap.enabled = this.q.shadows !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this._size();
    container.appendChild(this.renderer.domElement);
    this.picture = new Picture(this.renderer, this.q); this.picture.setSize();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
    this.camera.position.set(2.5, 1.7, 3.0);
    this.camera.lookAt(0, 0.92, 0);
    this.lookY = 0.92;

    this.scene.add(new THREE.HemisphereLight(0xe6f0e4, 0xa07c98, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0cc, 2.6);
    sun.position.set(4, 7, 5); sun.castShadow = true;
    sun.shadow.mapSize.set(Math.min(this.q.shadowMapSize, 2048), Math.min(this.q.shadowMapSize, 2048));
    sun.shadow.camera.left = -3; sun.shadow.camera.right = 3;
    sun.shadow.camera.top = 3; sun.shadow.camera.bottom = -3;
    sun.shadow.bias = -0.0007;
    this.scene.add(sun);

    // turntable floor
    const floor = new THREE.Mesh(
      circle(2.4, 48),
      new PaintMaterial({ color: 0xe0b878, size: 0.6 })
    );
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.scene.add(floor);

    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);

    this.autoRotate = true;
    this.dragging = false;
    this._lastX = 0;
    this._yaw = -0.9; // start with the rider's face toward the camera
    this._bindDrag();

    this.clock = new THREE.Clock();
    this._raf = null;
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  _size() {
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 360;
    this.renderer.setSize(w, h, false); this.picture?.setSize();
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  _bindDrag() {
    const el = this.renderer.domElement;
    el.style.cursor = 'grab';
    el.addEventListener('pointerdown', (e) => { this.dragging = true; this.autoRotate = false; this._lastX = e.clientX; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
    el.addEventListener('pointermove', (e) => { if (!this.dragging) return; this._yaw += (e.clientX - this._lastX) * 0.01; this._lastX = e.clientX; });
    const end = () => { this.dragging = false; el.style.cursor = 'grab'; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointerleave', end);
  }

  async setSubject(subject) {
    this._subject = subject; await loadBody().catch((e) => console.warn(e.message));
    if (this._subject !== subject || this.gone) return; // a newer choice, or the page was left
    const { rider, bike, player, decals = [] } = subject;
    if (this.avatar) { this.turntable.remove(this.avatar.group); disposeTree(this.avatar.group); }
    this.avatar = buildAvatar({ rider, bike, player, decals });
    // center the model around origin-ish
    this.avatar.group.position.set(0, 0, 0);
    applyAnisotropy(this.avatar.group, maxAnisotropyFor(this.renderer, this.q));
    this.turntable.add(this.avatar.group); this.look(this.near);
  }

  // 'whole', 'rider' or 'face': how close, and what stays in the middle.
  look(near = 'whole') {
    if (near !== 'whole' && near !== this.near) { this._yaw = -0.5; this.autoRotate = false; } else if (near === 'whole' && this.near) this.autoRotate = true;
    this.near = near; const h = this.avatar?.man?.joint('head');
    if (near === 'whole' || !h) { this.goal = { at: [2.5, 1.7, 3.0], to: 0.92, off: 0 }; return; }
    const face = near === 'face', k = face ? 0.21 : 0.62; this.goal = { at: [2.5 * k, h.y + (face ? 0.1 : 0.05), 3.0 * k], to: face ? h.y + 0.05 : h.y - 0.28, off: face ? h.x + 0.04 : h.x * 0.5 };
  }

  // Small pictures of the same rider with other faces, one canvas at a time through done(canvas, i).
  async portraits(faces, done, size = 220) {
    await loadBody(); const subject = this._subject, run = (this._run = {});
    for (let i = 0; i < faces.length; i++) {
      await new Promise((r) => setTimeout(r, 30)); // the page stays awake in between
      if (this.gone || this._run !== run || !subject) return;
      const look = buildAvatar({ ...subject, rider: { ...subject.rider, face: faces[i] } }), was = { aspect: this.camera.aspect, fov: this.camera.fov, yaw: this.turntable.rotation.y }, old = this.avatar?.group, cv = document.createElement('canvas');
      if (old) old.visible = false;
      this.turntable.add(look.group); this.turntable.rotation.y = 0; look.update({ speed: 0, cadence: 0, dt: 0.01 }); this.scene.updateMatrixWorld(true);
      const h = look.man.joint('head'), el = this.renderer.domElement, side = Math.min(el.width, el.height);
      this.camera.aspect = el.width / el.height; this.camera.fov = 24 * el.height / side; this.camera.position.set(h.x + 0.8, h.y + 0.09, 0.42); this.camera.lookAt(h.x + 0.04, h.y + 0.055, 0); this.camera.updateProjectionMatrix();
      this.picture.render(this.scene, this.camera);
      cv.width = cv.height = size; cv.getContext('2d').drawImage(el, (el.width - side) / 2, (el.height - side) / 2, side, side, 0, 0, size, size);
      this.turntable.remove(look.group); disposeTree(look.group); if (old) old.visible = true; this.turntable.rotation.y = was.yaw;
      Object.assign(this.camera, { aspect: was.aspect, fov: was.fov }); this.camera.updateProjectionMatrix(); this._frame(0); // put the big picture back before anyone sees
      done(cv, i);
    }
  }

  start() {
    if (this._raf) return;
    const loop = () => { this._raf = requestAnimationFrame(loop); this._frame(Math.min(0.05, this.clock.getDelta())); };
    loop();
  }

  _frame(dt) {
      if (this.autoRotate && !this.dragging) this._yaw += dt * 0.5;
      this.turntable.rotation.y = this._yaw;
      if (this.goal) { const k = Math.min(1, dt * 5); this.camera.position.copy((this.eye ||= this.camera.position.clone()).lerp(new THREE.Vector3(...this.goal.at), k)); this.lookY += (this.goal.to - this.lookY) * k; this.off = (this.off || 0) + (this.goal.off - (this.off || 0)) * k; this.camera.lookAt(0, this.lookY, 0); if (this.avatar) this.avatar.group.position.x = -this.off; }
      if (this.avatar) this.avatar.update({ speed: 6, cadence: this.near === 'face' ? 0 : 75, dt });
      this.picture.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false); this.picture.setSize();
  }

  dispose() {
    this.gone = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    if (this.avatar) disposeTree(this.avatar.group);
    this.picture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose?.();
    if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose?.(); }); }
  });
}
