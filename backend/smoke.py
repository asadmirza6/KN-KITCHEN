import os
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["ADMIN_PASSWORD"] = "test-only-password"
from fastapi.testclient import TestClient
from main import app
from io import BytesIO
from pypdf import PdfReader
from pdf import CREDIT

with TestClient(app) as client:
    assert client.get("/api/items").status_code == 401
    login = dict(username="admin", password=os.environ["ADMIN_PASSWORD"])
    assert client.post("/api/login", json=login).is_success
    staff = dict(username="staff", password="test-only-password", name="Test Staff")
    assert client.post("/api/users", json=staff).is_success
    assert client.post("/api/login", json=staff).is_success
    assert client.get("/api/users").status_code == 403
    assert len(client.get("/api/items").json()) == 5
    item = dict(name="Tea", rate=125, unit="ltr")
    key = client.post("/api/items", json=item).json()["id"]
    url = f"/api/items/{key}"
    assert client.put(url, json=dict(item, rate=150)).is_success
    assert client.delete(url).is_success
    data = dict(customer="Test", phone="03001234567", address="Home", venue="Hall",
                event="2027-01-02", delivery="2027-01-02",
                lines=[dict(item, qty="1.5"), dict(item, qty="1")])
    for kind in ["orders", "quotations"]:
        path = "/api/" + kind
        for n in [1, 2]:
            assert client.post(path, json=data).json()["id"] == n
        assert client.get(path).json()[0]["total"] == "312.50"
        assert client.post(path, json=dict(data, advance=400)).status_code == 422
        assert client.post(path, json=dict(data, discount=400)).status_code == 422
        assert client.post(path, json=dict(data, discount="12.50")).is_success
        doc = client.get(path).json()[0]
        assert doc["created_by_name"] == "Test Staff" and doc["total"] == "300.00"
    assert client.patch("/api/orders/1?status=Delivered").is_success
    assert client.get("/api/orders").json()[-1]["status"] == "Delivered"
    assert client.post("/api/orders", json=dict(data, advance="100")).is_success
    assert client.get("/api/orders").json()[0]["remaining"] == "212.50"
    for kind in ("orders", "quotations"):
        for count in (1, 30, 100):
            lines = [dict(item, name=f"Chicken Biryani {i}", qty="1.25") for i in range(count)]
            path = "/api/" + kind
            key = client.post(path, json=dict(data, lines=lines, discount=5)).json()["id"]
            response = client.get(f"{path}/{key}/pdf")
            assert response.headers["content-disposition"].startswith("attachment;")
            pages = PdfReader(BytesIO(response.content)).pages
            assert len(pages) == 1
            page = pages[0]
            assert (round(page.mediabox.width), round(page.mediabox.height)) == (595, 842)
            text = page.extract_text()
            assert text.count("Chicken Biryani") == count and CREDIT in text
            assert "Test Staff" in text and "Discount" in text
        original = client.get(path).json()[-1]
        for payment, label in [(100, "PARTIAL PAYMENT"), (240, "FULL PAID")]:
            change = dict(data, notes="Updated notes", discount=10, advance=payment,
                          lines=[dict(item, qty="2")])
            assert client.put(path + "/1", json=change).is_success
            saved = client.get(path).json()[-1]
            assert saved["id"] == 1 and saved["status"] == original["status"]
            assert saved["created_by_name"] == original["created_by_name"]
            assert saved["notes"] == "Updated notes" and float(saved["remaining"]) == 240-payment
            pdf = client.get(path + "/1/pdf").content
            text = PdfReader(BytesIO(pdf)).pages[0].extract_text()
            assert label in text and "Created by: Test Staff" in text
            assert ("Thank you for your payment" if payment == 240 else "Received: Rs. 100.00") in text
        assert client.put(path + "/1", json=dict(change, advance=241)).status_code == 422
    client.post("/api/logout")
    assert client.get("/api/orders/1/pdf").status_code == 401
    assert client.get("/api/orders").status_code == 401
print("API checks passed")
