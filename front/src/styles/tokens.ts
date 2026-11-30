// Lee los colores de marca desde global.css para no repetirlos en el código.
// Vite incrusta el texto del CSS al compilar (?raw), así que funciona también en Vercel.
import css from './global.css?raw'

function token(name: string): string {
   const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`))
   if (!match) throw new Error(`Falta el token --${name} en global.css`)
   return match[1].trim()
}

export const BRAND_COLOR = token('color-brand')
export const BRAND_SURFACE = token('color-brand-surface')
