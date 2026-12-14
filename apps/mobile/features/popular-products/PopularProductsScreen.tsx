import {
  ProductCatalogScreen,
  type ProductCatalogNavigationProps,
} from "../products/ProductCatalogScreen";

export function PopularProductsScreen(props: ProductCatalogNavigationProps) {
  return <ProductCatalogScreen {...props} collection="Popular" />;
}
