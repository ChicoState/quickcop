import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { Result } from "../api/accountClient";
import {
  loadProducts,
  loadWatchedProducts,
  setProductWatched,
  type Product,
} from "../api/productsClient";

export function useProductCatalog({
  active = true,
  refreshWatchedStock = false,
} = {}) {
  const [result, setResult] = useState<Result<Product[]> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string[]>([]);
  const [watchError, setWatchError] = useState("");
  const saving = useRef(new Set<string>());
  const watchRevision = useRef(0);
  const hasWatches =
    result?.ok && result.data.some((product) => product.watched);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    const revision = watchRevision.current;
    void loadProducts().then((nextResult) => {
      if (!cancelled && revision === watchRevision.current)
        setResult(nextResult);
    });
    return () => {
      cancelled = true;
    };
  }, [active, attempt]);

  useEffect(() => {
    if (!active || !refreshWatchedStock || !hasWatches) return;

    let cancelled = false;
    let refreshing = false;
    const timer = setInterval(() => {
      if (refreshing || AppState.currentState !== "active") return;

      const revision = watchRevision.current;
      refreshing = true;
      void loadWatchedProducts()
        .then((stock) => {
          if (cancelled || !stock.ok || revision !== watchRevision.current)
            return;

          const byId = new Map(
            stock.data.map((product) => [product.id, product]),
          );
          setResult((current) => {
            if (!current?.ok) return current;
            return {
              ok: true,
              data: current.data.map((product) =>
                product.watched ? (byId.get(product.id) ?? product) : product,
              ),
            };
          });
        })
        .finally(() => {
          refreshing = false;
        });
    }, 10_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, hasWatches, refreshWatchedStock]);

  function retry() {
    setResult(null);
    setAttempt((previous) => previous + 1);
  }

  async function updateWatch(id: string, watched: boolean) {
    if (saving.current.has(id)) return;

    saving.current.add(id);
    setPending((current) => [...current, id]);
    setWatchError("");
    try {
      const saved = await setProductWatched(id, watched);
      if (saved.ok) {
        watchRevision.current += 1;
        setResult((current) => {
          if (!current?.ok) return current;
          return {
            ok: true,
            data: current.data.map((product) =>
              product.id === id ? { ...product, watched } : product,
            ),
          };
        });
      } else {
        setWatchError("Unable to update this watch. Try again.");
      }
    } finally {
      saving.current.delete(id);
      setPending((current) => current.filter((productId) => productId !== id));
    }
  }

  return { result, retry, updateWatch, pending, watchError };
}

export function orderRecommendedProducts(products: Product[]): Product[] {
  return [...products].sort(
    (first, second) =>
      Number(second.available === true) - Number(first.available === true),
  );
}
