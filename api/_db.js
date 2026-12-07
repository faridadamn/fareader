import pg from "pg";

const { Pool } = pg;

// A small compatibility layer for the tagged SQL already used by Reader/Admin.
// pg serializes queries on each socket; no named prepared statements are used.
const fragment = Symbol("sqlFragment");
const jsonValue = Symbol("sqlJson");
const identifier = Symbol("sqlIdentifier");
const valueList = Symbol("sqlList");

function compile(query) {
  const values = [];
  function bind(value) {
    values.push(value === undefined ? null : value);
    return "$" + values.length;
  }
  function interpolate(value) {
    if (value && value[fragment]) return render(value);
    if (value && value[identifier]) return '"' + value.name.replaceAll('"', '""') + '"';
    if (value && value[valueList]) {
      return "(" + (value.items.length ? value.items.map(bind).join(", ") : "NULL") + ")";
    }
    if (value && value[jsonValue]) return bind(JSON.stringify(value.value)) + "::jsonb";
    return bind(value);
  }
  function render(part) {
    return part.strings.reduce((text, segment, i) =>
      text + (i === 0 ? "" : interpolate(part.args[i - 1])) + segment, "");
  }
  return { text: render(query), values };
}

export function createSql(executor, pool = executor) {
  function sql(strings, ...args) {
    if (!Array.isArray(strings?.raw)) {
      if (typeof strings === "string" && !args.length) {
        return { [identifier]: true, name: strings };
      }
      if (Array.isArray(strings) && !args.length) {
        return { [valueList]: true, items: strings };
      }
      throw new TypeError("Unsupported SQL fragment");
    }

    const query = { [fragment]: true, strings, args };
    let pending;
    function execute() {
      if (!pending) pending = Promise.resolve().then(async () => {
        const { text, values } = compile(query);
        const result = await executor.query(text, values);
        return result.rows;
      });
      return pending;
    }
    return Object.assign(query, {
      then: (resolve, reject) => execute().then(resolve, reject),
      catch: (reject) => execute().catch(reject),
      finally: (callback) => execute().finally(callback),
    });
  }

  sql.json = (value) => ({ [jsonValue]: true, value });
  sql.begin = async (callback) => {
    const client = await pool.connect();
    let destroy = false;
    try {
      await client.query("BEGIN");
      const result = await callback(createSql(client, pool));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        destroy = true;
      }
      throw error;
    } finally {
      client.release(destroy);
    }
  };
  return sql;
}

let sqlClient;
export function getDatabaseSql() {
  if (!sqlClient) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL belum diset di environment Vercel.");
    }
    const databaseUrl = new URL(process.env.DATABASE_URL);
    if (databaseUrl.hostname.endsWith(".pooler.supabase.com") &&
        (!databaseUrl.port || databaseUrl.port === "5432")) {
      databaseUrl.port = "6543";
    }
    const pool = new Pool({
      connectionString: databaseUrl.toString(),
      ssl: { rejectUnauthorized: false },
      max: 1,
      connectionTimeoutMillis: 20000,
      idleTimeoutMillis: 10000,
      query_timeout: 25000,
    });
    pool.on("error", () => console.error("Idle database connection closed unexpectedly"));
    sqlClient = createSql(pool);
  }
  return sqlClient;
}
