/* Accès à `localStorage` qui ne lève jamais.

   Un navigateur qui bloque le stockage (cookies refusés, quota plein) lève une
   exception au simple accès : dans un rendu ou un effet, elle emporte toute
   l'application. Le stockage n'est ici qu'un confort, on s'en passe en silence. */

export function readStorage(key) {
  try { return localStorage.getItem(key) } catch { return null }
}

export function writeStorage(key, value) {
  try { localStorage.setItem(key, value) } catch { /* bloqué ou plein */ }
}
