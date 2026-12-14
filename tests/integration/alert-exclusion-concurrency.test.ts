import { randomUUID } from "node:crypto";
import { Client } from "pg";

// Explicit opt-in; never point this test at a hosted or shared database.
const url = process.env.QUICKCOP_SUPABASE_TEST_DB_URL;
const local =
  url && ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname);
const integration = local ? describe : describe.skip;

integration("store exclusion concurrency", () => {
  it("uses an observation committed while exclusion waits for the product lock", async () => {
    const a = new Client({ connectionString: url });
    const b = new Client({ connectionString: url });
    const c = new Client({ connectionString: url });
    const owner = randomUUID(),
      product = randomUUID(),
      store = randomUUID(),
      offer = randomUUID(),
      alert = randomUUID();
    await Promise.all([a.connect(), b.connect(), c.connect()]);
    try {
      await c.query(
        "insert into auth.users(id,raw_user_meta_data) values ($1,$2)",
        [
          owner,
          JSON.stringify({ username: `concurrent_${owner.slice(0, 8)}` }),
        ],
      );
      await c.query(
        "insert into public.products(id,slug,name,store,shopify_url) values ($1,$2,$3,$4,$5)",
        [
          product,
          `concurrent-${product}`,
          "Test",
          "Test",
          "https://example.com/product.js",
        ],
      );
      await c.query("insert into public.alert_stores(id,name) values ($1,$2)", [
        store,
        `Concurrent ${store}`,
      ]);
      await c.query(
        "insert into public.alert_store_offers(id,product_id,store_id,source_variant_id) values ($1,$2,$3,$4)",
        [offer, product, store, "variant"],
      );
      await c.query(
        "insert into public.product_alerts(id,user_id,product_id,alert_type,threshold_percent,baseline_minor,channels,created_at) values ($1,$2,$3,'price_drop',20,10000,array['push'],clock_timestamp() - interval '1 minute')",
        [alert, owner, product],
      );
      await c.query(
        "insert into public.alert_store_blacklist(user_id,store_id) values ($1,$2)",
        [owner, store],
      );
      await a.query("begin");
      await a.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 9578))",
        [product],
      );
      const pid = (await b.query("select pg_backend_pid()")).rows[0]
        .pg_backend_pid;
      const exclusion = b.query(
        "select public.set_alert_store_excluded($1,$2,false)",
        [owner, store],
      );
      let blocked = false;
      for (let i = 0; i < 100; i++) {
        const result = await c.query(
          "select cardinality(pg_blocking_pids($1)) > 0 as blocked",
          [pid],
        );
        if (result.rows[0].blocked) {
          blocked = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(blocked).toBe(true);
      await a.query(
        "insert into public.alert_observations(offer_id,source_event_id,observed_at,stock_status,price_minor,currency) values ($1,'concurrent',clock_timestamp(),'in_stock',7500,'USD')",
        [offer],
      );
      await a.query("commit");
      await exclusion;
      const event = await c.query(
        "select price_minor from public.product_alert_events where alert_id = $1",
        [alert],
      );
      expect(event.rows).toHaveLength(1);
      expect(Number(event.rows[0].price_minor)).toBe(7500);
      await c.query("select public.process_next_price_observation()");
      const count = await c.query(
        "select count(*)::int as n from public.product_alert_events where alert_id = $1",
        [alert],
      );
      expect(count.rows[0].n).toBe(1);
    } finally {
      await a.query("rollback").catch(() => undefined);
      await c.query("delete from auth.users where id = $1", [owner]);
      await c.query("delete from public.products where id = $1", [product]);
      await c.query("delete from public.alert_stores where id = $1", [store]);
      await Promise.all([a.end(), b.end(), c.end()]);
    }
  }, 15000);
});
