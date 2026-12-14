import {
  ProductCatalogScreen,
  type ProductCatalogNavigationProps,
} from "../products/ProductCatalogScreen";

export function RecommendedProductsScreen(
  props: ProductCatalogNavigationProps,
) {
  return <ProductCatalogScreen {...props} collection="Recommended" />;
}
