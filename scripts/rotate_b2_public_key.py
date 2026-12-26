import base64
import getpass
import json
import re
import shutil
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

API_ROOT = "https://api.backblazeb2.com"
ENV_FILE = Path(".env")

REQUIRED_CAPABILITIES = [
    "listFiles",
    "readFiles",
    "writeFiles",
    "deleteFiles",
]


def request_json(url, method="GET", body=None, token=None, basic=None):
    headers = {"Accept": "application/json"}

    if token:
        headers["Authorization"] = token

    if basic:
        credentials = base64.b64encode(f"{basic[0]}:{basic[1]}".encode()).decode()
        headers["Authorization"] = f"Basic {credentials}"

    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"

    request = urllib.request.Request(url, data=data, headers=headers, method=method)

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")
        raise RuntimeError(f"B2 API error {error.code}: {detail}") from error


def authorize(key_id, application_key):
    return request_json(
        f"{API_ROOT}/b2api/v4/b2_authorize_account",
        basic=(key_id, application_key),
    )


def post(api_url, version, endpoint, token, body):
    return request_json(
        f"{api_url}/b2api/{version}/{endpoint}",
        method="POST",
        body=body,
        token=token,
    )


def read_env_value(content, name):
    pattern = rf"^\s*(?:export\s+)?{re.escape(name)}\s*=\s*(.*?)\s*$"

    for line in content.splitlines():
        match = re.match(pattern, line)
        if match:
            value = match.group(1).strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            return value

    return None


def update_env(content, values):
    lines = content.splitlines()
    updated = set()

    for index, line in enumerate(lines):
        for name, value in values.items():
            pattern = rf"^\s*(?:export\s+)?{re.escape(name)}\s*="

            if re.match(pattern, line):
                lines[index] = f"{name}={value}"
                updated.add(name)
                break

    for name, value in values.items():
        if name not in updated:
            lines.append(f"{name}={value}")

    return "\n".join(lines) + "\n"


def main():
    if not ENV_FILE.exists():
        raise RuntimeError(".env was not found. Run from project root.")

    original_env = ENV_FILE.read_text(encoding="utf-8")
    old_key_id = read_env_value(original_env, "B2_PUBLIC_APPLICATION_KEY_ID")

    if not old_key_id:
        raise RuntimeError("B2_PUBLIC_APPLICATION_KEY_ID is missing from .env")

    print("CreAtlantis B2 public key rotation")
    print("-----------------------------------")
    print(f"Old public key ID: {old_key_id}")

    admin_id = input("\nAccount management key ID: ").strip()
    admin_secret = getpass.getpass("Account management application key: ")

    bucket_id = (
        input("\nPublic bucket ID [257e43a63e6a91caa4160a16]: ").strip()
        or "257e43a63e6a91caa4160a16"
    )

    key_name = "creatlantis-public-v2"

    print("\nAuthorizing account management key...")
    admin_auth = authorize(admin_id, admin_secret)

    admin_api = admin_auth["apiInfo"]["storageApi"]["apiUrl"]
    admin_token = admin_auth["authorizationToken"]
    account_id = admin_auth["accountId"]

    admin_capabilities = set(
        admin_auth["apiInfo"]["storageApi"]["allowed"]["capabilities"]
    )

    missing_admin = {"writeKeys", "deleteKeys"} - admin_capabilities

    if missing_admin:
        raise RuntimeError(
            "Management key lacks required capabilities: "
            + ", ".join(sorted(missing_admin))
        )

    print("Management authorization successful.")

    print("\nCreating replacement key...")

    new_key = post(
        admin_api,
        "v4",
        "b2_create_key",
        admin_token,
        {
            "accountId": account_id,
            "keyName": key_name,
            "capabilities": REQUIRED_CAPABILITIES,
            "bucketIds": [bucket_id],
        },
    )

    new_id = new_key["applicationKeyId"]
    new_secret = new_key["applicationKey"]

    print("Replacement key created.")
    print("New key ID:", new_id)

    try:
        print("\nVerifying replacement key...")

        new_auth = authorize(new_id, new_secret)
        storage = new_auth["apiInfo"]["storageApi"]
        allowed = storage["allowed"]

        actual_capabilities = set(allowed["capabilities"])
        missing = set(REQUIRED_CAPABILITIES) - actual_capabilities

        allowed_buckets = allowed.get("buckets") or []
        bucket_ids = [bucket["id"] for bucket in allowed_buckets]

        if missing:
            raise RuntimeError(
                "Replacement key is missing: " + ", ".join(sorted(missing))
            )

        if bucket_id not in bucket_ids:
            raise RuntimeError(
                "Replacement key is not restricted to the expected bucket."
            )

        # Verify the listFiles capability with a real B2 API call.
        post(
            storage["apiUrl"],
            "v4",
            "b2_list_file_names",
            new_auth["authorizationToken"],
            {
                "bucketId": bucket_id,
                "maxFileCount": 1,
            },
        )

        print("Capabilities verified:", ", ".join(REQUIRED_CAPABILITIES))
        print("Bucket restriction verified.")
        print("File listing test successful.")

    except Exception:
        print("\nVerification failed. Old key has NOT been deleted.")

        try:
            post(
                admin_api,
                "v4",
                "b2_delete_key",
                admin_token,
                {"applicationKeyId": new_id},
            )
            print("Unverified replacement key deleted.")
        except Exception as cleanup_error:
            print("WARNING: Could not remove replacement key:", cleanup_error)

        raise

    # Back up .env before changing credentials.
    backup = Path(".env.backup-" + datetime.now().strftime("%Y%m%d-%H%M%S"))
    shutil.copy2(ENV_FILE, backup)

    new_env = update_env(
        original_env,
        {
            "B2_PUBLIC_APPLICATION_KEY_ID": new_id,
            "B2_PUBLIC_APPLICATION_KEY": new_secret,
        },
    )

    ENV_FILE.write_text(new_env, encoding="utf-8")

    print("\n.env updated successfully.")
    print("Backup:", backup)

    print("\nThe replacement key is now configured.")
    print("Old key:", old_key_id)

    confirmation = input("\nType DELETE to permanently delete the old key: ").strip()

    if confirmation != "DELETE":
        print("\nOld key retained. New key is already configured.")
        return

    print("\nDeleting old key...")

    try:
        # v3 supports deletion of standard application keys.
        # v4 supports the newer multi-bucket key format.
        try:
            result = post(
                admin_api,
                "v3",
                "b2_delete_key",
                admin_token,
                {"applicationKeyId": old_key_id},
            )
        except RuntimeError:
            result = post(
                admin_api,
                "v4",
                "b2_delete_key",
                admin_token,
                {"applicationKeyId": old_key_id},
            )

        print("Old key deleted:", result.get("applicationKeyId", old_key_id))
        print("\nKey rotation completed successfully.")

    except Exception as error:
        print("\nWARNING: Old key deletion failed.")
        print("New key remains configured in .env.")
        print("Old key may still be active.")
        print("Error:", error)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("\nERROR:", error)
        raise SystemExit(1)
