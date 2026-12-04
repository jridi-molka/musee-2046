// Script du Hall (index.html)
// 1. Le musée 3D HUMANITY 2046 (Three.js), avec son propre style
import './hall/styles/main.css'
import './hall/main.js'

// 2. Le jeu Pingu (M6) : branche le bouton #btn-pingu
import { initPingu } from './pingu.js'
initPingu()

// 3. Pause de la 3D pendant le jeu Pingu (défi Red Bull : moins de calcul, moins de mémoire)
window.addEventListener('pingu:start', () => {
  const engine = window.__museum?.engine
  if (engine) cancelAnimationFrame(engine._raf)
})
window.addEventListener('pingu:stop', () => {
  const engine = window.__museum?.engine
  if (engine) {
    engine.clock.getDelta() // évite un saut d'animation à la reprise
    engine.start()
  }
})