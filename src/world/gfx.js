// Texture sharpness, shared by the ride world and the garage preview.

// Crank texture filtering to the hardware max (capped by the quality preset) so
// road / skin / decal textures stay sharp at grazing angles. Cheap, clear win.
export function applyAnisotropy(root, maxAniso) {
  if (!root || !maxAniso) return;
  const keys = ['map', 'emissiveMap'];
  root.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      for (const k of keys) {
        const tex = m[k];
        // Only flag a re-upload when the value actually changes: surface textures
        // are cached and shared across scene rebuilds.
        if (tex && tex.isTexture && tex.anisotropy !== maxAniso) {
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
        }
      }
    }
  });
}

// Resolve the effective max anisotropy for a renderer under a quality preset.
export function maxAnisotropyFor(renderer, preset) {
  return Math.min(preset.anisotropy || 1, renderer.capabilities.getMaxAnisotropy());
}
