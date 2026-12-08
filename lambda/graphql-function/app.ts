import { graphql, buildSchema } from "graphql";
import { Pool } from "pg";
import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from "@aws-sdk/client-secrets-manager";

const sm = new SecretsManagerClient({});
let pool: Pool | undefined;

async function getPool(): Promise<Pool> {
  if (pool) return pool;
  const res = await sm.send(
    new GetSecretValueCommand({ SecretId: process.env.DB_SECRET_ARN })
  );
  const { username, password } = JSON.parse(res.SecretString as string);
  const p = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: username,
    password,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 5000,
  });
  await p.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  )`);
  pool = p;
  return p;
}

const schema = buildSchema(`
  type User { id: ID!  name: String!  email: String! }
  type Query {
    hello: String
    users: [User!]!
  }
  type Mutation {
    createUser(name: String!, email: String!): User!
  }
`);

const rootValue = {
  hello: () => "Hello from GraphQL running on AWS Lambda!",
  users: async () => {
    const db = await getPool();
    const r = await db.query("SELECT id, name, email FROM users ORDER BY id");
    return r.rows;
  },
  createUser: async ({ name, email }: { name: string; email: string }) => {
    const db = await getPool();
    const r = await db.query(
      "INSERT INTO users (name, email) VALUES ($1, $2) RETURNING id, name, email",
      [name, email]
    );
    return r.rows[0];
  },
};

export const handler = async (event: any) => {
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body ?? "", "base64").toString()
      : event.body ?? "{}";
    const { query, variables, operationName } = JSON.parse(raw);
    const result = await graphql({
      schema,
      source: query,
      rootValue,
      variableValues: variables,
      operationName,
    });
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ errors: [{ message: "Bad request" }] }),
    };
  }
};