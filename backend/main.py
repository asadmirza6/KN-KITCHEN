from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal, Annotated

from fastapi import FastAPI, HTTPException, APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Column, Integer, JSON, ForeignKey, inspect, text, String, Table, select
from sqlalchemy.exc import IntegrityError

from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
from pdf import render
from database import db, meta
from auth import router, current, seed_admin

items = Table("items", meta, Column("id", Integer, primary_key=True),
              Column("name", String, unique=True), Column("unit", String), Column("rate", Integer))
# Rates are stored in paisa. Documents preserve the original catalog values.
def ledger(name):
    return Table(name, meta, Column("id", Integer, primary_key=True),
                 Column("created_by_user_id", ForeignKey("users.id")),
                 Column("created_by_name", String), Column("status", String), Column("data", JSON))

books = {"orders": ledger("orders"), "quotations": ledger("quotations")}
Kind = Literal["orders", "quotations"]
Money = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]
Text = Annotated[str, Field(min_length=1, max_length=300)]


class Item(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: Text
    unit: Literal["kg", "ltr"]
    rate: Money = Field(gt=0, le=9999999)


class Line(Item):
    qty: Decimal = Field(gt=0, le=99999, decimal_places=2)


class Bill(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    customer: Text
    phone: str = Field(pattern=r"^\+?[0-9][0-9 ()-]{5,21}[0-9]$")
    address: Text
    event: date
    venue: Text
    delivery: date
    reference: str = Field("", max_length=300)
    notes: str = Field("", max_length=2000)
    lines: list[Line] = Field(min_length=1, max_length=100)
    discount: Money = Decimal(0)
    advance: Money = Decimal(0)


@asynccontextmanager
async def lifespan(app):
    async with db.begin() as conn:
        await conn.run_sync(meta.create_all)
        for table in books.values():
            columns = await conn.run_sync(lambda c: inspect(c).get_columns(table.name))
            for key, definition in [
                ("created_by_user_id", "INTEGER REFERENCES users(id)"),
                ("created_by_name", "VARCHAR")
            ]:
                if key not in {col["name"] for col in columns}:
                    await conn.execute(text(f"ALTER TABLE {table.name} ADD COLUMN {key} {definition}"))
        await seed_admin(conn)
        seed = ledger_seed.insert()
        if not await conn.scalar(select(ledger_seed.c.id)):
            await conn.execute(seed.values(id=1))
        if not await conn.scalar(select(items.c.id).limit(1)):
            for name, unit, rate in [
                ("Chicken Biryani","kg",950), ("Beef Karahi","kg",1850),
                ("Raita","ltr",350), ("Chicken Korma","kg",1400), ("Kheer","ltr",600)
            ]:
                await conn.execute(items.insert().values(name=name, unit=unit, rate=rate*100))
    yield
    await db.dispose()


ledger_seed = Table("catalog_seed", meta, Column("id", Integer, primary_key=True))
app = FastAPI(lifespan=lifespan)
app.include_router(router)
protected = APIRouter(dependencies=[Depends(current)])


@protected.get("/api/items")
async def catalog():
    async with db.connect() as conn:
        return [dict(r, rate=r.rate/100) for r in
                (await conn.execute(select(items).order_by(items.c.name))).mappings()]


async def write_item(item, key=None):
    stmt = items.insert() if key is None else items.update().where(items.c.id == key)
    try:
        async with db.begin() as conn:
            result = await conn.scalar(stmt.values(name=item.name, unit=item.unit,
                                      rate=int(item.rate*100)).returning(items.c.id))
            if result is None:
                raise HTTPException(404, "Item missing")
            return {"id": result}
    except IntegrityError:
        raise HTTPException(409, "Item name already exists")


@protected.post("/api/items")
async def create(item: Item):
    return await write_item(item)


@protected.put("/api/items/{key}")
async def edit(key: int, item: Item):
    return await write_item(item, key)


@protected.delete("/api/items/{key}")
async def remove(key: int):
    async with db.begin() as conn:
        await conn.execute(items.delete().where(items.c.id == key))


@protected.get("/api/{kind}")
async def documents(kind: Kind):
    table = books[kind]
    async with db.connect() as conn:
        return [dict(r.data, id=r.id, status=r.status, created_by_user_id=r.created_by_user_id,
                     created_by_name=r.created_by_name or "Legacy record") for r in
                await conn.execute(select(table).order_by(table.c.id.desc()))]


def calculate(bill: Bill):
    total = sum((line.qty*line.rate).quantize(Decimal(".01"), ROUND_HALF_UP)
                for line in bill.lines)
    subtotal = total
    total -= bill.discount
    if total < 0:
        raise HTTPException(422, "Discount exceeds subtotal")
    if bill.advance > total:
        raise HTTPException(422, "Invalid advance")
    data = bill.model_dump(mode="json")
    data.update(subtotal=str(subtotal), total=str(total), remaining=str(total-bill.advance))
    return data


@protected.put("/api/{kind}/{key}")
async def revise(kind: Kind, key: int, bill: Bill):
    table = books[kind]
    data = calculate(bill)
    async with db.begin() as conn:
        updated = await conn.scalar(table.update().where(table.c.id == key)
                                    .values(data=data).returning(table.c.id))
        if updated is None:
            raise HTTPException(404, "Document missing")
        return {"id": updated}


@protected.post("/api/{kind}")
async def save(kind: Kind, bill: Bill, user=Depends(current)):
    table = books[kind]
    data = calculate(bill)
    async with db.begin() as conn:
        key = await conn.scalar(table.insert().values(created_by_user_id=user["id"],
            created_by_name=user["name"], data=data, status="Pending"
            if kind == "orders" else "Issued").returning(table.c.id))
        return {"id": key}


@protected.patch("/api/orders/{key}")
async def progress(key: int, status: Literal["Pending","Confirmed","Delivered","Cancelled"]):
    table = books["orders"]
    async with db.begin() as conn:
        await conn.execute(table.update().where(table.c.id == key).values(status=status))


@protected.get("/api/{kind}/{key}/pdf")
async def download(kind: Kind, key: int):
    table = books[kind]
    async with db.connect() as conn:
        row = (await conn.execute(select(table).where(table.c.id == key))).first()
    if row is None:
        raise HTTPException(404, "Document missing")
    prefix, title = ("ORD", "Order") if kind == "orders" else ("QTN", "Quotation")
    number = f"{prefix}-{key:04d}"
    pdf = await run_in_threadpool(render, row.data, f"{title} {number}",
                                  row.created_by_name or "Legacy record")
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="{number}.pdf"',
        "Cache-Control": "private, no-store",
    })


app.include_router(protected)
