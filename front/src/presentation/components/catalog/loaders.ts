// Datos de cada página del catálogo. Se llaman desde src/pages/[...path].astro, porque el
// código 404 solo se puede fijar en la página, antes de empezar a enviar el HTML.
import type { Category } from '@/domain/catalog/Category'
import type { Product } from '@/domain/catalog/Product'
import { getCategories, getCategoryById, getProductById, listProducts } from '@/infrastructure/container'
import { t, type Lang } from '@/i18n/ui'

const errorText = (err: unknown, lang: Lang) => (err instanceof Error ? err.message : t(lang, 'shopError'))

/** Inicio: categorías y productos (filtrados si hay búsqueda ?q=) */
export async function loadHome(lang: Lang, search: string) {
   let categories: Category[] = []
   let products: Product[] = []
   let error = ''

   try {
      const [categoriesData, productsData] = await Promise.all([getCategories.execute(), listProducts.execute()])
      categories = categoriesData

      const term = search.toLowerCase()
      products = term
         ? productsData.filter(
              (product) =>
                 product.name.toLowerCase().includes(term) || product.description?.toLowerCase().includes(term)
           )
         : productsData
   } catch (err) {
      error = errorText(err, lang)
   }

   return { categories, products, search, error }
}

/** Categoría: todas las categorías (para el menú) y la categoría pedida con sus productos */
export async function loadCategory(lang: Lang, id: string) {
   let categories: Category[] = []
   let category: Category | null = null
   let error = ''

   try {
      categories = await getCategories.execute()
      category = await getCategoryById.execute(id)
   } catch (err) {
      error = errorText(err, lang)
   }

   return { id, categories, category, error, notFound: !error && !category }
}

/** Ficha de producto */
export async function loadProduct(lang: Lang, id: string) {
   let product: Product | null = null
   let error = ''

   try {
      product = await getProductById.execute(id)
   } catch (err) {
      error = errorText(err, lang)
   }

   return { product, error, notFound: !error && !product }
}

export type HomeData = Awaited<ReturnType<typeof loadHome>>
export type CategoryData = Awaited<ReturnType<typeof loadCategory>>
export type ProductData = Awaited<ReturnType<typeof loadProduct>>
