import json
import sys
import urllib.request

BASE = "http://127.0.0.1:8420"


def post_json(path, payload):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        return json.load(res)


def get_json(path):
    with urllib.request.urlopen(BASE + path, timeout=10) as res:
        return json.load(res)


def main():
    health = get_json("/health")
    assert health["name"] == "kasugai_rent", health

    init = post_json("/mcp", {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init["result"]["serverInfo"]["name"] == "kasugai_rent", init

    tools = post_json("/mcp", {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    names = [tool["name"] for tool in tools["result"]["tools"]]
    for required in ["rent_server_info", "rent_browser_status", "rent_search_rentals", "rent_job_status", "rent_retry_job", "rent_rest_request"]:
        assert required in names, names
    # 公開名は全て rent_<操作> 規約
    assert all(n.startswith("rent_") for n in names), names

    bridged = post_json("/mcp", {
        "jsonrpc": "2.0",
        "id": 3,
        "method": "tools/call",
        "params": {"name": "rent_rest_request", "arguments": {"path": "/health"}},
    })
    assert not bridged["result"].get("isError"), bridged

    # 旧名（接頭辞なし）での呼び出しも受理される（段階的移行）
    legacy = post_json("/mcp", {
        "jsonrpc": "2.0",
        "id": 4,
        "method": "tools/call",
        "params": {"name": "rest_request", "arguments": {"path": "/health"}},
    })
    assert not legacy["result"].get("isError"), legacy
    print(f"ok: health/mcp/tools/rest_bridge tools={len(names)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
