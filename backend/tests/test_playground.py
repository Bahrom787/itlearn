async def test_playground_python_and_sql(client):
    r = await client.post("/api/playground/run", json={"language": "python", "code": "print(input()[::-1])", "stdin": "abc"})
    assert r.json()["stdout"].strip() == "cba"
    r = await client.post("/api/playground/run", json={"language": "sql", "code": "SELECT 1 + 1 AS two;"})
    assert r.status_code == 200 and r.json()["status"] == "ok"
    r = await client.post("/api/playground/run", json={"language": "html", "code": "<p>x</p>"})
    assert r.status_code == 422
