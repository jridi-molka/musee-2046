/** Frees GPU memory for everything under `root` (geometries, materials, textures). */
export function disposeObject(root) {
  if (!root) return;
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of mats) {
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture) textures.add(v);
      }
      if (m.uniforms) {
        for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) textures.add(u.value);
      }
      m.dispose();
    }
  });
  textures.forEach((t) => t.dispose());
  root.removeFromParent();
}
