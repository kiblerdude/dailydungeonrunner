"""The stats api's Lambda (HTTP API, payload 2.0). A day is one DynamoDB item of totals; nothing about the player is
read or kept (no ip, no id, and the event is never logged)."""
import json
import os
import time

import boto3

from stats import handle, summary  # noqa: F401  (summary kept for tests importing app)

TABLE = os.environ.get("TABLE", "daily-dungeon-stats")
KEEP_DAYS = 400
ddb = boto3.client("dynamodb")


class DynamoStore:
    def add(self, r):
        p = str(r["percent"])
        out = ddb.update_item(
            TableName=TABLE,
            Key={"day": {"S": r["date"]}},
            UpdateExpression="ADD plays :one, #s :p, wins :w SET expires = if_not_exists(expires, :e)",
            ExpressionAttributeNames={"#s": "sum"},
            ExpressionAttributeValues={":one": {"N": "1"}, ":p": {"N": p}, ":w": {"N": "1" if r["won"] else "0"},
                                       ":e": {"N": str(int(time.time()) + KEEP_DAYS * 86400)}},
            ReturnValues="ALL_NEW",
        )["Attributes"]
        row = {k: int(v["N"]) for k, v in out.items() if "N" in v}
        # the best and the worst: set only if this run beats them (a failed condition just means it didn't)
        for name, cond in (("best", "attribute_not_exists(best) OR best < :p"),
                           ("worst", "attribute_not_exists(worst) OR worst > :p")):
            try:
                ddb.update_item(TableName=TABLE, Key={"day": {"S": r["date"]}}, UpdateExpression="SET " + name + " = :p",
                                ConditionExpression=cond, ExpressionAttributeValues={":p": {"N": p}})
            except ddb.exceptions.ConditionalCheckFailedException:
                pass
        row["best"] = max(row.get("best", r["percent"]), r["percent"])
        row["worst"] = min(row.get("worst", r["percent"]), r["percent"])
        return row

    def get(self, date):
        item = ddb.get_item(TableName=TABLE, Key={"day": {"S": date}}).get("Item")
        return {k: int(v["N"]) for k, v in item.items() if "N" in v} if item else None


STORE = DynamoStore()


def handler(event, context):
    http = (event.get("requestContext") or {}).get("http") or {}
    body = event.get("body")
    if body and event.get("isBase64Encoded"):
        import base64
        body = base64.b64decode(body).decode("utf-8", "replace")
    if body and len(body) > 2000:
        status, payload = 400, {"error": "too big"}
    else:
        status, payload = handle(STORE, http.get("method"), event.get("rawPath"), body,
                                 event.get("queryStringParameters") or {})
    return {"statusCode": status, "headers": {"content-type": "application/json", "cache-control": "no-store"},
            "body": json.dumps(payload)}
