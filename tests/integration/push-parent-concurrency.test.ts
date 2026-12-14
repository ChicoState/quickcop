import { randomUUID } from "node:crypto";
import { Client } from "pg";

const url = process.env.QUICKCOP_SUPABASE_TEST_DB_URL;
const local =
  url && ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname);
const integration = local ? describe : describe.skip;

integration("push parent concurrency", () => {
  it("allows only one worker to claim deliveries for the same alert", async () => {
    const a = new Client({ connectionString: url });
    const b = new Client({ connectionString: url });
    const setup = new Client({ connectionString: url });
    const owner = randomUUID(),
      product = randomUUID(),
      store = randomUUID(),
      offer = randomUUID(),
      alert = randomUUID();
    await Promise.all([a.connect(), b.connect(), setup.connect()]);
    try {
      const existing = await setup.query(
        "select count(*)::int as n from public.product_alert_deliveries where channel = 'push' and (status = 'queued' or (status = 'attempting' and lease_until <= now()))",
      );
      if (existing.rows[0].n !== 0)
        throw new Error(
          "Run against a local database with no pending push deliveries",
        );
      await setup.query(
        "insert into auth.users(id,raw_user_meta_data) values ($1,$2)",
        [owner, JSON.stringify({ username: `push_${owner.slice(0, 8)}` })],
      );
      await setup.query(
        "insert into public.products(id,slug,name,store,shopify_url) values ($1,$2,'Product','Store','https://example.com/product.js')",
        [product, `push-${product}`],
      );
      await setup.query(
        "insert into public.alert_stores(id,name) values ($1,$2)",
        [store, `Push ${store}`],
      );
      await setup.query(
        "insert into public.alert_store_offers(id,product_id,store_id,source_variant_id) values ($1,$2,$3,'variant')",
        [offer, product, store],
      );
      await setup.query(
        "insert into public.product_alerts(id,user_id,product_id,alert_type,channels) values ($1,$2,$3,'restock',array['push'])",
        [alert, owner, product],
      );
      const observations = await setup.query(
        "insert into public.alert_observations(offer_id,source_event_id,observed_at,stock_status) values ($1,'one',now(),'in_stock'),($1,'two',now(),'in_stock') returning id",
        [offer],
      );
      for (const observation of observations.rows)
        await setup.query(
          "insert into public.product_alert_events(alert_id,observation_id,kind,store_id) values ($1,$2,'restock',$3)",
          [alert, observation.id, store],
        );
      await a.query("begin");
      const first = await a.query(
        "select * from public.claim_next_product_alert_push_parent()",
      );
      expect(first.rows).toHaveLength(1);
      const concurrent = await b.query(
        "select * from public.claim_next_product_alert_push_parent()",
      );
      expect(concurrent.rows).toHaveLength(0);
      await a.query("commit");
      expect(
        (
          await b.query(
            "select * from public.claim_next_product_alert_push_parent()",
          )
        ).rows,
      ).toHaveLength(0);
      await setup.query(
        "update public.product_alert_deliveries set status = 'expired' where id = $1",
        [first.rows[0].id],
      );
      expect(
        (
          await b.query(
            "select * from public.claim_next_product_alert_push_parent()",
          )
        ).rows,
      ).toHaveLength(1);
    } finally {
      await a.query("rollback").catch(() => undefined);
      await setup.query("delete from auth.users where id = $1", [owner]);
      await setup.query("delete from public.products where id = $1", [product]);
      await setup.query("delete from public.alert_stores where id = $1", [
        store,
      ]);
      await Promise.all([a.end(), b.end(), setup.end()]);
    }
  }, 15000);
});
