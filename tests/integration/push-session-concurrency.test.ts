import { randomUUID } from "node:crypto";
import { Client } from "pg";

const url = process.env.QUICKCOP_SUPABASE_TEST_DB_URL;
const local =
  url && ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname);
const integration = local ? describe : describe.skip;

integration("push registration and logout", () => {
  it("makes revocation win over an overlapping registration", async () => {
    const a = new Client({ connectionString: url }),
      b = new Client({ connectionString: url }),
      check = new Client({ connectionString: url });
    const owner = randomUUID(),
      device = randomUUID(),
      session = randomUUID();
    await Promise.all([a.connect(), b.connect(), check.connect()]);
    try {
      await check.query(
        "insert into auth.users(id,raw_user_meta_data) values ($1,$2)",
        [owner, JSON.stringify({ username: `pushrace_${owner.slice(0, 8)}` })],
      );
      await a.query("begin");
      await a.query("select public.register_alert_push_device($1,$2,$3,$4)", [
        owner,
        device,
        session,
        "ExpoPushToken[concurrency-test]",
      ]);
      const pid = (await b.query("select pg_backend_pid() as pid")).rows[0].pid;
      const revocation = b.query(
        "select public.revoke_alert_push_device($1,$2,$3) as ok",
        [owner, device, session],
      );
      let blocked = false;
      for (let i = 0; i < 100; i++) {
        const result = await check.query(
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
      await a.query("commit");
      expect((await revocation).rows[0].ok).toBe(true);
      expect(
        (
          await check.query(
            "select count(*)::int as n from public.alert_push_devices where user_id=$1 and device_id=$2",
            [owner, device],
          )
        ).rows[0].n,
      ).toBe(0);
      expect(
        (
          await check.query(
            "select public.register_alert_push_device($1,$2,$3,$4) as ok",
            [owner, device, session, "ExpoPushToken[concurrency-test]"],
          )
        ).rows[0].ok,
      ).toBe(false);
    } finally {
      await a.query("rollback").catch(() => undefined);
      await check.query("delete from auth.users where id=$1", [owner]);
      await Promise.all([a.end(), b.end(), check.end()]);
    }
  }, 15000);
});
