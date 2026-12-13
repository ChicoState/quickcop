-- Tracked US Shopify storefronts verified to report USD. Prices and images are fetched live.
insert into public.products (slug, name, store, shopify_url)
values
  (
    'kith-jorix4857-001',
    'Jordan GS Air Jordan 4 Retro OG - Black / Cement Grey / Summit White / Multi',
    'Kith',
    'https://kith.com/products/jorix4857-001.js'
  ),
  (
    'kith-asi1203b348-020',
    'ASICS x Sneaker Politics GEL-KAYANO 12.1 - Phantom / Acai',
    'Kith',
    'https://kith.com/products/asi1203b348-020.js'
  ),
  (
    'kith-jorhj6779-002',
    'Jordan Air Jordan 10 Retro - Black / Dark Concord / Metallic Silver',
    'Kith',
    'https://kith.com/products/jorhj6779-002.js'
  ),
  (
    'kith-sl47450600',
    'Salomon XT-6 GORE-TEX - Black / Silver',
    'Kith',
    'https://kith.com/products/sl47450600.js'
  ),
  (
    'kith-sas71004-3',
    'Saucony ProGrid Omni 9 - Ivory / Moss',
    'Kith',
    'https://kith.com/products/sas71004-3.js'
  ),
  (
    'kith-sas101807-1009',
    'Saucony Progrid Ride 1 - White / Racing',
    'Kith',
    'https://kith.com/products/sas101807-1009.js'
  ),
  (
    'kith-aakk2160',
    'adidas x Care Bears PS Superstar LED Lights Comfort Closure - White / Lucid Pink / Bliss Pink',
    'Kith',
    'https://kith.com/products/aakk2160.js'
  ),
  (
    'comfrt-minimalist-hoodie',
    'Minimalist Hoodie – Mega',
    'Comfrt',
    'https://comfrt.com/products/minimalist-hoodie.js'
  ),
  (
    'comfrt-signature-fit-unisex-hoodie',
    'Signature Hoodie',
    'Comfrt',
    'https://comfrt.com/products/signature-fit-unisex-hoodie.js'
  ),
  (
    'comfrt-signature-fit-sweatpants',
    'Signature Sweatpants',
    'Comfrt',
    'https://comfrt.com/products/signature-fit-sweatpants.js'
  ),
  (
    'comfrt-travel-hoodie',
    'Airplane Mode Travel Hoodie',
    'Comfrt',
    'https://comfrt.com/products/travel-hoodie.js'
  ),
  (
    'comfrt-cloud-long-sleeve',
    'Cloud Lounge Long Sleeve Tee',
    'Comfrt',
    'https://comfrt.com/products/cloud-long-sleeve.js'
  ),
  (
    'comfrt-the-dreamer-blanket',
    'Dreamer Blanket',
    'Comfrt',
    'https://comfrt.com/products/the-dreamer-blanket.js'
  ),
  (
    'pokemon-tcg-30th-celebration-elite-trainer-box',
    'Pokemon TCG: 30th Celebration - Elite Trainer Box',
    'Shop of Magic',
    'https://shop.shopofmagic.com/products/pokemon-tcg-30th-celebration-elite-trainer-box.js'
  ),
  (
    'pokemon-30th-celebration-booster-bundle',
    'Pokemon TCG: 30th Celebration - Booster Bundle',
    'Shop of Magic',
    'https://shop.shopofmagic.com/products/pokemon-30th-celebration-booster-bundle.js'
  ),
  (
    'pokemon-30th-celebration-tin-greninja-ex',
    'Pokemon TCG: 30th Celebration - Tin - Greninja ex',
    'Shop of Magic',
    'https://shop.shopofmagic.com/products/pokemon-30th-celebration-tin-greninja-ex.js'
  ),
  (
    'pokemon-30th-celebration-binder-collection',
    'Pokemon TCG: 30th Celebration - Binder Collection',
    'Shop of Magic',
    'https://shop.shopofmagic.com/products/pokemon-30th-celebration-binder-collection.js'
  ),
  (
    'brooklinen-classic-core-sheet-set',
    'Classic Percale Core Sheet Set',
    'Brooklinen',
    'https://www.brooklinen.com/products/classic-core-sheet-set.js'
  ),
  (
    'brooklinen-down-pillow',
    'Down Pillow',
    'Brooklinen',
    'https://www.brooklinen.com/products/down-pillow.js'
  ),
  (
    'brooklinen-super-fluff-throw-blanket',
    'Super Fluff Throw Blanket',
    'Brooklinen',
    'https://www.brooklinen.com/products/super-fluff-throw-blanket.js'
  )
on conflict (slug) do nothing;
