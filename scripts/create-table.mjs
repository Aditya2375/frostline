// Creates the cache table in DynamoDB Local so the cache path can be tried
// without an AWS account. The SAM template creates the same table in real
// DynamoDB on deploy.
//
//   java -Djava.library.path=./DynamoDBLocal_lib -jar DynamoDBLocal.jar -inMemory -port 8000 &
//   node scripts/create-table.mjs

import { DynamoDBClient, CreateTableCommand, DescribeTableCommand } from "@aws-sdk/client-dynamodb";

const endpoint = process.env.DYNAMODB_ENDPOINT || "http://localhost:8000";
const client = new DynamoDBClient({
  endpoint,
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});

const TableName = process.env.CACHE_TABLE || "frostline-cache";

try {
  await client.send(new DescribeTableCommand({ TableName }));
  console.log(`${TableName} already exists`);
} catch {
  await client.send(
    new CreateTableCommand({
      TableName,
      BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
      KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
    }),
  );
  console.log(`${TableName} created at ${endpoint}`);
}
