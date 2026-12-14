import type { Product } from "../api/productsClient";
import { addProductToCart, ProductCard } from "./ProductCard";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const POKEMON_POSTER_IMAGE = require("../../assets/images/pokemon-30th-poster.webp");

export function CatalogProductCard({
  product,
  layout,
}: {
  product: Product;
  layout?: "row" | "grid";
}) {
  return (
    <ProductCard
      available={product.available}
      stockStatus={product.stockStatus}
      imageUrl={product.imageUrl}
      layout={layout}
      localImage={
        product.id === "pokemon-30th-poster" && !product.imageUrl
          ? POKEMON_POSTER_IMAGE
          : undefined
      }
      onAddToCart={() => addProductToCart(product)}
      name={product.name}
      price={product.price}
      store={product.store}
    />
  );
}
